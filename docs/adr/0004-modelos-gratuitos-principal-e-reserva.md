# ADR 0004 — Modelos gratuitos com API compatível com OpenAI, com principal e reserva

## Contexto

O custo de LLM deve ficar em zero, e os planos gratuitos têm limite de uso. É preciso poder trocar de provedor sem mexer em código e continuar funcionando quando um provedor esgota o limite.

## Decisão

O principal é o Gemini (Google AI Studio, `gemini-3.1-flash-lite`) e o reserva é o Groq (`openai/gpt-oss-120b`). Os dois foram testados com tool calling em duas rodadas (`scripts/teste-tool-calling.mjs`). O `llama-3.3-70b-versatile` deu 404 na conta e o `llama-3.1-8b-instant` não está disponível nela. Modelo e chave padrão vêm de um mapa por host em `backend/agent/llm/defaults.ts`, com sobrescrita por variável de ambiente. O cliente reenvia as `tool_calls` exatamente como recebidas, porque o Gemini 3 exige as assinaturas de raciocínio de volta.

## Consequências

- Custo zero e troca de provedor e modelo por variável de ambiente.
- Há limite de uso nos dois provedores e a qualidade de tool calling varia; por isso existem as validações V1 a V6, o retry e a troca para o reserva (seções 6.2 e 6.5) e o rate limit (7.4).
- A troca para o reserva é código do próprio backend, testada com o provedor `fake`.
