import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake } from '../backend/agent/llm/fake';
import { MENSAGEM_ERRO_INFRA } from '../backend/agent/loop';
import { appComLlm, criarHistorico, itensDePrevisao } from './helpers/agente';
import { contarPrevisoes, limparTabelas, poolComFalha, poolDeTeste } from './helpers/banco';

// Resposta de POST /previsao (seção 7.2) com os números reais da RN8, calculados pelo código.
// criarHistorico: 14 dias com 10 vendas por dia de cada produto => base_semana 70; custo 0,50 e preço 1,50.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

function roteiro(produtos: { id: number; nome: string }[], quantidade: number) {
  return () =>
    criarLlmFake([
      chamadaTool('consultar_historico', { dias_retroativos: 30 }),
      chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, quantidade), confianca_geral: 'media' }),
    ]);
}

describe('POST /previsao: números reais (RN8)', () => {
  test('C4 (RN8): devolve por produto base, variação, sugerido, custo, receita e justificativa, mais os totais', async () => {
    const { produtos } = await criarHistorico(pool);
    const app = appComLlm(pool, roteiro(produtos, 80));

    const resposta = await request(app).post('/previsao').send({ evento: { descricao: 'Páscoa', efeito: 'aumenta', percentual: 15 } });

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({
      previsao_id: expect.any(Number),
      semana_alvo: '2026-W50',
      status: 'pendente',
      evento: { descricao: 'Páscoa', efeito: 'aumenta', percentual: 15 },
      confianca_geral: 'media',
      itens: produtos.map((p) => ({
        produto_id: p.id,
        produto: p.nome,
        base_semana: 70,
        quantidade_sugerida: 80,
        variacao_unidades: 10,
        variacao_percentual: 14, // 10 ÷ 70 = 14,29%
        custo_estimado: 40, // 80 × 0,50
        receita_potencial: 120, // 80 × 1,50
        justificativa: `Média semanal de ${p.nome}.`,
      })),
      totais: { base: 140, sugerido: 160, variacao_unidades: 20, variacao_percentual: 14, custo_estimado: 80, receita_potencial: 240 },
    });
  });

  test('C4 (RN8): sem evento, os campos não informados do evento vêm como null e a variação é 0% (0 un)', async () => {
    const { produtos } = await criarHistorico(pool);
    const app = appComLlm(pool, roteiro(produtos, 70));

    const resposta = await request(app).post('/previsao').send({});

    expect(resposta.status).toBe(200);
    expect(resposta.body.evento).toEqual({ descricao: null, efeito: 'nenhum', percentual: null });
    expect(resposta.body.itens.map((i: { variacao_unidades: number; variacao_percentual: number }) => [i.variacao_unidades, i.variacao_percentual])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(resposta.body.totais).toMatchObject({ base: 140, sugerido: 140, variacao_unidades: 0, variacao_percentual: 0 });
  });

  test('C4 (RN8): custo e preço com centavos dão valores exatos em reais', async () => {
    const { produtos } = await criarHistorico(pool, { nomes: ['Sonho'] });
    await pool.query('update produtos set custo_unitario = 0.10, preco_venda = 0.35 where id = $1', [produtos[0]!.id]);
    const app = appComLlm(pool, roteiro(produtos, 73));

    const resposta = await request(app).post('/previsao').send({});

    expect(resposta.status).toBe(200);
    expect(resposta.body.itens[0]).toMatchObject({ custo_estimado: 7.3, receita_potencial: 25.55 });
    expect(resposta.body.totais).toMatchObject({ custo_estimado: 7.3, receita_potencial: 25.55 });
  });

  test('C11: se a leitura da previsão salva falhar, responde 503 controlado e o processo segue atendendo', async () => {
    const { produtos } = await criarHistorico(pool);
    let falhar = true;
    const comFalha = poolComFalha(pool, (sql) => falhar && sql.includes('from previsao_itens i'));
    const app = appComLlm(comFalha, roteiro(produtos, 70));

    const resposta = await request(app).post('/previsao').send({});
    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ erro: { codigo: 'servico_indisponivel', mensagem: MENSAGEM_ERRO_INFRA } });
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 1, itens: 2 }); // a gravação aconteceu antes da falha

    falhar = false;
    const seguinte = await request(app).get('/previsao/base');
    expect(seguinte.status).toBe(200);
  });
});
