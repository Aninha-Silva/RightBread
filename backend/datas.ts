// RN12: todas as datas usam America/Sao_Paulo.
const FUSO = 'America/Sao_Paulo';

// Data de "hoje" em São Paulo, no formato AAAA-MM-DD.
export function hojeSaoPaulo(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

// Confere formato AAAA-MM-DD e existência real no calendário (rejeita 2026-02-30).
export function dataValida(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

// Soma dias a uma data AAAA-MM-DD (negativo volta no tempo), sem depender do fuso da máquina.
export function somarDias(data: string, dias: number): string {
  const [ano, mes, dia] = data.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(ano, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

// Dia da semana ISO de uma data AAAA-MM-DD: 1 = segunda ... 7 = domingo.
export function diaDaSemanaIso(data: string): number {
  const [ano, mes, dia] = data.split('-').map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay(); // 0 = domingo
  return dow === 0 ? 7 : dow;
}

// Semana ISO 8601 de uma data AAAA-MM-DD, no formato AAAA-Www (o ano é o da semana, não o da data).
export function semanaIso(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number) as [number, number, number];
  const quinta = new Date(Date.UTC(ano, mes - 1, dia + (4 - diaDaSemanaIso(data))));
  const inicioDoAno = Date.UTC(quinta.getUTCFullYear(), 0, 1);
  const semana = Math.ceil(((quinta.getTime() - inicioDoAno) / 86_400_000 + 1) / 7);
  return `${quinta.getUTCFullYear()}-W${String(semana).padStart(2, '0')}`;
}

// RN10: a semana-alvo é a semana ISO seguinte à semana de `hoje`.
export function semanaAlvo(hoje: string): string {
  return semanaIso(somarDias(hoje, 7));
}
