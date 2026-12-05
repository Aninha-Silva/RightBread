import { z } from 'zod';
import { consultarHistorico, DIAS_PADRAO } from '../historico';
import { lerArgumentos, type Tool } from './tipos';

const entrada = z.object({
  dias_retroativos: z
    .number({ error: 'dias_retroativos deve ser um número inteiro de 7 a 60.' })
    .int('dias_retroativos deve ser um número inteiro de 7 a 60.')
    .min(7, 'dias_retroativos deve ser no mínimo 7.')
    .max(60, 'dias_retroativos deve ser no máximo 60.')
    .default(DIAS_PADRAO),
});

const mediaPorDiaSemana = z.object({
  seg: z.number(),
  ter: z.number(),
  qua: z.number(),
  qui: z.number(),
  sex: z.number(),
  sab: z.number(),
  dom: z.number(),
});

const saida = z.union([
  z.object({
    dias_com_registro: z.number().int(),
    vendas_por_produto: z.array(
      z.object({
        produto_id: z.number().int(),
        produto: z.string(),
        custo_unitario: z.number(),
        preco_venda: z.number(),
        total_vendido: z.number().int(),
        base_semana: z.number().int(),
        media_por_dia_semana: mediaPorDiaSemana,
      }),
    ),
  }),
  z.object({ erro: z.string() }),
]);

// Só lê: não apaga nem altera nenhum dado.
export const consultarHistoricoTool: Tool<typeof entrada, typeof saida> = {
  name: 'consultar_historico',
  description:
    'Consulta as vendas dos últimos N dias e devolve, por produto, valores, total vendido, média por dia da semana e a base da semana.',
  entrada,
  saida,
  async executar(argumentos, contexto) {
    const lidos = lerArgumentos(entrada, argumentos);
    if (!lidos.ok) return { erro: lidos.erro };
    const historico = await consultarHistorico(contexto.pool, contexto.hoje, lidos.dados.dias_retroativos);
    contexto.ultimaConsulta = historico;
    return historico;
  },
};
