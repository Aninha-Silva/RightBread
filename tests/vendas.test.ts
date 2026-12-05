import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { criarProduto, criarVenda, limparTabelas, listarVendas, poolDeTeste } from './helpers/banco';

// 2026-12-05 12:00 em São Paulo.
const AGORA = new Date('2026-12-05T15:00:00Z');

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;
let pao: number;
let broa: number;

beforeEach(async () => {
  pool ??= poolDeTeste();
  app = criarApp(pool, { agora: () => AGORA });
  await limparTabelas(pool);
  pao = await criarProduto(pool, { nome: 'Pão francês' });
  broa = await criarProduto(pool, { nome: 'Broa de milho' });
});

afterAll(async () => {
  await pool?.end();
});

describe('POST /vendas', () => {
  test('C2: grava o lote na data escolhida e devolve o total de itens registrados', async () => {
    const resposta = await request(app)
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 120 },
          { produto_id: broa, quantidade: 30 },
        ],
      });
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ data: '2026-12-03', total_itens: 2 });
    expect(await listarVendas(pool)).toEqual([
      { produto_id: pao, data: '2026-12-03', quantidade: 120 },
      { produto_id: broa, data: '2026-12-03', quantidade: 30 },
    ]);
  });

  test('C2: sem data usa hoje em São Paulo e aceita hoje', async () => {
    const resposta = await request(app).post('/vendas').send({ itens: [{ produto_id: pao, quantidade: 5 }] });
    expect(resposta.status).toBe(200);
    expect(resposta.body.data).toBe('2026-12-05');
    expect(await listarVendas(pool)).toEqual([{ produto_id: pao, data: '2026-12-05', quantidade: 5 }]);
  });

  test('C2: salvar de novo a mesma data substitui os produtos enviados e mantém os não enviados', async () => {
    await criarVenda(pool, { produto_id: pao, data: '2026-12-03', quantidade: 100 });
    await criarVenda(pool, { produto_id: broa, data: '2026-12-03', quantidade: 40 });

    const resposta = await request(app)
      .post('/vendas')
      .send({ data: '2026-12-03', itens: [{ produto_id: pao, quantidade: 80 }] });
    expect(resposta.status).toBe(200);
    expect(resposta.body.total_itens).toBe(1);
    expect(await listarVendas(pool)).toEqual([
      { produto_id: pao, data: '2026-12-03', quantidade: 80 },
      { produto_id: broa, data: '2026-12-03', quantidade: 40 },
    ]);
  });

  test('C2: o mesmo produto em outra data não é afetado', async () => {
    await criarVenda(pool, { produto_id: pao, data: '2026-12-02', quantidade: 100 });
    await request(app).post('/vendas').send({ data: '2026-12-03', itens: [{ produto_id: pao, quantidade: 7 }] });
    expect(await listarVendas(pool)).toEqual([
      { produto_id: pao, data: '2026-12-02', quantidade: 100 },
      { produto_id: pao, data: '2026-12-03', quantidade: 7 },
    ]);
  });

  test('C2: zero digitado é um registro com zero (RN2), desde que haja outra quantidade maior que zero', async () => {
    const resposta = await request(app)
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 9 },
          { produto_id: broa, quantidade: 0 },
        ],
      });
    expect(resposta.status).toBe(200);
    expect(resposta.body.total_itens).toBe(2);
    expect(await listarVendas(pool)).toContainEqual({ produto_id: broa, data: '2026-12-03', quantidade: 0 });
  });

  test('C2: substituir por zero grava zero, não apaga o registro', async () => {
    await criarVenda(pool, { produto_id: broa, data: '2026-12-03', quantidade: 40 });
    await request(app)
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 1 },
          { produto_id: broa, quantidade: 0 },
        ],
      });
    expect(await listarVendas(pool)).toContainEqual({ produto_id: broa, data: '2026-12-03', quantidade: 0 });
  });

  test('C2: produto inexistente responde 404 e não grava nada do lote', async () => {
    const resposta = await request(app)
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 10 },
          { produto_id: 999999, quantidade: 3 },
        ],
      });
    expect(resposta.status).toBe(404);
    expect(resposta.body.erro.codigo).toBe('nao_encontrado');
    expect(await listarVendas(pool)).toEqual([]);
  });
});
