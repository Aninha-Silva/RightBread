import { Router } from 'express';
import type pg from 'pg';
import { contarDiasComRegistro, MINIMO_DIAS_COM_REGISTRO } from '../agent/historico';
import type { LlmClient } from '../agent/llm/tipos';
import type { RegistroAgente } from '../agent/log';
import { executarAgente, MENSAGEM_ERRO_INFRA, MENSAGEM_PROVEDOR_INDISPONIVEL } from '../agent/loop';
import { hojeSaoPaulo, semanaAlvo } from '../datas';
import { ErroApi } from '../erros';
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

export function rotasPrevisao(pool: pg.Pool, deps: Dependencias): Router {
  const rotas = Router();

  // Cálculo de números reais (RN8), totais e GET /previsao/base ficam para o PR 4; o rate limit, para o PR 6.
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
    res.json(resultado);
  });

  return rotas;
}
