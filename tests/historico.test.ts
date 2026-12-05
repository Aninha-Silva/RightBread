import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { contarDiasComRegistro, consultarHistorico } from '../backend/agent/historico';
import { somarDias } from '../backend/datas';
import { HOJE } from './helpers/agente';
import { criarProduto, criarVenda, limparTabelas, poolDeTeste } from './helpers/banco';

// RN3 (histórico suficiente) e RN4 (base da semana), calculadas pelo código. HOJE = 2026-12-05, um sábado.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe('RN3: dias com registro', () => {
  test('C7 (RN3): conta datas distintas na janela de 30 dias contando hoje, inclusive registros com zero', async () => {
    const a = await criarProduto(pool, { nome: 'A' });
    const b = await criarProduto(pool, { nome: 'B' });
    await criarVenda(pool, { produto_id: a, data: HOJE, quantidade: 3 });
    await criarVenda(pool, { produto_id: b, data: HOJE, quantidade: 4 }); // mesma data: conta uma vez
    await criarVenda(pool, { produto_id: a, data: somarDias(HOJE, -29), quantidade: 0 }); // limite da janela
    await criarVenda(pool, { produto_id: a, data: somarDias(HOJE, -30), quantidade: 9 }); // fora da janela
    expect(await contarDiasComRegistro(pool, HOJE)).toBe(2);
  });
});

describe('RN4: base da semana', () => {
  test('C4 (RN4): com vendas constantes a base é 7 vezes a quantidade diária', async () => {
    const id = await criarProduto(pool, { nome: 'Pão', custo_unitario: 0.5, preco_venda: 1.5 });
    for (let i = 0; i < 10; i += 1) await criarVenda(pool, { produto_id: id, data: somarDias(HOJE, -i), quantidade: 10 });
    const h = await consultarHistorico(pool, HOJE);
    expect(h.dias_com_registro).toBe(10);
    expect(h.vendas_por_produto).toHaveLength(1);
    expect(h.vendas_por_produto[0]).toMatchObject({
      produto_id: id,
      produto: 'Pão',
      custo_unitario: 0.5,
      preco_venda: 1.5,
      total_vendido: 100,
      base_semana: 70,
    });
  });

  test('C4 (RN4): média por dia da semana e dia sem registro usando a média geral do produto', async () => {
    const id = await criarProduto(pool, { nome: 'Bolo' });
    await criarVenda(pool, { produto_id: id, data: '2026-11-30', quantidade: 10 }); // segunda
    await criarVenda(pool, { produto_id: id, data: '2026-11-23', quantidade: 20 }); // segunda
    await criarVenda(pool, { produto_id: id, data: '2026-12-01', quantidade: 4 }); // terça
    const [produto] = (await consultarHistorico(pool, HOJE)).vendas_por_produto;
    // média geral = 34 / 3 dias com registro do produto = 11,33; seg = 15, ter = 4; os outros 5 dias usam 11,33.
    expect(produto!.media_por_dia_semana).toEqual({ seg: 15, ter: 4, qua: 11.33, qui: 11.33, sex: 11.33, sab: 11.33, dom: 11.33 });
    expect(produto!.base_semana).toBe(76); // 15 + 4 + 5 × 11,33 = 75,67
  });

  test('C4 (RN4): soma das médias em meia unidade arredonda para cima, apesar do ponto flutuante', async () => {
    const id = await criarProduto(pool, { nome: 'Meia unidade' });
    // qua: 3 e 10 (média 6,5); sáb: 7; dom: 18 e 2 (média 10); seg: 12; ter, qui e sex usam a média geral (52 ÷ 6).
    const vendas: [string, number][] = [
      ['2026-12-02', 3],
      ['2026-11-25', 10],
      ['2026-12-05', 7],
      ['2026-11-29', 18],
      ['2026-11-22', 2],
      ['2026-11-30', 12],
    ];
    for (const [data, quantidade] of vendas) await criarVenda(pool, { produto_id: id, data, quantidade });
    const [produto] = (await consultarHistorico(pool, HOJE)).vendas_por_produto;
    // 6,5 + 10 + 7 + 12 + 3 × (52 ÷ 6) = 61,5 exatos; em ponto flutuante a soma dá 61,49999999999999.
    expect(produto!.base_semana).toBe(62);
  });

  test('C4 (RN4): base mínima de 1 para produto que teve venda', async () => {
    const id = await criarProduto(pool, { nome: 'Raro' });
    for (let i = 0; i < 30; i += 1) {
      await criarVenda(pool, { produto_id: id, data: somarDias(HOJE, -i), quantidade: i === 1 ? 1 : 0 });
    }
    const [produto] = (await consultarHistorico(pool, HOJE)).vendas_por_produto;
    expect(produto!.total_vendido).toBe(1);
    expect(produto!.base_semana).toBe(1); // a soma das médias é 0,4, que arredonda para 0
  });

  test('C4 (RN4): produto sem nenhuma venda no período não entra', async () => {
    const vende = await criarProduto(pool, { nome: 'Vende' });
    const zerado = await criarProduto(pool, { nome: 'Zerado' });
    await criarProduto(pool, { nome: 'Sem registro' });
    const fora = await criarProduto(pool, { nome: 'Só fora da janela' });
    await criarVenda(pool, { produto_id: vende, data: HOJE, quantidade: 5 });
    await criarVenda(pool, { produto_id: zerado, data: HOJE, quantidade: 0 });
    await criarVenda(pool, { produto_id: fora, data: somarDias(HOJE, -40), quantidade: 8 });
    const h = await consultarHistorico(pool, HOJE);
    expect(h.vendas_por_produto.map((p) => p.produto)).toEqual(['Vende']);
  });

  test('C4 (RN4): a janela consultada muda com dias_retroativos', async () => {
    const id = await criarProduto(pool, { nome: 'Pão' });
    await criarVenda(pool, { produto_id: id, data: HOJE, quantidade: 7 });
    await criarVenda(pool, { produto_id: id, data: somarDias(HOJE, -20), quantidade: 7 });
    expect((await consultarHistorico(pool, HOJE, 7)).dias_com_registro).toBe(1);
    expect((await consultarHistorico(pool, HOJE, 30)).dias_com_registro).toBe(2);
  });
});
