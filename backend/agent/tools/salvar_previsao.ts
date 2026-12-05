import { z } from 'zod';
import { lerArgumentos, type ContextoTool, type Tool } from './tipos';

// V2: schema da entrada. semana_alvo e o evento NÃO são parâmetros: o código os injeta ao gravar.
const entrada = z.object({
  itens: z
    .array(
      z.object({
        produto_id: z
          .number({ error: 'produto_id deve ser um número inteiro.' })
          .int('produto_id deve ser um número inteiro.')
          .positive('produto_id deve ser positivo.'),
        quantidade_sugerida: z
          .number({ error: 'quantidade_sugerida deve ser um número inteiro maior que zero.' })
          .int('quantidade_sugerida deve ser um número inteiro maior que zero.')
          .positive('quantidade_sugerida deve ser um número inteiro maior que zero.'),
        justificativa: z
          .string({ error: 'justificativa deve ser um texto.' })
          .max(200, 'justificativa deve ter no máximo 200 caracteres.'),
      }),
      { error: 'itens deve ser uma lista.' },
    )
    .min(1, 'Envie ao menos um item.'),
  confianca_geral: z.enum(['baixa', 'media', 'alta'], { error: 'confianca_geral deve ser baixa, media ou alta.' }),
});

const saida = z.union([
  z.object({ previsao_id: z.number().int(), status: z.literal('pendente') }),
  z.object({ erro: z.string() }),
]);

type Entrada = z.infer<typeof entrada>;
type Saida = z.infer<typeof saida>;

const TETO_MULTIPLO = 3; // RN7
const TOLERANCIA_PP = 5; // RN5
const EPSILON = 1e-9;

