import { z } from 'zod';
import { dataValida } from './datas';
import { ErroApi } from './erros';

// Valida a entrada com Zod. Dado inválido vira erro 422 (validacao) e nunca chega ao banco.
export function validar<T extends z.ZodType>(schema: T, dados: unknown): z.infer<T> {
  const resultado = schema.safeParse(dados);
  if (resultado.success) return resultado.data;

  const campos: Record<string, string> = {};
  for (const problema of resultado.error.issues) {
    const chave = problema.path.join('.') || 'corpo';
    campos[chave] ??= problema.message;
  }
  const mensagem = resultado.error.issues[0]?.message ?? 'Dados inválidos.';
  throw new ErroApi('validacao', mensagem, campos);
}

// Valor monetário (RN1): de 0 a 9999,99, com até 2 casas decimais.
function dinheiro(rotulo: string) {
  return z
    .number({ error: `${rotulo} deve ser um número.` })
    .min(0, `${rotulo} não pode ser negativo.`)
    .max(9999.99, `${rotulo} deve ser no máximo 9999,99.`)
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, `${rotulo} deve ter no máximo 2 casas decimais.`);
}

// RN1: nome de 1 a 60 caracteres (a unicidade sem diferenciar maiúsculas é garantida pelo índice do banco).
export const produtoSchema = z.object({
  nome: z
    .string({ error: 'O nome deve ser um texto.' })
    .trim()
    .min(1, 'Informe o nome do produto.')
    .max(60, 'O nome deve ter no máximo 60 caracteres.'),
  custo_unitario: dinheiro('O custo unitário'),
  preco_venda: dinheiro('O preço de venda'),
});

const itemVendaSchema = z.object({
  produto_id: z
    .number({ error: 'O produto deve ser informado.' })
    .int('O produto deve ser um número inteiro.')
    .positive('O produto deve ser um número positivo.'),
  quantidade: z
    .number({ error: 'Quantidade deve ser um número inteiro maior ou igual a zero.' })
    .int('Quantidade deve ser um número inteiro maior ou igual a zero.')
    .min(0, 'Quantidade deve ser um número inteiro maior ou igual a zero.')
    .max(100000, 'Quantidade deve ser no máximo 100000.'),
});

// RN2: lote de vendas de um dia. `hoje` vem de fora para a data futura seguir o fuso de São Paulo (RN12).
export function vendasSchema(hoje: string) {
  return z
    .object({
      data: z
        .string({ error: 'A data deve ser um texto no formato AAAA-MM-DD.' })
        .refine(dataValida, 'Data inválida. Use o formato AAAA-MM-DD.')
        .refine((d) => !dataValida(d) || d <= hoje, 'A data não pode ser futura.')
        .default(hoje),
      itens: z
        .array(itemVendaSchema, { error: 'Informe os itens vendidos.' })
        .min(1, 'Informe ao menos um item.')
        .max(500, 'O lote aceita no máximo 500 itens.'),
    })
    .superRefine((lote, ctx) => {
      const vistos = new Set<number>();
      lote.itens.forEach((item, i) => {
        if (vistos.has(item.produto_id)) {
          ctx.addIssue({ code: 'custom', path: ['itens', i, 'produto_id'], message: 'Produto repetido no lote.' });
        }
        vistos.add(item.produto_id);
      });
      if (!lote.itens.some((item) => item.quantidade > 0)) {
        ctx.addIssue({ code: 'custom', path: ['itens'], message: 'Informe ao menos uma quantidade maior que zero.' });
      }
    });
}

// RN5: evento informado pelo dono. A descrição é opcional (até 200 caracteres), o efeito padrão é `nenhum`
// e o percentual só vale com efeito (1 a 200 para `aumenta`, 1 a 90 para `reduz`).
export const eventoSchema = z
  .object(
    {
    descricao: z
      .string({ error: 'A descrição do evento deve ser um texto.' })
      .trim()
      .max(200, 'A descrição do evento deve ter no máximo 200 caracteres.')
      .optional(),
    efeito: z.enum(['nenhum', 'aumenta', 'reduz'], { error: 'O efeito deve ser nenhum, aumenta ou reduz.' }).default('nenhum'),
    percentual: z
      .number({ error: 'O percentual deve ser um número inteiro.' })
      .int('O percentual deve ser um número inteiro.')
      .optional(),
    },
    { error: 'O evento deve ser um objeto com descricao, efeito e percentual.' },
  )
  .superRefine((evento, ctx) => {
    if (evento.percentual === undefined) return;
    if (evento.efeito === 'nenhum') {
      ctx.addIssue({ code: 'custom', path: ['percentual'], message: 'O percentual só vale quando o efeito é aumenta ou reduz.' });
      return;
    }
    const maximo = evento.efeito === 'aumenta' ? 200 : 90;
    if (evento.percentual < 1 || evento.percentual > maximo) {
      ctx.addIssue({
        code: 'custom',
        path: ['percentual'],
        message: `O percentual deve ficar entre 1 e ${maximo} para o efeito ${evento.efeito}.`,
      });
    }
  });

export type Evento = z.infer<typeof eventoSchema>;

// Id da previsão na rota (texto da URL): inteiro positivo que cabe na coluna `serial` (int4).
const MAIOR_INT4 = 2_147_483_647;
const MENSAGEM_ID = 'O id da previsão deve ser um número inteiro positivo.';
export const idPrevisaoSchema = z
  .string({ error: MENSAGEM_ID })
  .regex(/^[1-9]\d{0,9}$/, MENSAGEM_ID)
  .transform(Number)
  .refine((id) => id <= MAIOR_INT4, MENSAGEM_ID);

// Corpo de POST /previsao: `{ evento: { descricao?, efeito?, percentual? } }`; sem evento vale "nenhum".
export const corpoPrevisaoSchema = z.object(
  { evento: eventoSchema.default({ efeito: 'nenhum' }) },
  { error: 'O corpo deve ser um objeto JSON com o evento.' },
);
