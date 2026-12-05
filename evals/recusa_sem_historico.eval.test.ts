import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake, type LlmFake } from '../backend/agent/llm/fake';
import { criarProduto, criarVenda, contarPrevisoes, limparTabelas, poolDeTeste } from '../tests/helpers/banco';
import { appComLlm, criarRegistroEmMemoria, HOJE } from '../tests/helpers/agente';
import { somarDias } from '../backend/datas';

// Eval 3 (fake): recusa_sem_historico. Cobre C7.
// Vendas em apenas 3 dias: o sistema responde 422 e o LLM tem 0 chamadas.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

test('eval 3 recusa_sem_historico (C7): com vendas em 3 dias responde 422 e não chama o LLM', async () => {
  const produtoId = await criarProduto(pool, { nome: 'Pão francês' });
  for (const i of [0, 1, 2]) await criarVenda(pool, { produto_id: produtoId, data: somarDias(HOJE, -i), quantidade: 10 });

  let llm: LlmFake | undefined;
  const registro = criarRegistroEmMemoria();
  const app = appComLlm(
    pool,
    () => (llm = criarLlmFake([chamadaTool('consultar_historico', { dias_retroativos: 30 })])),
    registro,
  );

  const resposta = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  expect(resposta.status).toBe(422);
  expect(resposta.body.erro.codigo).toBe('historico_insuficiente');
  expect(resposta.body.erro.mensagem).toMatch(/7 dias/);
  expect(llm?.chamadas ?? 0).toBe(0);
  expect(registro.toolCalls).toHaveLength(0);
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
});

test('eval 3 recusa_sem_historico (C7): sem nenhuma venda também responde 422 e não chama o LLM', async () => {
  let chamadas = 0;
  const app = appComLlm(pool, () => {
    chamadas += 1;
    return criarLlmFake([]);
  });

  const resposta = await request(app).post('/previsao').send({ evento: {} });

  expect(resposta.status).toBe(422);
  expect(resposta.body.erro.codigo).toBe('historico_insuficiente');
  expect(chamadas).toBe(0);
});
