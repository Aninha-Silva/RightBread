import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { migrar } from '../backend/db/migrate';
import { semear } from '../backend/db/seed';
import { dataValida, hojeSaoPaulo, somarDias } from '../backend/datas';
import { contarLinhas, criarProduto, limparTabelas, lerUrlDeTeste, poolDeTeste } from './helpers/banco';

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe('banco de teste', () => {
  test('infra: recusa rodar se TEST_DATABASE_URL for igual a DATABASE_URL', () => {
    expect(() => lerUrlDeTeste({ TEST_DATABASE_URL: 'mesmo-valor', DATABASE_URL: 'mesmo-valor' })).toThrow(/igual/);
  });

  test('infra: recusa rodar sem TEST_DATABASE_URL', () => {
    expect(() => lerUrlDeTeste({ DATABASE_URL: 'qualquer' })).toThrow(/TEST_DATABASE_URL/);
  });

  test('infra: aceita URLs diferentes', () => {
    expect(lerUrlDeTeste({ TEST_DATABASE_URL: 'a', DATABASE_URL: 'b' })).toBe('a');
  });
});

describe('migração e seed', () => {
  test('infra: db:migrate é idempotente e registra em schema_migrations', async () => {
    expect(await migrar(pool)).toEqual([]);
    const { rows } = await pool.query<{ nome: string }>('select nome from schema_migrations order by nome');
    expect(rows.map((r) => r.nome)).toEqual(['001_catalogo-e-vendas.sql', '002_previsoes.sql']);
  });

  test('infra: db:seed insere 6 produtos e 45 dias de vendas quando produtos está vazia', async () => {
    expect(await semear(pool, '2026-12-05')).toBe(true);
    const { rows } = await pool.query<{ dias: string; de: string; ate: string }>(
      'select count(distinct data) as dias, min(data)::text as de, max(data)::text as ate from vendas',
    );
    expect(await contarLinhas(pool)).toEqual({ produtos: 6, vendas: 6 * 45 });
    expect(rows[0]).toEqual({ dias: '45', de: '2026-10-22', ate: '2026-12-05' });
  });

  test('infra: db:seed não insere nada se produtos já tem dados', async () => {
    await criarProduto(pool, { nome: 'Já existia' });
    expect(await semear(pool, '2026-12-05')).toBe(false);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });
});

describe('datas (RN12, America/Sao_Paulo)', () => {
  test('C8: "hoje" segue São Paulo, não UTC', () => {
    // 01:00 UTC do dia 6 ainda é 22:00 do dia 5 em São Paulo (UTC-3).
    expect(hojeSaoPaulo(new Date('2026-12-06T01:00:00Z'))).toBe('2026-12-05');
    expect(hojeSaoPaulo(new Date('2026-12-06T03:00:00Z'))).toBe('2026-12-06');
  });

  test('C8: dataValida rejeita datas inexistentes e formatos errados', () => {
    expect(dataValida('2026-12-05')).toBe(true);
    expect(dataValida('2024-02-29')).toBe(true);
    for (const ruim of ['2026-02-30', '2026-13-01', '05/12/2026', '2026-1-5', '', 'ontem']) {
      expect(dataValida(ruim)).toBe(false);
    }
  });

  test('infra: somarDias atravessa mês e ano', () => {
    expect(somarDias('2026-01-02', -3)).toBe('2025-12-30');
    expect(somarDias('2026-02-27', 2)).toBe('2026-03-01');
  });
});
