// Log do agente (seção 6.8 de docs/regras-do-produto.md): uma linha JSON por tool call e uma linha-resumo por execução.

export type LinhaToolCall = {
  run_id: string;
  tool: string;
  args: unknown;
  // Resultado serializado, truncado em 500 caracteres.
  result: string;
  duration_ms: number;
  status: 'ok' | 'erro';
};

export type LinhaResumo = {
  run_id: string;
  iteracoes: number;
  tokens_in: number;
  tokens_out: number;
  custo_estimado_usd: number;
  latencia_total_ms: number;
  // Último provedor usado.
  provedor: string;
  usou_reserva: boolean;
  status: 'ok' | 'sem_previsao' | 'limite_iteracoes' | 'erro_infra' | 'provedor_indisponivel';
};

export interface RegistroAgente {
  toolCall(linha: LinhaToolCall): void;
  resumo(linha: LinhaResumo): void;
}
