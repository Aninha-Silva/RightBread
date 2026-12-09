import { Router } from 'express';
import type pg from 'pg';
import { consultarHistorico, contarDiasComRegistro, MINIMO_DIAS_COM_REGISTRO } from '../agent/historico';
import type { LlmClient } from '../agent/llm/tipos';
import type { RegistroAgente } from '../agent/log';
import { executarAgente, MENSAGEM_ERRO_INFRA, MENSAGEM_PROVEDOR_INDISPONIVEL } from '../agent/loop';
import { hojeSaoPaulo, semanaAlvo } from '../datas';
import { ErroApi } from '../erros';
import { calcularNumerosReais } from '../numeros-reais';
import { corpoPrevisaoSchema, validar } from '../validacao';

type Dependencias = {
  agora: () => Date;
  criarLlm: () => LlmClient;
  registro: RegistroAgente;
};

// Preço por milhão de tokens (seção 7.6); sem a variável vale 0, o caso de um modelo gratuito.
function lerPrecos(env: NodeJS.ProcessEnv) {
  const numero = (valor: string | undefined) => (Number.isFinite(Number(valor)) && valor?.trim() ? Number(valor) : 0);
  return { entrada: numero(env.LLM_PRICE_IN_PER_1M), saida: numero(env.LLM_PRICE_OUT_PER_1M) };
}

type LinhaPrevisao = {
  id: number;
  semana_alvo: string;
  status: 'pendente' | 'aprovado';
  evento_descricao: string | null;
  evento_efeito: 'nenhum' | 'aumenta' | 'reduz';
  evento_percentual: number | null;
  confianca_geral: 'baixa' | 'media' | 'alta' | null;
};

type LinhaItem = {
  produto_id: number;
  produto: string;
  base_semana: number;
  quantidade_sugerida: number;
  custo_unitario: string; // numeric chega do pg como texto
  preco_venda: string;
  justificativa: string | null;
};

// Monta a resposta da seção 7.2 a partir do que foi gravado. Custo e preço são os valores do momento da previsão
// (previsao_itens), não os atuais do produto. Os números da RN8 são calculados aqui, pelo código.
async function carregarPrevisao(pool: pg.Pool, id: number) {
  const { rows: previsoes } = await pool.query<LinhaPrevisao>(
    `select id, semana_alvo, status, evento_descricao, evento_efeito, evento_percentual, confianca_geral
       from previsoes where id = $1`,
    [id],
  );
  const previsao = previsoes[0];
  if (!previsao) return null;
  const { rows: itens } = await pool.query<LinhaItem>(
    `select i.produto_id, p.nome as produto, i.base_semana, i.quantidade_sugerida, i.custo_unitario, i.preco_venda, i.justificativa
       from previsao_itens i join produtos p on p.id = i.produto_id
      where i.previsao_id = $1
      order by i.id`,
    [id],
  );
  const numeros = calcularNumerosReais(
    itens.map((i) => ({ ...i, custo_unitario: Number(i.custo_unitario), preco_venda: Number(i.preco_venda) })),
  );
  return {
    previsao_id: previsao.id,
    semana_alvo: previsao.semana_alvo,
    status: previsao.status,
    evento: { descricao: previsao.evento_descricao, efeito: previsao.evento_efeito, percentual: previsao.evento_percentual },
    confianca_geral: previsao.confianca_geral,
    itens: numeros.itens,
    totais: numeros.totais,
  };
}

export function rotasPrevisao(pool: pg.Pool, deps: Dependencias): Router {
  const rotas = Router();

  // RN9: bases da semana por produto e no total, para a prévia do evento. Não chama o LLM.
  // Com histórico insuficiente (RN3) responde 200 com `historico_suficiente: false`: a recusa acontece só ao gerar.
  rotas.get('/previsao/base', async (_req, res) => {
    const hoje = hojeSaoPaulo(deps.agora());
    let historico;
    try {
      historico = await consultarHistorico(pool, hoje);
    } catch (erro) {
      console.error('falha ao consultar a base da semana:', erro instanceof Error ? erro.message : String(erro));
      // C11: falha de banco na consulta usa a mesma mensagem controlada.
      throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    }
    const itens = historico.vendas_por_produto.map((p) => ({ produto_id: p.produto_id, produto: p.produto, base_semana: p.base_semana }));
    res.json({
      semana_alvo: semanaAlvo(hoje),
      dias_com_registro: historico.dias_com_registro,
      historico_suficiente: historico.dias_com_registro >= MINIMO_DIAS_COM_REGISTRO,
      itens,
      totais: { base: itens.reduce((soma, i) => soma + i.base_semana, 0) },
    });
  });

  // O rate limit (seção 7.4) fica para um PR seguinte.
  rotas.post('/previsao', async (req, res) => {
    // RN5: o evento é validado antes de qualquer outra coisa.
    const { evento } = validar(corpoPrevisaoSchema, req.body ?? {});

    // RN3 / C7: sem histórico suficiente o LLM nem é criado.
    const hoje = hojeSaoPaulo(deps.agora());
    let dias: number;
    try {
      dias = await contarDiasComRegistro(pool, hoje);
    } catch (erro) {
      // C11: falha de banco na consulta vira 503 controlado, e o processo segue atendendo.
      console.error('falha ao contar os dias com registro:', erro instanceof Error ? erro.message : String(erro));
      throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    }
    if (dias < MINIMO_DIAS_COM_REGISTRO) {
      throw new ErroApi(
        'historico_insuficiente',
        `Faltam registros de vendas: é preciso ter vendas registradas em pelo menos ${MINIMO_DIAS_COM_REGISTRO} dias dos últimos 30, e há ${dias}. Registre as vendas dos outros dias e tente de novo.`,
      );
    }

    let llm: LlmClient;
    try {
      llm = deps.criarLlm();
    } catch (erro) {
      console.error('configuração do LLM inválida:', erro instanceof Error ? erro.message : String(erro));
      throw new ErroApi('servico_indisponivel', MENSAGEM_PROVEDOR_INDISPONIVEL);
    }

    const resultado = await executarAgente({
      pool,
      llm,
      evento,
      hoje,
      semanaAlvo: semanaAlvo(hoje),
      registro: deps.registro,
      precos: lerPrecos(process.env),
    });

    // A previsão já está gravada; a resposta é lida do banco para mostrar exatamente o que foi salvo.
    let previsao;
    try {
      previsao = await carregarPrevisao(pool, resultado.previsao_id);
    } catch (erro) {
      console.error('falha ao ler a previsão salva:', erro instanceof Error ? erro.message : String(erro));
      throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    }
    if (!previsao) throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    res.json(previsao);
  });

  return rotas;
}