const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}%`;

// V3 a V6 (seção 6.3), nesta ordem. Devolve a mensagem para o modelo corrigir ou null se tudo vale.
function validarRegras(dados: Entrada, contexto: ContextoTool): string | null {
  const produtos = contexto.ultimaConsulta!.vendas_por_produto;
  const porId = new Map(produtos.map((p) => [p.produto_id, p]));

  // V3: exatamente os produtos com venda na consulta, um item para cada (RN6).
  const contagem = new Map<number, number>();
  for (const item of dados.itens) contagem.set(item.produto_id, (contagem.get(item.produto_id) ?? 0) + 1);
  const repetidos = [...contagem].filter(([, n]) => n > 1).map(([id]) => id);
  const desconhecidos = [...contagem.keys()].filter((id) => !porId.has(id));
  const faltando = produtos.filter((p) => !contagem.has(p.produto_id));
  const problemasV3: string[] = [];
  if (repetidos.length > 0) problemasV3.push(`Há mais de um item para o produto_id ${repetidos.join(', ')}; envie um item por produto.`);
  if (desconhecidos.length > 0) {
    problemasV3.push(`Estes produto_id não têm venda na consulta de histórico: ${desconhecidos.join(', ')}. Use só os produtos devolvidos por consultar_historico.`);
  }
  if (faltando.length > 0) {
    problemasV3.push(
      `Faltam itens para: ${faltando.map((p) => `${p.produto} (produto_id ${p.produto_id})`).join(', ')}. A previsão deve ter exatamente um item para cada produto com venda.`,
    );
  }
  if (produtos.length === 0) problemasV3.push('A consulta não devolveu produtos com venda; não há o que prever.');
  if (problemasV3.length > 0) return problemasV3.join(' ');

  // V4: teto de 3 × base por produto (RN7).
  const acimaDoTeto = dados.itens
    .map((item) => ({ item, produto: porId.get(item.produto_id)! }))
    .filter(({ item, produto }) => item.quantidade_sugerida > TETO_MULTIPLO * produto.base_semana);
  if (acimaDoTeto.length > 0) {
    const linhas = acimaDoTeto.map(
      ({ item, produto }) =>
        `${produto.produto} (produto_id ${produto.produto_id}): sugerido ${item.quantidade_sugerida}, base ${produto.base_semana}, teto ${TETO_MULTIPLO * produto.base_semana}`,
    );
    return `Quantidade acima do teto de ${TETO_MULTIPLO} × a base da semana: ${linhas.join('; ')}. Reduza.`;
  }

  const somaBase = produtos.reduce((s, p) => s + p.base_semana, 0);
  const somaSugerida = dados.itens.reduce((s, i) => s + i.quantidade_sugerida, 0);
  const { efeito, percentual } = contexto.evento;

  // V5: o sinal do efeito é respeitado (RN5).
  if (efeito === 'aumenta' && somaSugerida < somaBase) {
    return `O evento aumenta a demanda, mas a soma sugerida (${somaSugerida}) ficou abaixo da soma das bases (${somaBase}). Aumente as quantidades.`;
  }
  if (efeito === 'reduz' && somaSugerida > somaBase) {
    return `O evento reduz a demanda, mas a soma sugerida (${somaSugerida}) ficou acima da soma das bases (${somaBase}). Reduza as quantidades.`;
  }

  // V6: com percentual, a variação total fica a ±5 pontos percentuais do valor com sinal (RN5).
  if (efeito !== 'nenhum' && percentual !== undefined) {
    const alvo = efeito === 'aumenta' ? percentual : -percentual;
    const variacao = ((somaSugerida - somaBase) / somaBase) * 100;
    if (Math.abs(variacao - alvo) > TOLERANCIA_PP + EPSILON) {
      return `Com o evento ${efeito} ${percentual}%, a variação total deve ficar entre ${pct(alvo - TOLERANCIA_PP)} e ${pct(alvo + TOLERANCIA_PP)}, mas ficou em ${pct(variacao)} (soma sugerida ${somaSugerida}, soma das bases ${somaBase}). Ajuste as quantidades.`;
    }
  }
  return null;
}

// Cria uma previsão nova; não apaga nem altera nenhum dado existente.
export const salvarPrevisaoTool: Tool<typeof entrada, typeof saida> = {
  name: 'salvar_previsao',
  description:
    'Salva a previsão de produção da próxima semana. Use depois de consultar o histórico. Se houver erro de validação, corrija e chame de novo.',
  entrada,
  saida,
  async executar(argumentos, contexto): Promise<Saida> {
    // V1: existe uma consulta de histórico feita na execução.
    if (!contexto.ultimaConsulta) {
      return { erro: 'Antes de salvar, chame consultar_historico para ver o histórico de vendas.' };
    }
    // V2: schema Zod.
    const lidos = lerArgumentos(entrada, argumentos);
    if (!lidos.ok) return { erro: lidos.erro };
    // V3 a V6.
    const erro = validarRegras(lidos.dados, contexto);
    if (erro) return { erro };

    return gravar(lidos.dados, contexto);
  },
};

// Grava previsão e itens numa transação. Falha de banco é lançada (erro de infraestrutura), não devolvida ao modelo.
async function gravar(dados: Entrada, contexto: ContextoTool): Promise<Saida> {
  const porId = new Map(contexto.ultimaConsulta!.vendas_por_produto.map((p) => [p.produto_id, p]));
  const { evento } = contexto;
  const client = await contexto.pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query<{ id: number }>(
      `insert into previsoes (semana_alvo, evento_descricao, evento_efeito, evento_percentual, confianca_geral)
       values ($1, $2, $3, $4, $5) returning id`,
      [contexto.semanaAlvo, evento.descricao ?? null, evento.efeito, evento.percentual ?? null, dados.confianca_geral],
    );
    const previsaoId = rows[0]!.id;
    const produtos = dados.itens.map((i) => porId.get(i.produto_id)!);
    await client.query(
      `insert into previsao_itens (previsao_id, produto_id, base_semana, quantidade_sugerida, justificativa, custo_unitario, preco_venda)
       select $1, p, b, q, j, c, v
         from unnest($2::int[], $3::int[], $4::int[], $5::text[], $6::numeric[], $7::numeric[]) as t(p, b, q, j, c, v)`,
      [
        previsaoId,
        dados.itens.map((i) => i.produto_id),
        produtos.map((p) => p.base_semana),
        dados.itens.map((i) => i.quantidade_sugerida),
        dados.itens.map((i) => i.justificativa),
        produtos.map((p) => p.custo_unitario),
        produtos.map((p) => p.preco_venda),
      ],
    );
    await client.query('commit');
    return { previsao_id: previsaoId, status: 'pendente' };
  } catch (erro) {
    await client.query('rollback').catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}
