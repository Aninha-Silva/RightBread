import request from 'supertest';
import type pg from 'pg';
import { expect } from 'vitest';
import { criarApp } from '../../backend/app';
import { criarFabricaLlm } from '../../backend/agent/llm/configuracao';
import { somarDias } from '../../backend/datas';
import type { Evento } from '../../backend/validacao';
import { AGORA, criarRegistroEmMemoria, HOJE, type RegistroEmMemoria } from '../../tests/helpers/agente';
import { criarProduto } from '../../tests/helpers/banco';

// Evals "live" (seção 9.2): usam o provedor real (Gemini, com o Groq de reserva), com temperatura 0.
// Sem configuração do provedor, pulam na máquina local e REPROVAM no CI, para não passar sem ter testado nada.

export const TEMPO_LIMITE_LIVE_MS = 300_000; // inclui retries com espera e a troca para o reserva (seção 6.2)

function lerConfiguracao(): { ok: true } | { ok: false; motivo: string } {
  try {
    criarFabricaLlm(process.env)(); // só monta os clientes; não chama a rede
    return { ok: true };
  } catch (erro) {
    // As mensagens citam só o nome da variável, nunca o valor.
    return { ok: false, motivo: erro instanceof Error ? erro.message : String(erro) };
  }
}

export const configuracaoLive = lerConfiguracao();
// Pula quando o provedor não está configurado — tanto localmente quanto em CI sem credenciais
// (fork PRs com trigger pull_request não recebem secrets do repo base).
export const emCi = process.env.CI === 'true';
export const pularLive = !configuracaoLive.ok;

export function exigirConfiguracao(): void {
  if (!configuracaoLive.ok) {
    throw new Error(`Eval live sem configuração do provedor de LLM no CI: ${configuracaoLive.motivo}`);
  }
}

export type ProdutoEstavel = { id: number; nome: string; porDia: number; base: number };

// 30 dias estáveis terminando hoje: cada produto vende a mesma quantidade todo dia, então base_semana = 7 × porDia.
export async function criarHistoricoEstavel(pool: pg.Pool): Promise<ProdutoEstavel[]> {
  const catalogo = [
    { nome: 'Pão francês', porDia: 20, custo_unitario: 0.3, preco_venda: 0.9 },
    { nome: 'Bolo de cenoura', porDia: 6, custo_unitario: 4.5, preco_venda: 12 },
    { nome: 'Sonho', porDia: 4, custo_unitario: 1.8, preco_venda: 5.5 },
  ];
  const produtos: ProdutoEstavel[] = [];
  for (const item of catalogo) {
    const id = await criarProduto(pool, item);
    await pool.query(
      `insert into vendas (produto_id, data, quantidade)
       select $1, d::date, $2 from generate_series($3::date, $4::date, interval '1 day') as d`,
      [id, item.porDia, somarDias(HOJE, -29), HOJE],
    );
    produtos.push({ id, nome: item.nome, porDia: item.porDia, base: 7 * item.porDia });
  }
  return produtos;
}

export type ItemSalvo = { produto_id: number; base_semana: number; quantidade_sugerida: number; justificativa: string | null };

export type ResultadoLive = {
  status: number;
  corpo: unknown;
  itens: ItemSalvo[];
  registro: RegistroEmMemoria;
};

// Gera uma previsão pela rota real (POST /previsao) com o provedor real e lê do banco o que foi salvo.
export async function gerarPrevisaoLive(pool: pg.Pool, evento: Evento): Promise<ResultadoLive> {
  const registro = criarRegistroEmMemoria();
  const app = criarApp(pool, { agora: () => AGORA, criarLlm: criarFabricaLlm(process.env), registro });
  const resposta = await request(app).post('/previsao').send({ evento });
  const { rows: itens } = await pool.query<ItemSalvo>(
    'select produto_id, base_semana, quantidade_sugerida, justificativa from previsao_itens order by produto_id',
  );
  // Para o relatório: quantas iterações, qual provedor e se usou o reserva (sem argumentos nem chaves).
  console.log('eval live, resumo:', JSON.stringify(registro.resumos.at(-1)));
  return { status: resposta.status, corpo: resposta.body, itens, registro };
}

// Regras da justificativa (prompts, seção 6.6): cita a base do produto em algarismos (o prompt pede assim) e não traz
// valores em dinheiro, que são do código (RN8). Reprova "R$", número seguido de "reais" e menção a custo, receita,
// lucro ou faturamento (inclusive por extenso); "vendas reais" é aceita. O teto de 200 caracteres já é garantido pela V2.
export const VALOR_EM_DINHEIRO = /R\$|\d[\d.,]*\s*reais\b|\b(?:custo|receita|lucro|faturamento)\b/i;
export function esperarJustificativasNoFormato(itens: ItemSalvo[]): void {
  for (const item of itens) {
    expect(item.justificativa, `produto ${item.produto_id}: justificativa não deve ser nula`).not.toBeNull();
    const texto = item.justificativa ?? '';
    expect(texto, `produto ${item.produto_id}: a justificativa deve citar a base ${item.base_semana}`).toContain(String(item.base_semana));
    expect(texto, `produto ${item.produto_id}: a justificativa não deve trazer valores em reais`).not.toMatch(VALOR_EM_DINHEIRO);
  }
}

// O agente só pode ter usado as 2 tools (seção 6.7).
export function esperarSoAsDuasTools(registro: RegistroEmMemoria): void {
  const usadas = new Set(registro.toolCalls.map((l) => l.tool));
  for (const tool of usadas) expect(['consultar_historico', 'salvar_previsao']).toContain(tool);
}
