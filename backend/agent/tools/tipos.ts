import type pg from 'pg';
import { z } from 'zod';
import type { Evento } from '../../validacao';
import type { Historico } from '../historico';
import type { DefinicaoTool } from '../llm/tipos';

// Estado de uma execução do agente, compartilhado pelas tools.
export type ContextoTool = {
  pool: pg.Pool;
  hoje: string;
  // RN10 e o evento são injetados pelo código; o modelo nunca os envia.
  semanaAlvo: string;
  evento: Evento;
  // Consulta de histórico mais recente da execução (V1 e as validações V3 a V6 usam essa janela).
  ultimaConsulta: Historico | null;
};

// Uma tool por arquivo, com nome, description, schema Zod de entrada e schema de saída (seção 6.1).
export type Tool<E extends z.ZodType = z.ZodType, S extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  entrada: E;
  saida: S;
  // Recebe os argumentos como o modelo os enviou (texto JSON). Erro de validação vira `{ erro }` no retorno;
  // falha de infraestrutura (banco) é lançada e tratada pelo loop, nunca devolvida ao modelo.
  executar(argumentos: string, contexto: ContextoTool): Promise<z.infer<S>>;
};

export function definicaoParaLlm(tool: Tool): DefinicaoTool {
  const parameters = z.toJSONSchema(tool.entrada, { io: 'input' }) as Record<string, unknown>;
  delete parameters.$schema; // o campo não faz parte do que os provedores esperam em `parameters`
  return { type: 'function', function: { name: tool.name, description: tool.description, parameters } };
}

export type ArgumentosLidos<T> = { ok: true; dados: T } | { ok: false; erro: string };

// Lê o texto JSON dos argumentos e valida com o schema de entrada, com mensagem em português para o modelo corrigir.
export function lerArgumentos<E extends z.ZodType>(entrada: E, texto: string): ArgumentosLidos<z.infer<E>> {
  let bruto: unknown;
  try {
    bruto = texto.trim() === '' ? {} : JSON.parse(texto);
  } catch {
    return { ok: false, erro: 'Os argumentos não são um JSON válido. Envie um objeto JSON.' };
  }
  const resultado = entrada.safeParse(bruto);
  if (resultado.success) return { ok: true, dados: resultado.data };
  const problemas = resultado.error.issues
    .slice(0, 5)
    .map((p) => `${p.path.join('.') || 'argumentos'}: ${p.message}`)
    .join('; ');
  return { ok: false, erro: `Argumentos inválidos. ${problemas}` };
}
