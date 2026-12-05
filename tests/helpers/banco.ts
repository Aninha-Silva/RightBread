import type pg from 'pg';
import { criarPool } from '../../backend/db/pool';

// Os testes leem só TEST_DATABASE_URL e se recusam a rodar se ela for igual à DATABASE_URL
// (regra da seção 3 de docs/regras-do-produto.md): um teste nunca pode limpar o banco de desenvolvimento.
export function lerUrlDeTeste(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL não definida: os testes não rodam sem ela.');
  if (env.DATABASE_URL && env.DATABASE_URL === url) {
    throw new Error('TEST_DATABASE_URL é igual a DATABASE_URL: os testes se recusam a rodar.');
  }
  return url;
}

export function poolDeTeste(): pg.Pool {
  return criarPool(lerUrlDeTeste());
}

export async function limparTabelas(pool: pg.Pool): Promise<void> {
  await pool.query('truncate vendas, produtos restart identity cascade');
}

export type NovoProduto = { nome?: string; custo_unitario?: number; preco_venda?: number };

export async function criarProduto(pool: pg.Pool, produto: NovoProduto = {}): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    'insert into produtos (nome, custo_unitario, preco_venda) values ($1, $2, $3) returning id',
    [produto.nome ?? 'Pão francês', produto.custo_unitario ?? 0.5, produto.preco_venda ?? 1],
  );
  return rows[0]!.id;
}

export async function criarVenda(pool: pg.Pool, venda: { produto_id: number; data: string; quantidade: number }) {
  await pool.query('insert into vendas (produto_id, data, quantidade) values ($1, $2, $3)', [
    venda.produto_id,
    venda.data,
    venda.quantidade,
  ]);
}

export async function listarVendas(pool: pg.Pool) {
  const { rows } = await pool.query<{ produto_id: number; data: string; quantidade: number }>(
    'select produto_id, data::text as data, quantidade from vendas order by produto_id, data',
  );
  return rows;
}

export async function contarLinhas(pool: pg.Pool): Promise<{ produtos: number; vendas: number }> {
  const { rows } = await pool.query<{ produtos: string; vendas: string }>(
    'select (select count(*) from produtos) as produtos, (select count(*) from vendas) as vendas',
  );
  return { produtos: Number(rows[0]!.produtos), vendas: Number(rows[0]!.vendas) };
}
