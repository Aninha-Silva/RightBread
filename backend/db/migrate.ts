import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { criarPool, lerDatabaseUrl } from './pool';

const PASTA_MIGRACOES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
const CHAVE_LOCK = 727001;

// Aplica, em ordem, as migrações SQL ainda não registradas em schema_migrations.
// Idempotente: rodar de novo não faz nada. Devolve os nomes aplicados nesta execução.
export async function migrar(pool: pg.Pool): Promise<string[]> {
  const client = await pool.connect();
  const aplicadas: string[] = [];
  try {
    // O lock evita que dois processos (ex.: testes e servidor) migrem ao mesmo tempo.
    await client.query('select pg_advisory_lock($1)', [CHAVE_LOCK]);
    await client.query(
      `create table if not exists schema_migrations (
         nome text primary key,
         aplicada_em timestamptz not null default now()
       )`,
    );
    const { rows } = await client.query<{ nome: string }>('select nome from schema_migrations');
    const jaAplicadas = new Set(rows.map((r) => r.nome));
    const arquivos = (await readdir(PASTA_MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();

    for (const arquivo of arquivos) {
      if (jaAplicadas.has(arquivo)) continue;
      const sql = await readFile(path.join(PASTA_MIGRACOES, arquivo), 'utf-8');
      try {
        await client.query('begin');
        await client.query(sql);
        await client.query('insert into schema_migrations (nome) values ($1)', [arquivo]);
        await client.query('commit');
      } catch (erro) {
        await client.query('rollback');
        throw erro;
      }
      aplicadas.push(arquivo);
    }
  } finally {
    await client.query('select pg_advisory_unlock($1)', [CHAVE_LOCK]).catch(() => undefined);
    client.release();
  }
  return aplicadas;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const pool = criarPool(lerDatabaseUrl());
  try {
    const aplicadas = await migrar(pool);
    console.log(aplicadas.length ? `db:migrate: aplicadas ${aplicadas.join(', ')}` : 'db:migrate: nada a aplicar');
  } catch (erro) {
    console.error('db:migrate falhou:', erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
