import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake, type LlmFake } from '../backend/agent/llm/fake';
import { contarPrevisoes, limparTabelas, poolDeTeste } from '../tests/helpers/banco';
import { appComLlm, criarHistorico, criarRegistroEmMemoria, itensDePrevisao } from '../tests/helpers/agente';

// Eval 6 (fake): correcao_apos_validacao. Cobre C9.
// 1ª chamada de salvar_previsao com quantidade -5 e 2ª corrigida; variante em que o modelo nunca corrige.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

test('eval 6 correcao_apos_validacao (C9): quantidade -5 volta ao modelo, a correção é aceita e 1 previsão é salva', async () => {
  const { produtos, base } = await criarHistorico(pool);
  let llm: LlmFake | undefined;
  const registro = criarRegistroEmMemoria();
  const app = appComLlm(
    pool,
    () =>
      (llm = criarLlmFake([
        chamadaTool('consultar_historico', { dias_retroativos: 30 }),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, -5), confianca_geral: 'media' }),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, base), confianca_geral: 'media' }),
      ])),
    registro,
  );

  const resposta = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  expect(resposta.status).toBe(200);
  expect(resposta.body.status).toBe('pendente');
  expect(llm?.chamadas).toBe(3);
  // O erro de validação foi devolvido ao modelo como resultado da tool.
  const salvamentos = registro.toolCalls.filter((l) => l.tool === 'salvar_previsao');
  expect(salvamentos.map((l) => l.status)).toEqual(['ok', 'ok']);
  expect(salvamentos[0]!.result).toMatch(/quantidade/i);
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 1, itens: produtos.length });
});

test('eval 6 correcao_apos_validacao (C9): se o modelo nunca corrige, erro controlado e nada gravado', async () => {
  const { produtos } = await criarHistorico(pool);
  const app = appComLlm(pool, () =>
    criarLlmFake(
      [
        chamadaTool('consultar_historico', { dias_retroativos: 30 }),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, -5), confianca_geral: 'media' }),
      ],
      { repetirUltimo: true },
    ),
  );

  const resposta = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  expect(resposta.status).toBe(503);
  expect(resposta.body.erro.codigo).toBe('servico_indisponivel');
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
});
