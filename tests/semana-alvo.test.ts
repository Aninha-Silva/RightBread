import { describe, expect, test } from 'vitest';
import { diaDaSemanaIso, semanaAlvo, semanaIso } from '../backend/datas';

// RN10: a semana-alvo é a semana ISO seguinte à semana atual, no formato AAAA-Www.
describe('semana ISO e semana-alvo (RN10)', () => {
  test('C4 (RN10): dia da semana ISO vai de 1 (segunda) a 7 (domingo)', () => {
    expect(diaDaSemanaIso('2026-11-30')).toBe(1);
    expect(diaDaSemanaIso('2026-12-05')).toBe(6);
    expect(diaDaSemanaIso('2026-12-06')).toBe(7);
  });

  test.each([
    ['2026-12-05', '2026-W49'],
    ['2026-12-07', '2026-W50'],
    ['2026-01-01', '2026-W01'],
    ['2025-12-29', '2026-W01'], // a semana ISO 1 de 2026 começa em 2025
    ['2026-12-28', '2026-W53'],
    ['2027-01-01', '2026-W53'], // 1º de janeiro ainda na semana 53 do ano anterior
    ['2027-01-04', '2027-W01'],
  ])('C4 (RN10): %s está na semana %s', (data, semana) => {
    expect(semanaIso(data)).toBe(semana);
  });

  test.each([
    ['2026-12-05', '2026-W50'], // sábado: a semana seguinte começa na segunda, 7/12
    ['2026-12-07', '2026-W51'], // segunda: a próxima semana é a 51
    ['2026-12-13', '2026-W51'], // domingo ainda pertence à semana 50
    ['2026-12-28', '2027-W01'], // vira o ano
    ['2027-01-01', '2027-W01'],
  ])('C4 (RN10): hoje %s tem semana-alvo %s', (hoje, alvo) => {
    expect(semanaAlvo(hoje)).toBe(alvo);
  });
});
