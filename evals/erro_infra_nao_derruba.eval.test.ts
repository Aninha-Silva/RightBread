import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake } from '../backend/agent/llm/fake';
import { contarPrevisoes, limparTabelas, poolComFalha, poolDeTeste } from '../tests/helpers/banco';
import { appComLlm, criarHistorico, criarRegistroEmMemoria, itensDePrevisao } from '../tests/helpers/agente';

// Eval 7 (fake): erro_infra_nao_derruba. Cobre C11.
// Banco falhando ao salvar: 503 controlado, e a requisição seguinte funciona.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

test('eval 7 erro_infra_nao_derruba (C11): banco falhando ao salvar responde 503 e a requisição seguinte funciona', async () => {
  const { produtos, base } = await criarHistorico(pool);
  let bancoFalhando = true;
  const poolInstavel = poolComFalha(pool, (sql) => bancoFalhando && /insert into previsoes/i.test(sql));
  const registro = criarRegistroEmMemoria();
  const app = appComLlm(
    poolInstavel,
    () =>
      criarLlmFake([
        chamadaTool('consultar_historico', { dias_retroativos: 30 }),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, base), confianca_geral: 'alta' }),
      ]),
    registro,
  );

  const falha = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  expect(falha.status).toBe(503);
  expect(falha.body.erro.codigo).toBe('servico_indisponivel');
  expect(falha.body.erro.mensagem).toBe('Não foi possível salvar a previsão. Tente novamente.');
  expect(registro.toolCalls.some((l) => l.tool === 'salvar_previsao' && l.status === 'erro')).toBe(true);
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });

  // O processo continua de pé: com o banco de volta, a próxima requisição salva a previsão.
  bancoFalhando = false;
  const sucesso = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  expect(sucesso.status).toBe(200);
  expect(sucesso.body.status).toBe('pendente');
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 1, itens: produtos.length });
});
