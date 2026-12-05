import type express from 'express';
import type pg from 'pg';
import { criarApp } from '../../backend/app';
import type { LlmClient } from '../../backend/agent/llm/tipos';
import type { LinhaResumo, LinhaToolCall, RegistroAgente } from '../../backend/agent/log';
import { hojeSaoPaulo, somarDias } from '../../backend/datas';
import { criarProduto, criarVenda } from './banco';

// 2026-12-05 12:00 em São Paulo (sábado).
export const AGORA = new Date('2026-12-05T15:00:00Z');
export const HOJE = hojeSaoPaulo(AGORA);

// Registro em memória: os testes inspecionam as linhas sem escrever em logs/agent.log.
export type RegistroEmMemoria = RegistroAgente & { toolCalls: LinhaToolCall[]; resumos: LinhaResumo[] };

export function criarRegistroEmMemoria(): RegistroEmMemoria {
  const toolCalls: LinhaToolCall[] = [];
  const resumos: LinhaResumo[] = [];
  return {
    toolCalls,
    resumos,
    toolCall: (linha) => void toolCalls.push(linha),
    resumo: (linha) => void resumos.push(linha),
  };
}

export type ProdutoDeTeste = { id: number; nome: string };

// Monta `dias` dias seguidos de vendas (terminando hoje) com a mesma quantidade diária por produto.
// Com quantidade constante, a base da semana (RN4) é 7 × quantidadePorDia para cada produto.
export async function criarHistorico(
  pool: pg.Pool,
  opcoes: { dias?: number; quantidadePorDia?: number; nomes?: string[] } = {},
): Promise<{ produtos: ProdutoDeTeste[]; base: number }> {
  const dias = opcoes.dias ?? 14;
  const quantidade = opcoes.quantidadePorDia ?? 10;
  const nomes = opcoes.nomes ?? ['Pão francês', 'Bolo de cenoura'];
  const produtos: ProdutoDeTeste[] = [];
  for (const nome of nomes) {
    produtos.push({ id: await criarProduto(pool, { nome, custo_unitario: 0.5, preco_venda: 1.5 }), nome });
  }
  for (let i = 0; i < dias; i += 1) {
    for (const produto of produtos) {
      await criarVenda(pool, { produto_id: produto.id, data: somarDias(HOJE, -i), quantidade });
    }
  }
  return { produtos, base: 7 * quantidade };
}

export function appComLlm(
  pool: pg.Pool,
  criarLlm: () => LlmClient,
  registro: RegistroAgente = criarRegistroEmMemoria(),
): express.Express {
  return criarApp(pool, { agora: () => AGORA, criarLlm, registro });
}

// Argumentos válidos de salvar_previsao: um item por produto, com a quantidade pedida.
export function itensDePrevisao(produtos: ProdutoDeTeste[], quantidade: number) {
  return produtos.map((p) => ({ produto_id: p.id, quantidade_sugerida: quantidade, justificativa: `Média semanal de ${p.nome}.` }));
}
