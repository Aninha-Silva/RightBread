// Contrato do cliente de LLM (seção 6.5 de docs/regras-do-produto.md).
// Formato das mensagens: Chat Completions da OpenAI, com tool calling.

export type ToolCallLlm = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
  // Campos extras (ex.: extra_content do Gemini 3) são reenviados exatamente como chegaram.
  [extra: string]: unknown;
};

export type MensagemAssistente = {
  role: 'assistant';
  content: string | null;
  tool_calls?: ToolCallLlm[];
  [extra: string]: unknown;
};

export type MensagemChat =
  | { role: 'system' | 'user'; content: string }
  | MensagemAssistente
  | { role: 'tool'; tool_call_id: string; content: string };

export type DefinicaoTool = {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type RespostaLlm = {
  mensagem: MensagemAssistente;
  tokens_in: number;
  tokens_out: number;
  // Nome do provedor que respondeu (ex.: gemini, groq, fake).
  provedor: string;
  // Verdadeiro quando quem respondeu foi o provedor reserva.
  usou_reserva: boolean;
};

export interface LlmClient {
  completar(mensagens: MensagemChat[], tools: DefinicaoTool[]): Promise<RespostaLlm>;
}

// Falha de um provedor. `retentavel` é verdadeiro para 429, 5xx e tempo esgotado (seção 6.2).
export class ErroProvedor extends Error {
  constructor(
    mensagem: string,
    readonly retentavel: boolean,
    readonly status?: number,
    // Nome do provedor que falhou, para o resumo do log dizer quem foi tentado mesmo quando tudo falha.
    public provedor?: string,
  ) {
    super(mensagem);
    this.name = 'ErroProvedor';
  }
}
