import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { criarLlmFake } from '../backend/agent/llm/fake';
import { criarRegistroEmMemoria } from './helpers/agente';
import { contarLinhas, contarPrevisoes, criarProduto, limparTabelas, poolDeTeste } from './helpers/banco';

// C8: dado inválido responde 422 (codigo "validacao") e não grava nada.

// 2026-12-05 12:00 em São Paulo.
const AGORA = new Date('2026-12-05T15:00:00Z');

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;
let produtoId: number;

beforeEach(async () => {
  pool ??= poolDeTeste();
  app = criarApp(pool, { agora: () => AGORA });
  await limparTabelas(pool);
  produtoId = await criarProduto(pool, { nome: 'Pão de queijo' });
});

afterAll(async () => {
  await pool?.end();
});

const produtoValido = { nome: 'Broa', custo_unitario: 1.5, preco_venda: 3 };

async function esperar422(resposta: request.Response) {
  expect(resposta.status).toBe(422);
  expect(resposta.body.erro.codigo).toBe('validacao');
  expect(typeof resposta.body.erro.mensagem).toBe('string');
}

describe('POST /produtos', () => {
  test.each([
    ['nome vazio', { ...produtoValido, nome: '' }],
    ['nome só com espaços', { ...produtoValido, nome: '   ' }],
    ['nome ausente', { custo_unitario: 1, preco_venda: 2 }],
    ['nome que não é texto', { ...produtoValido, nome: 123 }],
    ['nome com 61 caracteres', { ...produtoValido, nome: 'a'.repeat(61) }],
    ['custo negativo', { ...produtoValido, custo_unitario: -0.01 }],
    ['preço negativo', { ...produtoValido, preco_venda: -1 }],
    ['custo acima de 9999,99', { ...produtoValido, custo_unitario: 10000 }],
    ['preço acima de 9999,99', { ...produtoValido, preco_venda: 10000.01 }],
    ['custo com 3 casas decimais', { ...produtoValido, custo_unitario: 1.234 }],
    ['preço como texto', { ...produtoValido, preco_venda: '3,50' }],
    ['custo ausente', { nome: 'Broa', preco_venda: 3 }],
    ['preço nulo', { ...produtoValido, preco_venda: null }],
  ])('C8: %s responde 422 e não grava', async (_descricao, corpo) => {
    await esperar422(await request(app).post('/produtos').send(corpo));
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C8: nome repetido responde 422 e não grava', async () => {
    const resposta = await request(app).post('/produtos').send({ ...produtoValido, nome: 'Pão de queijo' });
    await esperar422(resposta);
    expect(resposta.body.erro.campos.nome).toMatch(/Já existe/);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C8: nome repetido com outra caixa e espaços nas pontas responde 422 e não grava', async () => {
    await esperar422(await request(app).post('/produtos').send({ ...produtoValido, nome: '  PÃO DE QUEIJO ' }));
    await esperar422(await request(app).post('/produtos').send({ ...produtoValido, nome: 'pão de queijo' }));
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C8: erro de campo vem junto do nome do campo', async () => {
    const resposta = await request(app).post('/produtos').send({ nome: '', custo_unitario: -1, preco_venda: 2 });
    await esperar422(resposta);
    expect(Object.keys(resposta.body.erro.campos).sort()).toEqual(['custo_unitario', 'nome']);
  });

  test('C8: corpo que não é JSON válido responde 422 e não grava', async () => {
    const resposta = await request(app).post('/produtos').set('Content-Type', 'application/json').send('{"nome": ');
    await esperar422(resposta);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C8: corpo acima de 100 KB responde 422 e não grava', async () => {
    const resposta = await request(app)
      .post('/produtos')
      .send({ ...produtoValido, nome: 'x'.repeat(110 * 1024) });
    await esperar422(resposta);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });
});

