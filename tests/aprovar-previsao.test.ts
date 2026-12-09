import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { criarLlmFake } from '../backend/agent/llm/fake';
import { MENSAGEM_ERRO_INFRA } from '../backend/agent/loop';
import { AGORA, criarRegistroEmMemoria } from './helpers/agente';
import { limparTabelas, poolComFalha, poolDeTeste } from './helpers/banco';

// PATCH /previsoes/:id/aprovar (RN11).

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

const app = (p: pg.Pool = pool) => criarApp(p, { agora: () => AGORA, criarLlm: () => criarLlmFake([]), registro: criarRegistroEmMemoria() });

async function criarPrevisao(status: 'pendente' | 'aprovado' = 'pendente'): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    "insert into previsoes (semana_alvo, evento_efeito, confianca_geral, status) values ('2026-W50', 'nenhum', 'media', $1) returning id",
    [status],
  );
  return rows[0]!.id;
}

async function lerStatus(): Promise<Record<number, string>> {
  const { rows } = await pool.query<{ id: number; status: string }>('select id, status from previsoes order by id');
  return Object.fromEntries(rows.map((r) => [r.id, r.status]));
}

describe('PATCH /previsoes/:id/aprovar', () => {
  test('C6 (RN11): muda a previsão pendente para aprovado e devolve a confirmação', async () => {
    const id = await criarPrevisao();

    const resposta = await request(app()).patch(`/previsoes/${id}/aprovar`);

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ previsao_id: id, status: 'aprovado' });
    expect(await lerStatus()).toEqual({ [id]: 'aprovado' });
  });

  test('C6 (RN11): aprova só a previsão pedida, sem tocar nas outras', async () => {
    const primeira = await criarPrevisao();
    const segunda = await criarPrevisao();

    await request(app()).patch(`/previsoes/${segunda}/aprovar`);

    expect(await lerStatus()).toEqual({ [primeira]: 'pendente', [segunda]: 'aprovado' });
  });

  test('C6 (RN11): aprovar uma previsão já aprovada responde 200 sem alterar nada', async () => {
    const id = await criarPrevisao('aprovado');
    // xmin muda a cada nova versão da linha: igual antes e depois prova que nada foi regravado.
    const ler = () => pool.query('select xmin::text as versao, * from previsoes where id = $1', [id]);
    const antes = await ler();

    const resposta = await request(app()).patch(`/previsoes/${id}/aprovar`);

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ previsao_id: id, status: 'aprovado' });
    const depois = await ler();
    expect(depois.rows).toEqual(antes.rows);
  });

  test('C6 (RN11): aprovações simultâneas da mesma previsão (clique duplo) respondem todas 200 aprovado', async () => {
    const id = await criarPrevisao();
    const servidor = app();

    const respostas = await Promise.all(Array.from({ length: 5 }, () => request(servidor).patch(`/previsoes/${id}/aprovar`)));

    expect(respostas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    for (const r of respostas) expect(r.body).toEqual({ previsao_id: id, status: 'aprovado' });
    expect(await lerStatus()).toEqual({ [id]: 'aprovado' });
  });

  test('C6 (RN11): id inexistente responde 404 nao_encontrado', async () => {
    const resposta = await request(app()).patch('/previsoes/999/aprovar');

    expect(resposta.status).toBe(404);
    expect(resposta.body).toEqual({ erro: { codigo: 'nao_encontrado', mensagem: 'Previsão não encontrada.' } });
  });

  test.each(['abc', '0', '-1', '1.5', '01', '2147483648', '99999999999'])(
    'C8: id inválido "%s" responde 422 validacao sem gravar nada',
    async (id) => {
      const existente = await criarPrevisao();

      const resposta = await request(app()).patch(`/previsoes/${id}/aprovar`);

      expect(resposta.status).toBe(422);
      expect(resposta.body.erro).toEqual({
        codigo: 'validacao',
        mensagem: 'O id da previsão deve ser um número inteiro positivo.',
        campos: { id: 'O id da previsão deve ser um número inteiro positivo.' },
      });
      expect(await lerStatus()).toEqual({ [existente]: 'pendente' });
    },
  );

  test('C11: conexão que cai no meio da aprovação responde 503 sem derrubar o processo, e a seguinte funciona', async () => {
    const id = await criarPrevisao();
    const poolProprio = poolDeTeste();
    // 1ª aquisição: a leitura rápida do status. 2ª: o cliente da transação, cuja conexão TCP é destruída logo depois
    // (como uma queda de rede no meio da aprovação).
    let aquisicoes = 0;
    poolProprio.on('acquire', (client) => {
      aquisicoes += 1;
      if (aquisicoes !== 2) return;
      setImmediate(() => (client as unknown as { connection: { stream: { destroy(): void } } }).connection.stream.destroy());
    });
    const servidor = app(poolProprio);

    try {
      const resposta = await request(servidor).patch(`/previsoes/${id}/aprovar`);
      expect(aquisicoes).toBe(2); // a falha aconteceu na transação, não na leitura rápida
      expect(resposta.status).toBe(503);
      expect(resposta.body).toEqual({ erro: { codigo: 'servico_indisponivel', mensagem: MENSAGEM_ERRO_INFRA } });
      expect(await lerStatus()).toEqual({ [id]: 'pendente' });

      // O cliente quebrado foi descartado; a próxima aprovação usa uma conexão nova.
      const seguinte = await request(servidor).patch(`/previsoes/${id}/aprovar`);
      expect(seguinte.status).toBe(200);
      expect(await lerStatus()).toEqual({ [id]: 'aprovado' });
    } finally {
      await poolProprio.end();
    }
  });

  test('C11: banco fora do ar responde 503 controlado e o processo segue atendendo', async () => {
    const id = await criarPrevisao();
    let falhar = true;
    const comFalha = poolComFalha(pool, (sql) => falhar && sql.includes('previsoes'));
    const servidor = app(comFalha);

    const resposta = await request(servidor).patch(`/previsoes/${id}/aprovar`);
    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ erro: { codigo: 'servico_indisponivel', mensagem: MENSAGEM_ERRO_INFRA } });

    falhar = false;
    const seguinte = await request(servidor).patch(`/previsoes/${id}/aprovar`);
    expect(seguinte.status).toBe(200);
    expect(seguinte.body).toEqual({ previsao_id: id, status: 'aprovado' });
  });
});
