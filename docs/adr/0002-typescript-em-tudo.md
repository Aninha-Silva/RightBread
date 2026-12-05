# ADR 0002 — TypeScript em frontend e backend

## Contexto

O projeto tem frontend, backend, testes e evals, mantidos por uma pessoa.

## Decisão

TypeScript em todo o código, em um monorepo com npm workspaces (`frontend`, `backend`).

## Consequências

- Uma linguagem, um lint, um type check e um runner de testes.
- Husky e CI ficam mais simples.
- Tipos e schemas Zod podem ser compartilhados entre as camadas.