describe('POST /vendas', () => {
  const itensValidos = () => [{ produto_id: produtoId, quantidade: 10 }];

  test.each([
    ['quantidade negativa', -1],
    ['quantidade não inteira', 2.5],
    ['quantidade como texto', '5'],
    ['quantidade nula', null],
    ['quantidade acima de 100000', 100001],
  ])('C8: %s responde 422 e não grava', async (_descricao, quantidade) => {
    const resposta = await request(app)
      .post('/vendas')
      .send({ data: '2026-12-04', itens: [{ produto_id: produtoId, quantidade }, ...itensValidos().map((i) => ({ ...i, produto_id: i.produto_id + 1000 }))] });
    await esperar422(resposta);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test.each([
    ['data com formato errado', '05/12/2026'],
    ['data inexistente no calendário', '2026-02-30'],
    ['data que não é texto', 20261204],
    ['data vazia', ''],
    ['data futura (amanhã)', '2026-12-06'],
    ['data futura (ano que vem)', '2027-01-01'],
  ])('C8: %s responde 422 e não grava', async (_descricao, data) => {
    await esperar422(await request(app).post('/vendas').send({ data, itens: itensValidos() }));
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C8: data de amanhã em UTC mas ainda hoje em São Paulo é aceita; a de amanhã em São Paulo não', async () => {
    // 23:30 do dia 5 em São Paulo já é dia 6 em UTC.
    const noite = criarApp(pool, { agora: () => new Date('2026-12-06T02:30:00Z') });
    await esperar422(await request(noite).post('/vendas').send({ data: '2026-12-06', itens: itensValidos() }));
    expect((await request(noite).post('/vendas').send({ data: '2026-12-05', itens: itensValidos() })).status).toBe(200);
  });

  test.each([
    ['sem itens', []],
    ['itens ausentes', undefined],
    ['itens que não é lista', 'dez'],
    ['só quantidades zero', [{ produto_id: 1, quantidade: 0 }]],
    ['produto repetido no lote', [{ produto_id: 1, quantidade: 1 }, { produto_id: 1, quantidade: 2 }]],
    ['produto_id não inteiro', [{ produto_id: 1.5, quantidade: 1 }]],
    ['item sem produto_id', [{ quantidade: 1 }]],
  ])('C8: %s responde 422 e não grava', async (_descricao, itens) => {
    await esperar422(await request(app).post('/vendas').send({ data: '2026-12-04', itens }));
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C8: um item inválido no lote impede a gravação dos itens válidos', async () => {
    const outro = await criarProduto(pool, { nome: 'Broa' });
    const resposta = await request(app)
      .post('/vendas')
      .send({
        data: '2026-12-04',
        itens: [
          { produto_id: produtoId, quantidade: 10 },
          { produto_id: outro, quantidade: -3 },
        ],
      });
    await esperar422(resposta);
    expect(resposta.body.erro.campos['itens.1.quantidade']).toBeDefined();
    expect(await contarLinhas(pool)).toEqual({ produtos: 2, vendas: 0 });
  });

  test('C8: corpo ausente responde 422 e não grava', async () => {
    await esperar422(await request(app).post('/vendas'));
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });
});

describe('POST /previsao', () => {
  let criacoesDoLlm: number;
  let appPrevisao: ReturnType<typeof criarApp>;

  beforeEach(() => {
    criacoesDoLlm = 0;
    appPrevisao = criarApp(pool, {
      agora: () => AGORA,
      registro: criarRegistroEmMemoria(),
      criarLlm: () => {
        criacoesDoLlm += 1;
        return criarLlmFake([]);
      },
    });
  });

  const enviar = (evento: unknown) => request(appPrevisao).post('/previsao').send({ evento });

  test.each([
    ['evento com 201 caracteres', { descricao: 'a'.repeat(201), efeito: 'nenhum' }],
    ['descrição que não é texto', { descricao: 123 }],
    ['efeito desconhecido', { efeito: 'dobra' }],
    ['aumenta com percentual 201 (acima de 200)', { efeito: 'aumenta', percentual: 201 }],
    ['aumenta com percentual 0', { efeito: 'aumenta', percentual: 0 }],
    ['aumenta com percentual negativo', { efeito: 'aumenta', percentual: -5 }],
    ['reduz com percentual 91 (acima de 90)', { efeito: 'reduz', percentual: 91 }],
    ['reduz com percentual 0', { efeito: 'reduz', percentual: 0 }],
    ['percentual não inteiro', { efeito: 'aumenta', percentual: 15.5 }],
    ['percentual como texto', { efeito: 'aumenta', percentual: '15' }],
    ['percentual com efeito nenhum', { efeito: 'nenhum', percentual: 10 }],
    ['percentual sem efeito (padrão nenhum)', { percentual: 10 }],
    ['evento que não é objeto', 'Páscoa'],
  ])('C8: %s responde 422 e não grava nem chama o LLM', async (_descricao, evento) => {
    await esperar422(await enviar(evento));
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
    expect(criacoesDoLlm).toBe(0);
  });

  test('C8: o erro de campo do evento vem junto do nome do campo', async () => {
    const resposta = await enviar({ descricao: 'a'.repeat(201), efeito: 'reduz', percentual: 91 });
    await esperar422(resposta);
    expect(Object.keys(resposta.body.erro.campos).sort()).toEqual(['evento.descricao', 'evento.percentual']);
    expect(resposta.body.erro.campos['evento.descricao']).toMatch(/200 caracteres/);
  });

  test('C8: corpo que não é objeto responde 422', async () => {
    await esperar422(await request(appPrevisao).post('/previsao').send([1, 2]));
  });

  test.each([
    ['descrição de exatamente 200 caracteres', { descricao: 'a'.repeat(200) }],
    ['aumenta 200%', { efeito: 'aumenta', percentual: 200 }],
    ['reduz 90%', { efeito: 'reduz', percentual: 90 }],
    ['aumenta 1%', { efeito: 'aumenta', percentual: 1 }],
    ['aumenta sem percentual', { efeito: 'aumenta' }],
    ['evento ausente', undefined],
  ])('C8: %s passa na validação (e só então esbarra na falta de histórico)', async (_descricao, evento) => {
    const resposta = await enviar(evento);
    expect(resposta.status).toBe(422);
    expect(resposta.body.erro.codigo).toBe('historico_insuficiente');
    expect(criacoesDoLlm).toBe(0);
  });
});
