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
  await pool.query('truncate previsao_itens, previsoes, vendas, produtos restart identity cascade');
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

export async function contarPrevisoes(pool: pg.Pool): Promise<{ previsoes: number; itens: number }> {
  const { rows } = await pool.query<{ previsoes: string; itens: string }>(
    'select (select count(*) from previsoes) as previsoes, (select count(*) from previsao_itens) as itens',
  );
  return { previsoes: Number(rows[0]!.previsoes), itens: Number(rows[0]!.itens) };
}

// Envolve um pool real e faz falhar toda query cujo SQL satisfaz `deveFalhar` (simula banco fora do ar).
// A condição é reavaliada a cada query, então o teste pode ligar e desligar a falha.
export function poolComFalha(real: pg.Pool, deveFalhar: (sql: string) => boolean): pg.Pool {
  const textoDe = (argumento: unknown): string =>
    typeof argumento === 'string' ? argumento : ((argumento as { text?: string } | undefined)?.text ?? '');

  function comFalha<T extends object>(alvo: T): T {
    return new Proxy(alvo, {
      get(objeto, propriedade) {
        const valor = Reflect.get(objeto, propriedade) as unknown;
        if (typeof valor !== 'function') return valor;
        if (propriedade === 'query') {
          return (...argumentos: unknown[]) => {
            if (deveFalhar(textoDe(argumentos[0]))) return Promise.reject(new Error('falha simulada do banco'));
            return (valor as (...a: unknown[]) => unknown).apply(objeto, argumentos);
          };
        }
        if (propriedade === 'connect') {
          return async () => comFalha((await (valor as () => Promise<object>).apply(objeto)) as object);
        }
        return valor.bind(objeto) as unknown;
      },
    });
  }
  return comFalha(real);
}
