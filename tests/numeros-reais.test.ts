import { describe, expect, test } from 'vitest';
import { calcularNumerosReais, variacaoPercentual, type ItemParaCalculo } from '../backend/numeros-reais';

// RN8: números reais da previsão (variação, custo e receita), calculados pelo código e nunca pelo LLM.

function item(parcial: Partial<ItemParaCalculo> = {}): ItemParaCalculo {
  return {
    produto_id: 1,
    produto: 'Bolo de cenoura',
    base_semana: 67,
    quantidade_sugerida: 77,
    custo_unitario: 5,
    preco_venda: 15,
    justificativa: 'Base 67; +10 un pela Páscoa.',
    ...parcial,
  };
}

describe('RN8: números por item', () => {
  test('C4 (RN8): exemplo do documento, base 67 e sugestão 77 dão +15% (+10 un)', () => {
    const { itens } = calcularNumerosReais([item()]);
    expect(itens[0]).toEqual({
      produto_id: 1,
      produto: 'Bolo de cenoura',
      base_semana: 67,
      quantidade_sugerida: 77,
      variacao_unidades: 10,
      variacao_percentual: 15,
      custo_estimado: 385,
      receita_potencial: 1155,
      justificativa: 'Base 67; +10 un pela Páscoa.',
    });
  });

  test('C4 (RN8): queda aparece com sinal negativo em unidades e em %', () => {
    const { itens } = calcularNumerosReais([item({ base_semana: 60, quantidade_sugerida: 55 })]);
    expect(itens[0]).toMatchObject({ variacao_unidades: -5, variacao_percentual: -8 }); // −8,33% → −8
  });

  test('C4 (RN8): sugestão igual à base dá 0% (0 un)', () => {
    const { itens } = calcularNumerosReais([item({ base_semana: 40, quantidade_sugerida: 40 })]);
    expect(itens[0]).toMatchObject({ variacao_unidades: 0, variacao_percentual: 0 });
    expect(Object.is(itens[0]!.variacao_percentual, -0)).toBe(false);
  });

  test('C4 (RN8): custo e receita em centavos exatos, sem ruído de ponto flutuante', () => {
    // 0,1 × 3 em ponto flutuante dá 0,30000000000000004; em centavos dá 0,30.
    const { itens } = calcularNumerosReais([item({ quantidade_sugerida: 3, custo_unitario: 0.1, preco_venda: 0.35 })]);
    expect(itens[0]).toMatchObject({ custo_estimado: 0.3, receita_potencial: 1.05 });
  });

  test('C4 (RN8): custo e preço zero dão custo e receita zero', () => {
    const { itens } = calcularNumerosReais([item({ custo_unitario: 0, preco_venda: 0 })]);
    expect(itens[0]).toMatchObject({ custo_estimado: 0, receita_potencial: 0 });
  });

  test('C4 (RN8): quantidade zero é tratada sem quebrar a conta (−100%)', () => {
    // A V2 impede salvar quantidade zero; o cálculo, ainda assim, não divide por zero nem gera NaN.
    const { itens } = calcularNumerosReais([item({ base_semana: 10, quantidade_sugerida: 0 })]);
    expect(itens[0]).toMatchObject({ variacao_unidades: -10, variacao_percentual: -100, custo_estimado: 0, receita_potencial: 0 });
  });

  test('C4 (RN8): uma única venda no histórico (base mínima 1) calcula a variação sobre a base 1', () => {
    const { itens } = calcularNumerosReais([item({ base_semana: 1, quantidade_sugerida: 2 })]);
    expect(itens[0]).toMatchObject({ variacao_unidades: 1, variacao_percentual: 100 });
  });
});

describe('RN8: arredondamento da variação percentual', () => {
  test.each([
    [1, 8, 13], // +12,5% → +13
    [-1, 8, -13], // −12,5% → −13 (longe do zero, simétrico)
    [1, 3, 33], // +33,33% → +33
    [2, 3, 67], // +66,67% → +67
    [-2, 3, -67],
    [1, 200, 1], // +0,5% → +1
    [-1, 200, -1], // −0,5% → −1
    [1, 201, 0], // +0,497% → 0
  ])('C4 (RN8): %i un sobre base %i dá %i%%', (unidades, base, esperado) => {
    expect(variacaoPercentual(unidades, base)).toBe(esperado);
  });

  test('C4 (RN8): base zero (total de lista vazia) dá 0% em vez de dividir por zero', () => {
    expect(variacaoPercentual(0, 0)).toBe(0);
  });
});

describe('RN8: totais', () => {
  test('C4 (RN8): totais somam as colunas e a % total usa os totais de base e sugerido', () => {
    const { itens, totais } = calcularNumerosReais([
      item({ produto_id: 1, base_semana: 60, quantidade_sugerida: 66, custo_unitario: 0.5, preco_venda: 1.25 }),
      item({ produto_id: 2, base_semana: 40, quantidade_sugerida: 49, custo_unitario: 4.1, preco_venda: 12.9 }),
    ]);
    expect(itens.map((i) => i.variacao_percentual)).toEqual([10, 23]); // 22,5% → 23
    expect(totais).toEqual({
      base: 100,
      sugerido: 115,
      variacao_unidades: 15,
      variacao_percentual: 15, // pelos totais, não pela média de 10 e 23
      custo_estimado: 233.9, // 66 × 0,50 + 49 × 4,10
      receita_potencial: 714.6, // 66 × 1,25 + 49 × 12,90
    });
  });

  test('C4 (RN8): o total de custo é a soma exata das linhas', () => {
    const { itens, totais } = calcularNumerosReais([
      item({ produto_id: 1, quantidade_sugerida: 7, custo_unitario: 0.1 }),
      item({ produto_id: 2, quantidade_sugerida: 7, custo_unitario: 0.2 }),
    ]);
    expect(itens.map((i) => i.custo_estimado)).toEqual([0.7, 1.4]);
    expect(totais.custo_estimado).toBe(2.1);
  });

  test('C4 (RN8): sem histórico (nenhum produto com venda) os totais são zero', () => {
    expect(calcularNumerosReais([])).toEqual({
      itens: [],
      totais: { base: 0, sugerido: 0, variacao_unidades: 0, variacao_percentual: 0, custo_estimado: 0, receita_potencial: 0 },
    });
  });

  test('C5 (RN8 e RN5): soma sugerida igual à soma das bases dá 0% no total, mesmo com itens que sobem e descem', () => {
    const { itens, totais } = calcularNumerosReais([
      item({ produto_id: 1, base_semana: 50, quantidade_sugerida: 55 }),
      item({ produto_id: 2, base_semana: 50, quantidade_sugerida: 45 }),
    ]);
    expect(itens.map((i) => i.variacao_percentual)).toEqual([10, -10]);
    expect(totais).toMatchObject({ base: 100, sugerido: 100, variacao_unidades: 0, variacao_percentual: 0 });
  });
});
