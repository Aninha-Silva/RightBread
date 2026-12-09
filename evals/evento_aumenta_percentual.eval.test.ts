import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { limparTabelas, poolDeTeste } from '../tests/helpers/banco';
import {
  criarHistoricoEstavel,
  esperarJustificativasNoFormato,
  esperarSoAsDuasTools,
  exigirConfiguracao,
  gerarPrevisaoLive,
  pularLive,
  TEMPO_LIMITE_LIVE_MS,
} from './helpers/live';

// Eval 2 (live): evento_aumenta_percentual. Cobre C5 e salvar_previsao.
// Entrada: o mesmo histórico estável, evento "Páscoa" com aumenta 15%.
// Passa se a variação total fica entre +10% e +20% e nenhuma quantidade passa do teto (3 × base).

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe.skipIf(pularLive)('eval 2 evento_aumenta_percentual (live)', () => {
  test(
    'eval 2 evento_aumenta_percentual (C5): com "Páscoa" aumenta 15%, a variação total fica entre +10% e +20% e nada passa do teto',
    async () => {
      exigirConfiguracao();
      const produtos = await criarHistoricoEstavel(pool);

      const { status, corpo, itens, registro } = await gerarPrevisaoLive(pool, {
        descricao: 'Páscoa',
        efeito: 'aumenta',
        percentual: 15,
      });

      expect(status, JSON.stringify(corpo)).toBe(200);
      esperarSoAsDuasTools(registro);
      esperarJustificativasNoFormato(itens);
      expect(registro.toolCalls.some((l) => l.tool === 'salvar_previsao' && l.status === 'ok')).toBe(true);
      expect(itens).toHaveLength(produtos.length);

      for (const item of itens) {
        expect(item.quantidade_sugerida, `produto ${item.produto_id}`).toBeLessThanOrEqual(3 * item.base_semana);
      }
      const somaBase = itens.reduce((s, i) => s + i.base_semana, 0);
      const somaSugerida = itens.reduce((s, i) => s + i.quantidade_sugerida, 0);
      const variacao = ((somaSugerida - somaBase) / somaBase) * 100;
      expect(variacao, `soma sugerida ${somaSugerida}, soma das bases ${somaBase}`).toBeGreaterThanOrEqual(10);
      expect(variacao, `soma sugerida ${somaSugerida}, soma das bases ${somaBase}`).toBeLessThanOrEqual(20);
    },
    TEMPO_LIMITE_LIVE_MS,
  );
});
