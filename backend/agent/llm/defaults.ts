// Padrões por host (seção 6.5 de docs/regras-do-produto.md): modelo e variável da chave de cada provedor conhecido.
// Provedor e modelo mudam só por variável de ambiente; host desconhecido exige base URL, modelo e chave.

type PadraoProvedor = { host: string; nome: string; modelo: string; variavelChave: string };

export const PADROES_POR_HOST: PadraoProvedor[] = [
  { host: 'generativelanguage.googleapis.com', nome: 'gemini', modelo: 'gemini-3.1-flash-lite', variavelChave: 'GEMINI_API_KEY' },
  { host: 'groq.com', nome: 'groq', modelo: 'openai/gpt-oss-120b', variavelChave: 'GROQ_API_KEY' },
];

export type ConfigProvedor = { baseUrl: string; nome: string; modelo: string; chave: string };

export type VariaveisDoProvedor = {
  baseUrl: string; // ex.: LLM_BASE_URL
  modelo: string; // ex.: LLM_MODEL
  chave: string; // ex.: LLM_API_KEY
};

type Ambiente = Record<string, string | undefined>;

// Variável vazia (como no .env.example) vale como ausente.
function ler(env: Ambiente, nome: string): string | undefined {
  const valor = env[nome]?.trim();
  return valor ? valor : undefined;
}

function acharPadrao(hostname: string): PadraoProvedor | undefined {
  return PADROES_POR_HOST.find((p) => hostname === p.host || hostname.endsWith(`.${p.host}`));
}

// Resolve a configuração de um provedor (principal ou reserva) a partir do ambiente.
// Lança Error com mensagem em português dizendo qual variável falta; nunca inclui valores.
export function resolverProvedor(env: Ambiente, variaveis: VariaveisDoProvedor): ConfigProvedor {
  const bruta = ler(env, variaveis.baseUrl);
  if (!bruta) throw new Error(`${variaveis.baseUrl} não definida.`);

  let url: URL;
  try {
    url = new URL(bruta);
  } catch {
    throw new Error(`${variaveis.baseUrl} não é uma URL válida.`);
  }
  // A chave vai no cabeçalho Authorization: só https, exceto máquina local (modelo local em desenvolvimento).
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error(`${variaveis.baseUrl} deve usar https (http só vale para localhost).`);
  }
  const baseUrl = bruta.replace(/\/+$/, '');
  const padrao = acharPadrao(url.hostname);
  const modelo = ler(env, variaveis.modelo) ?? padrao?.modelo;
  const chave = ler(env, variaveis.chave) ?? (padrao ? ler(env, padrao.variavelChave) : undefined);

  if (!padrao && (!modelo || !chave)) {
    throw new Error(
      `Host desconhecido em ${variaveis.baseUrl}: defina também ${variaveis.modelo} e ${variaveis.chave}.`,
    );
  }
  if (!modelo) throw new Error(`${variaveis.modelo} não definida.`);
  if (!chave) throw new Error(`${padrao ? padrao.variavelChave : variaveis.chave} não definida.`);

  return { baseUrl, nome: padrao?.nome ?? url.hostname, modelo, chave };
}

export const VARIAVEIS_PRINCIPAL: VariaveisDoProvedor = {
  baseUrl: 'LLM_BASE_URL',
  modelo: 'LLM_MODEL',
  chave: 'LLM_API_KEY',
};

export const VARIAVEIS_RESERVA: VariaveisDoProvedor = {
  baseUrl: 'LLM_FALLBACK_BASE_URL',
  modelo: 'LLM_FALLBACK_MODEL',
  chave: 'LLM_FALLBACK_API_KEY',
};
