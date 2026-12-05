import { resolverProvedor, VARIAVEIS_PRINCIPAL, VARIAVEIS_RESERVA } from './defaults';
import { OpenAiCompativelClient } from './openai-compativel';
import { RouterLlmClient, type OpcoesRouter } from './router';
import type { LlmClient } from './tipos';

type Ambiente = Record<string, string | undefined>;

// Monta a fábrica de clientes a partir das variáveis de ambiente (seções 6.5 e 7.6).
// A fábrica é chamada uma vez por execução: cada execução tem o seu RouterLlmClient.
// A configuração só é lida na primeira chamada, para o servidor subir (catálogo e vendas) sem chave de LLM.
export function criarFabricaLlm(env: Ambiente = process.env, opcoes: OpcoesRouter = {}): () => LlmClient {
  return () => {
    if (env.LLM_PROVIDER === 'fake') {
      throw new Error('LLM_PROVIDER=fake só vale em testes, onde o cliente fake é injetado.');
    }
    if (env.LLM_PROVIDER && env.LLM_PROVIDER !== 'openai-compatible') {
      throw new Error('LLM_PROVIDER deve ser openai-compatible (padrão) ou fake.');
    }
    const principal = new OpenAiCompativelClient(resolverProvedor(env, VARIAVEIS_PRINCIPAL));
    const reserva = env.LLM_FALLBACK_BASE_URL?.trim()
      ? new OpenAiCompativelClient(resolverProvedor(env, VARIAVEIS_RESERVA))
      : undefined;
    return new RouterLlmClient(principal, reserva, opcoes);
  };
}
