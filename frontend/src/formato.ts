const moedaBr = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

// R$ 1.234,56
export function moeda(valor: number): string {
  return moedaBr.format(valor);
}

// Lê "12,50", "12.50", "1.234,56" ou "R$ 12,50". Devolve NaN se não for um valor com até 2 casas.
export function lerDinheiro(texto: string): number {
  let t = texto.replace(/R\$/g, '').trim();
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

// Data de hoje em São Paulo (RN12), no formato AAAA-MM-DD, independente do fuso do navegador.
export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
