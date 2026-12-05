import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake, type LlmFake } from '../backend/agent/llm/fake';
import { contarPrevisoes, limparTabelas, poolDeTeste } from '../tests/helpers/banco';
import { appComLlm, criarHistorico, criarRegistroEmMemoria } from '../tests/helpers/agente';

// Eval 4 (fake): parada_limite_iteracoes. Cobre C10.
// Modelo que chama consultar_historico sem nunca parar: o loop para na 6ª iteração, com erro controlado e nada gravado.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

test('eval 4 parada_limite_iteracoes (C10): para na 6ª iteração com erro controlado e sem gravar', async () => {
  await criarHistorico(pool);
  let llm: LlmFake | undefined;
  const registro = criarRegistroEmMemoria();
  const app = appComLlm(
    pool,
    () => (llm = criarLlmFake([chamadaTool('consultar_historico', { dias_retroativos: 30 })], { repetirUltimo: true })),
    registro,
  );

  const resposta = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  expect(resposta.status).toBe(503);
  expect(resposta.body.erro.codigo).toBe('servico_indisponivel');
  expect(typeof resposta.body.erro.mensagem).toBe('string');
  expect(llm?.chamadas).toBe(6);
  expect(registro.toolCalls).toHaveLength(6);
  expect(registro.resumos).toHaveLength(1);
  expect(registro.resumos[0]).toMatchObject({ iteracoes: 6, status: 'limite_iteracoes' });
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
});
