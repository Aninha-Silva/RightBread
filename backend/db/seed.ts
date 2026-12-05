import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { hojeSaoPaulo, somarDias } from '../datas';
import { criarPool, lerDatabaseUrl } from './pool';

const DIAS_DE_VENDAS = 45;

// Produtos fictícios. media = média de unidades por dia; fimDeSemana = multiplicador de sáb/dom.
const PRODUTOS = [
  { nome: 'Pão francês', custo: 0.45, preco: 0.9, media: 120, fimDeSemana: 1.3 },
  { nome: 'Pão de queijo', custo: 1.2, preco: 3.5, media: 45, fimDeSemana: 1.4 },
  { nome: 'Bolo de cenoura', custo: 5.5, preco: 12, media: 10, fimDeSemana: 1.2 },
  { nome: 'Broa de milho', custo: 1.1, preco: 2.8, media: 25, fimDeSemana: 0.9 },
  { nome: 'Sonho de creme', custo: 2.3, preco: 6.5, media: 18, fimDeSemana: 1.5 },
  { nome: 'Pão de forma', custo: 4.8, preco: 9.9, media: 8, fimDeSemana: 1.1 },
];

// Gerador pseudoaleatório determinístico: o seed produz sempre os mesmos números.
function gerador(semente: number): () => number {
  let estado = semente;
  return () => {
    estado = (estado * 1664525 + 1013904223) % 4294967296;
    return estado / 4294967296;
  };
}

function ehFimDeSemana(data: string): boolean {
  const dia = new Date(`${data}T12:00:00Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

// Só insere se produtos estiver vazia. Devolve true se inseriu.
export async function semear(pool: pg.Pool, hoje: string = hojeSaoPaulo()): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('lock table produtos in exclusive mode');
    const { rows } = await client.query<{ total: string }>('select count(*) as total from produtos');
    if (Number(rows[0]?.total) > 0) {
      await client.query('rollback');
      return false;
    }

    const aleatorio = gerador(42);
    const produtoIds: number[] = [];
    const datas: string[] = [];
    const quantidades: number[] = [];

    for (const p of PRODUTOS) {
      const { rows: criado } = await client.query<{ id: number }>(
        'insert into produtos (nome, custo_unitario, preco_venda) values ($1, $2, $3) returning id',
        [p.nome, p.custo, p.preco],
      );
      const id = criado[0]!.id;
      for (let i = DIAS_DE_VENDAS - 1; i >= 0; i--) {
        const data = somarDias(hoje, -i);
        const fator = ehFimDeSemana(data) ? p.fimDeSemana : 1;
        const ruido = 0.8 + aleatorio() * 0.4;
        produtoIds.push(id);
        datas.push(data);
        quantidades.push(Math.max(1, Math.round(p.media * fator * ruido)));
      }
    }

    await client.query(
      `insert into vendas (produto_id, data, quantidade)
       select * from unnest($1::int[], $2::date[], $3::int[])`,
      [produtoIds, datas, quantidades],
    );
    await client.query('commit');
    return true;
  } catch (erro) {
    await client.query('rollback');
    throw erro;
  } finally {
    client.release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const pool = criarPool(lerDatabaseUrl());
  try {
    const inseriu = await semear(pool);
    console.log(
      inseriu
        ? `db:seed: ${PRODUTOS.length} produtos e ${DIAS_DE_VENDAS} dias de vendas inseridos`
        : 'db:seed: produtos não está vazia, nada inserido',
    );
  } catch (erro) {
    console.error('db:seed falhou:', erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
