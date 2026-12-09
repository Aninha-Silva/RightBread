import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarLlmFake, type LlmFake } from '../backend/agent/llm/fake';
import { MENSAGEM_ERRO_INFRA } from '../backend/agent/loop';
import { somarDias } from '../backend/datas';
import { appComLlm, criarHistorico, HOJE } from './helpers/agente';
import { criarProduto, criarVenda, limparTabelas, poolComFalha, poolDeTeste } from './helpers/banco';

// GET /previsao/base (RN9): bases da semana por produto e no total, para a prévia do evento. Nunca chama o LLM.

let pool: pg.Pool;
let llm: LlmFake;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  llm = criarLlmFake([]);
});

afterAll(async () => {
  await pool?.end();
});

const app = (p: pg.Pool = pool) => appComLlm(p, () => llm);

describe('GET /previsao/base', () => {
  test('C3 (RN9): devolve a base por produto e o total, com a semana-alvo, sem chamar o LLM', async () => {
    const { produtos } = await criarHistorico(pool); // 14 dias, base 70 por produto

    const resposta = await request(app()).get('/previsao/base');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      semana_alvo: '2026-W50',
      dias_com_registro: 14,
      historico_suficiente: true,
      itens: produtos.map((p) => ({ produto_id: p.id, produto: p.nome, base_semana: 70 })),
      totais: { base: 140 },
    });
    expect(llm.chamadas).toBe(0);
  });

  test('C3 (RN3): com menos de 7 dias de registro responde 200 com historico_suficiente false', async () => {
    await criarHistorico(pool, { dias: 3 });

    const resposta = await request(app()).get('/previsao/base');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({ dias_com_registro: 3, historico_suficiente: false, totais: { base: 140 } });
    expect(resposta.body.itens).toHaveLength(2);
  });

  test('C3 (RN3): exatamente 7 dias de registro já é histórico suficiente', async () => {
    await criarHistorico(pool, { dias: 7 });
    const resposta = await request(app()).get('/previsao/base');
    expect(resposta.body).toMatchObject({ dias_com_registro: 7, historico_suficiente: true });
  });

  test('C3 (RN4): sem nenhuma venda devolve lista vazia e total zero', async () => {
    await criarProduto(pool, { nome: 'Pão francês' });

    const resposta = await request(app()).get('/previsao/base');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      semana_alvo: '2026-W50',
      dias_com_registro: 0,
      historico_suficiente: false,
      itens: [],
      totais: { base: 0 },
    });
  });

  test('C3 (RN4): produto só com vendas zero fica de fora; uma única venda dá base 7 × quantidade', async () => {
    const zerado = await criarProduto(pool, { nome: 'Broa' });
    const unico = await criarProduto(pool, { nome: 'Sonho' });
    for (let i = 0; i < 7; i += 1) await criarVenda(pool, { produto_id: zerado, data: somarDias(HOJE, -i), quantidade: 0 });
    await criarVenda(pool, { produto_id: unico, data: HOJE, quantidade: 3 });

    const resposta = await request(app()).get('/previsao/base');

    expect(resposta.body.itens).toEqual([{ produto_id: unico, produto: 'Sonho', base_semana: 21 }]);
    expect(resposta.body).toMatchObject({ dias_com_registro: 7, historico_suficiente: true, totais: { base: 21 } });
  });

  test('C11: banco fora do ar responde 503 controlado', async () => {
    await criarHistorico(pool);
    const resposta = await request(app(poolComFalha(pool, () => true))).get('/previsao/base');
    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ erro: { codigo: 'servico_indisponivel', mensagem: MENSAGEM_ERRO_INFRA } });

    // O processo segue atendendo: com o banco de volta, a mesma rota responde.
    expect((await request(app()).get('/previsao/base')).status).toBe(200);
  });
});
