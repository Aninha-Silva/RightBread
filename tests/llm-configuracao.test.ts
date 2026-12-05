import { describe, expect, test } from 'vitest';
import { resolverProvedor, VARIAVEIS_PRINCIPAL, VARIAVEIS_RESERVA } from '../backend/agent/llm/defaults';
import { criarFabricaLlm } from '../backend/agent/llm/configuracao';

// Infraestrutura (seção 6.5): provedor e modelo mudam só por variáveis de ambiente.
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai';
const GROQ = 'https://api.groq.com/openai/v1';

describe('infra: padrões por host', () => {
  test('infra: Gemini usa o modelo e a chave padrão', () => {
    expect(resolverProvedor({ LLM_BASE_URL: GEMINI, GEMINI_API_KEY: 'g' }, VARIAVEIS_PRINCIPAL)).toEqual({
      baseUrl: GEMINI,
      nome: 'gemini',
      modelo: 'gemini-3.1-flash-lite',
      chave: 'g',
    });
  });

  test('infra: Groq (api.groq.com) usa o modelo e a chave padrão do reserva', () => {
    expect(resolverProvedor({ LLM_FALLBACK_BASE_URL: `${GROQ}/`, GROQ_API_KEY: 'q' }, VARIAVEIS_RESERVA)).toEqual({
      baseUrl: GROQ,
      nome: 'groq',
      modelo: 'openai/gpt-oss-120b',
      chave: 'q',
    });
  });

  test('infra: as sobrescritas de modelo e chave valem sobre o padrão', () => {
    const config = resolverProvedor(
      { LLM_BASE_URL: GEMINI, GEMINI_API_KEY: 'g', LLM_MODEL: 'outro-modelo', LLM_API_KEY: 'outra' },
      VARIAVEIS_PRINCIPAL,
    );
    expect(config).toMatchObject({ modelo: 'outro-modelo', chave: 'outra' });
  });

  test('infra: variável vazia vale como ausente', () => {
    const config = resolverProvedor({ LLM_BASE_URL: GEMINI, GEMINI_API_KEY: 'g', LLM_MODEL: '  ' }, VARIAVEIS_PRINCIPAL);
    expect(config.modelo).toBe('gemini-3.1-flash-lite');
  });

  test('infra: host desconhecido exige as três variáveis', () => {
    const env = { LLM_BASE_URL: 'https://llm.exemplo.com/v1' };
    expect(() => resolverProvedor(env, VARIAVEIS_PRINCIPAL)).toThrow(/LLM_MODEL e LLM_API_KEY/);
    expect(resolverProvedor({ ...env, LLM_MODEL: 'm', LLM_API_KEY: 'k' }, VARIAVEIS_PRINCIPAL)).toMatchObject({
      nome: 'llm.exemplo.com',
      modelo: 'm',
      chave: 'k',
    });
  });

  test.each([
    ['http://generativelanguage.googleapis.com/v1beta/openai'],
    ['http://api.groq.com/openai/v1'],
    ['http://llm.exemplo.com/v1'],
    ['ftp://llm.exemplo.com/v1'],
  ])('infra: %s é recusada para a chave não sair sem criptografia', (url) => {
    const env = { LLM_BASE_URL: url, LLM_MODEL: 'm', LLM_API_KEY: 'k', GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' };
    expect(() => resolverProvedor(env, VARIAVEIS_PRINCIPAL)).toThrow('LLM_BASE_URL deve usar https');
  });

  test('infra: a base URL do reserva também exige https', () => {
    const env = { LLM_FALLBACK_BASE_URL: 'http://api.groq.com/openai/v1', GROQ_API_KEY: 'q' };
    expect(() => resolverProvedor(env, VARIAVEIS_RESERVA)).toThrow('LLM_FALLBACK_BASE_URL deve usar https');
  });

  test.each([['http://localhost:11434/v1'], ['http://127.0.0.1:8080/v1']])('infra: %s (máquina local) aceita http', (url) => {
    const env = { LLM_BASE_URL: url, LLM_MODEL: 'local', LLM_API_KEY: 'k' };
    expect(resolverProvedor(env, VARIAVEIS_PRINCIPAL)).toMatchObject({ baseUrl: url, modelo: 'local' });
  });

  test('infra: a fábrica recusa a URL http antes de criar o cliente', () => {
    const env = { LLM_BASE_URL: 'http://generativelanguage.googleapis.com/v1beta/openai', GEMINI_API_KEY: 'g' };
    expect(() => criarFabricaLlm(env)()).toThrow(/https/);
  });

  test('infra: erros dizem qual variável falta e nunca mostram valores', () => {
    expect(() => resolverProvedor({}, VARIAVEIS_PRINCIPAL)).toThrow('LLM_BASE_URL não definida.');
    expect(() => resolverProvedor({ LLM_BASE_URL: GEMINI }, VARIAVEIS_PRINCIPAL)).toThrow('GEMINI_API_KEY não definida.');
    expect(() => resolverProvedor({ LLM_BASE_URL: 'isto não é url' }, VARIAVEIS_PRINCIPAL)).toThrow(/URL válida/);
    expect(() => resolverProvedor({ LLM_FALLBACK_BASE_URL: GROQ }, VARIAVEIS_RESERVA)).toThrow('GROQ_API_KEY não definida.');
  });
});

describe('infra: fábrica de clientes por ambiente', () => {
  test('infra: sem LLM_BASE_URL, a fábrica só falha quando é usada (o servidor sobe sem chave)', () => {
    const fabrica = criarFabricaLlm({});
    expect(() => fabrica()).toThrow('LLM_BASE_URL não definida.');
  });

  test('infra: LLM_PROVIDER=fake não cria cliente real', () => {
    expect(() => criarFabricaLlm({ LLM_PROVIDER: 'fake' })()).toThrow(/fake/);
  });

  test('infra: reserva configurado sem chave falha com a variável que falta', () => {
    const env = { LLM_BASE_URL: GEMINI, GEMINI_API_KEY: 'g', LLM_FALLBACK_BASE_URL: GROQ };
    expect(() => criarFabricaLlm(env)()).toThrow('GROQ_API_KEY não definida.');
  });

  test('infra: principal e reserva configurados criam um cliente por execução', () => {
    const env = { LLM_BASE_URL: GEMINI, GEMINI_API_KEY: 'g', LLM_FALLBACK_BASE_URL: GROQ, GROQ_API_KEY: 'q' };
    const fabrica = criarFabricaLlm(env);
    expect(fabrica()).not.toBe(fabrica());
  });
});
