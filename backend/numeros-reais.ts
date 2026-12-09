// RN8 de docs/regras-do-produto.md: números reais da previsão, calculados pelo código, nunca pelo LLM.
// Dinheiro é calculado em centavos inteiros: custo e preço têm no máximo 2 casas e a quantidade é inteira,
// então o produto é exato e o total é a soma exata das linhas.

export type ItemParaCalculo = {
  produto_id: number;
  produto: string;
  base_semana: number;
  quantidade_sugerida: number;
  // Valores no momento da previsão (gravados em previsao_itens), em reais.
  custo_unitario: number;
  preco_venda: number;
  justificativa: string | null;
};

export type ItemComNumeros = {
  produto_id: number;
  produto: string;
  base_semana: number;
  quantidade_sugerida: number;
  variacao_unidades: number;
  variacao_percentual: number;
  custo_estimado: number;
  receita_potencial: number;
  justificativa: string | null;
};

export type TotaisPrevisao = {
  base: number;
  sugerido: number;
  variacao_unidades: number;
  variacao_percentual: number;
  custo_estimado: number;
  receita_potencial: number;
};

const paraCentavos = (reais: number) => Math.round(reais * 100);
const paraReais = (centavos: number) => centavos / 100;

// variacao_percentual = arredondar(variacao_unidades ÷ base × 100), com o meio arredondado para longe do zero
// (+12,5 → +13 e −12,5 → −13). A conta é feita em inteiros, sem ruído de ponto flutuante.
// Base 0 só acontece no total de uma lista vazia; aí a variação é 0.
export function variacaoPercentual(variacaoUnidades: number, base: number): number {
  if (base <= 0) return 0;
  const modulo = Math.floor((200 * Math.abs(variacaoUnidades) + base) / (2 * base));
  return variacaoUnidades < 0 ? -modulo : modulo;
}

export function calcularNumerosReais(itens: ItemParaCalculo[]): { itens: ItemComNumeros[]; totais: TotaisPrevisao } {
  let base = 0;
  let sugerido = 0;
  let custoCentavos = 0;
  let receitaCentavos = 0;

  const calculados = itens.map((item) => {
    const variacao = item.quantidade_sugerida - item.base_semana;
    const custo = item.quantidade_sugerida * paraCentavos(item.custo_unitario);
    const receita = item.quantidade_sugerida * paraCentavos(item.preco_venda);
    base += item.base_semana;
    sugerido += item.quantidade_sugerida;
    custoCentavos += custo;
    receitaCentavos += receita;
    return {
      produto_id: item.produto_id,
      produto: item.produto,
      base_semana: item.base_semana,
      quantidade_sugerida: item.quantidade_sugerida,
      variacao_unidades: variacao,
      variacao_percentual: variacaoPercentual(variacao, item.base_semana),
      custo_estimado: paraReais(custo),
      receita_potencial: paraReais(receita),
      justificativa: item.justificativa,
    };
  });

  // A variação percentual total usa os totais de base e de sugerido, não a média das linhas.
  return {
    itens: calculados,
    totais: {
      base,
      sugerido,
      variacao_unidades: sugerido - base,
      variacao_percentual: variacaoPercentual(sugerido - base, base),
      custo_estimado: paraReais(custoCentavos),
      receita_potencial: paraReais(receitaCentavos),
    },
  };
}
