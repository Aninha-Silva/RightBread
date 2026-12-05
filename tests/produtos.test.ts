import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { contarLinhas, criarProduto, limparTabelas, poolDeTeste } from './helpers/banco';

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;

beforeEach(async () => {
  pool ??= poolDeTeste();
  app = criarApp(pool);
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe('GET /produtos e POST /produtos', () => {
  test('C1: sem produtos a lista vem vazia', async () => {
    const resposta = await request(app).get('/produtos');
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual([]);
  });

  test('C1: cadastra o produto e o devolve na lista com custo e preço como número', async () => {
    const criado = await request(app).post('/produtos').send({ nome: '  Bolo de cenoura ', custo_unitario: 5.5, preco_venda: 12 });
    expect(criado.status).toBe(201);
    expect(criado.body).toEqual({ id: expect.any(Number), nome: 'Bolo de cenoura', custo_unitario: 5.5, preco_venda: 12 });

    const lista = await request(app).get('/produtos');
    expect(lista.body).toEqual([criado.body]);
  });

  test('C1: aceita os limites 0 e 9999,99 e preço menor que custo (RN1)', async () => {
    const gratis = await request(app).post('/produtos').send({ nome: 'Amostra', custo_unitario: 0, preco_venda: 0 });
    const caro = await request(app).post('/produtos').send({ nome: 'Banquete', custo_unitario: 9999.99, preco_venda: 1 });
    expect([gratis.status, caro.status]).toEqual([201, 201]);
    expect(caro.body.custo_unitario).toBe(9999.99);
  });

  test('C1: lista os produtos em ordem alfabética sem diferenciar maiúsculas', async () => {
    await criarProduto(pool, { nome: 'broa' });
    await criarProduto(pool, { nome: 'Alfajor' });
    await criarProduto(pool, { nome: 'Chipa' });
    const lista = await request(app).get('/produtos');
    expect(lista.body.map((p: { nome: string }) => p.nome)).toEqual(['Alfajor', 'broa', 'Chipa']);
  });

  test('C1: nome com SQL dentro é gravado como texto, sem executar (queries parametrizadas)', async () => {
    const nome = "x'); drop table vendas; --";
    const criado = await request(app).post('/produtos').send({ nome, custo_unitario: 1, preco_venda: 2 });
    expect(criado.status).toBe(201);
    expect((await request(app).get('/produtos')).body[0].nome).toBe(nome);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C1: rota inexistente responde 404 no formato de erro', async () => {
    const resposta = await request(app).get('/nada');
    expect(resposta.status).toBe(404);
    expect(resposta.body.erro.codigo).toBe('nao_encontrado');
  });
});
