import pg from 'pg';

// Neon exige SSL. O sslmode da URL é removido e o SSL é configurado explicitamente,
// porque o pg dá prioridade ao que vem na string de conexão.
export function criarPool(url: string): pg.Pool {
  const conexao = new URL(url);
  const usaSsl = conexao.searchParams.get('sslmode') === 'require';
  conexao.searchParams.delete('sslmode');
  conexao.searchParams.delete('channel_binding');
  return new pg.Pool({
    connectionString: conexao.toString(),
    ssl: usaSsl ? { rejectUnauthorized: true } : undefined,
    max: 10,
  });
}

export function lerDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida.');
  return url;
}
