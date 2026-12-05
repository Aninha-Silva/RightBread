import type pg from 'pg';
import { diaDaSemanaIso, somarDias } from '../datas';

// Cálculo do histórico e da base da semana (RN3 e RN4 de docs/regras-do-produto.md).
// É código, não LLM: o modelo recebe esses números prontos.

export const DIAS_DA_SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const;
export type DiaDaSemana = (typeof DIAS_DA_SEMANA)[number];

export type ProdutoHistorico = {
  produto_id: number;
  produto: string;
  custo_unitario: number;
  preco_venda: number;
  total_vendido: number;
  base_semana: number;
  // Média usada no cálculo da base: dia da semana sem registro usa a média geral diária do produto.
  media_por_dia_semana: Record<DiaDaSemana, number>;
};

export type Historico = {
  dias_com_registro: number;
  vendas_por_produto: ProdutoHistorico[];
};

export const DIAS_PADRAO = 30;
export const MINIMO_DIAS_COM_REGISTRO = 7;

function inicioDaJanela(hoje: string, dias: number): string {
  return somarDias(hoje, -(dias - 1)); // a janela conta hoje
}

// RN3: dias com registro (data com ao menos uma venda gravada, mesmo que com quantidade 0) na janela.
export async function contarDiasComRegistro(pool: pg.Pool, hoje: string, dias = DIAS_PADRAO): Promise<number> {
  const { rows } = await pool.query<{ total: string }>(
    'select count(distinct data) as total from vendas where data between $1::date and $2::date',
    [inicioDaJanela(hoje, dias), hoje],
  );
  return Number(rows[0]!.total);
}

type LinhaVenda = {
  produto_id: number;
  nome: string;
  custo_unitario: string;
  preco_venda: string;
  data: string;
  quantidade: number;
};

const arredondar2 = (n: number) => Math.round(n * 100) / 100;

// RN4: base da semana por produto na janela de `dias` dias terminando em `hoje`.
export async function consultarHistorico(pool: pg.Pool, hoje: string, dias = DIAS_PADRAO): Promise<Historico> {
  const inicio = inicioDaJanela(hoje, dias);
  const { rows } = await pool.query<LinhaVenda>(
    `select p.id as produto_id, p.nome, p.custo_unitario, p.preco_venda, v.data::text as data, v.quantidade
       from vendas v join produtos p on p.id = v.produto_id
      where v.data between $1::date and $2::date
      order by p.id, v.data`,
    [inicio, hoje],
  );

  const datas = new Set(rows.map((r) => r.data));
  const porProduto = new Map<number, LinhaVenda[]>();
  for (const linha of rows) {
    const lista = porProduto.get(linha.produto_id) ?? [];
    lista.push(linha);
    porProduto.set(linha.produto_id, lista);
  }

  const vendas_por_produto: ProdutoHistorico[] = [];
  for (const linhas of porProduto.values()) {
    const total = linhas.reduce((soma, l) => soma + l.quantidade, 0);
    if (total === 0) continue; // produto sem nenhuma venda no período não entra na previsão
    const mediaGeral = total / linhas.length;

    const media = {} as Record<DiaDaSemana, number>;
    let somaDasMedias = 0;
    DIAS_DA_SEMANA.forEach((nome, i) => {
      const doDia = linhas.filter((l) => diaDaSemanaIso(l.data) === i + 1);
      const valor = doDia.length > 0 ? doDia.reduce((s, l) => s + l.quantidade, 0) / doDia.length : mediaGeral;
      somaDasMedias += valor;
      media[nome] = arredondar2(valor);
    });

    const primeira = linhas[0]!;
    vendas_por_produto.push({
      produto_id: primeira.produto_id,
      produto: primeira.nome,
      custo_unitario: Number(primeira.custo_unitario),
      preco_venda: Number(primeira.preco_venda),
      total_vendido: total,
      // Antes de arredondar, limpa o ruído do ponto flutuante: 61,49999999999999 deve valer 61,5 e dar 62.
      base_semana: Math.max(1, Math.round(Number(somaDasMedias.toFixed(6)))),
      media_por_dia_semana: media,
    });
  }

  return { dias_com_registro: datas.size, vendas_por_produto };
}
