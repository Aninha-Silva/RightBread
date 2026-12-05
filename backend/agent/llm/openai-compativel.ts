import {
  ErroProvedor,
  type DefinicaoTool,
  type LlmClient,
  type MensagemAssistente,
  type MensagemChat,
  type RespostaLlm,
} from './tipos';
import type { ConfigProvedor } from './defaults';

export const TEMPO_LIMITE_MS = 30_000;

type OpcoesCliente = {
  tempoLimiteMs?: number;
  // Injetável nos testes; o padrão é o fetch global.
  fetch?: typeof fetch;
};

type CorpoResposta = {
  choices?: { message?: MensagemAssistente }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

// Cliente da API Chat Completions com tool calling (Gemini e Groq expõem esse formato).
// Uma chamada = uma tentativa: o retry e a troca de provedor ficam no RouterLlmClient.
export class OpenAiCompativelClient implements LlmClient {
  private readonly fetchImpl: typeof fetch;
  private readonly tempoLimiteMs: number;

  constructor(
    private readonly config: ConfigProvedor,
    opcoes: OpcoesCliente = {},
  ) {
    this.fetchImpl = opcoes.fetch ?? fetch;
    this.tempoLimiteMs = opcoes.tempoLimiteMs ?? TEMPO_LIMITE_MS;
  }

  async completar(mensagens: MensagemChat[], tools: DefinicaoTool[]): Promise<RespostaLlm> {
    const { nome, baseUrl, modelo, chave } = this.config;
    let corpo: CorpoResposta;
    try {
      const resposta = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${chave}` },
        // As mensagens vão como estão, inclusive as tool_calls do assistente com os campos extras
        // (o Gemini 3 exige as assinaturas de raciocínio de volta).
        body: JSON.stringify({ model: modelo, messages: mensagens, tools, tool_choice: 'auto', temperature: 0 }),
        signal: AbortSignal.timeout(this.tempoLimiteMs),
      });
      if (!resposta.ok) {
        // 429 e 5xx valem nova tentativa; os demais erros (chave inválida, modelo inexistente) não.
        const retentavel = resposta.status === 429 || resposta.status >= 500;
        throw new ErroProvedor(`${nome} respondeu HTTP ${resposta.status}.`, retentavel, resposta.status, nome);
      }
      corpo = (await resposta.json()) as CorpoResposta;
    } catch (erro) {
      if (erro instanceof ErroProvedor) throw erro;
      // Tempo esgotado e falha de rede: não houve resposta, então vale tentar de novo.
      const esgotou = erro instanceof Error && (erro.name === 'TimeoutError' || erro.name === 'AbortError');
      throw new ErroProvedor(
        esgotou ? `${nome}: tempo esgotado (${this.tempoLimiteMs / 1000} s).` : `${nome}: falha de rede ou resposta ilegível.`,
        true,
        undefined,
        nome,
      );
    }

    const mensagem = corpo.choices?.[0]?.message;
    if (!mensagem) throw new ErroProvedor(`${nome} respondeu sem mensagem.`, true, undefined, nome);

    const resultado: MensagemAssistente = { ...mensagem, role: 'assistant', content: mensagem.content ?? null };
    if (resultado.tool_calls?.length === 0) delete resultado.tool_calls;

    return {
      mensagem: resultado,
      tokens_in: corpo.usage?.prompt_tokens ?? 0,
      tokens_out: corpo.usage?.completion_tokens ?? 0,
      provedor: nome,
      usou_reserva: false,
    };
  }
}
