# ADR 0003 — PostgreSQL no Neon e deploy único

## Contexto

O produto precisa de dados persistentes entre deploys e reinícios, em plano gratuito, com ambientes separados para produção, desenvolvimento e testes.

## Decisão

PostgreSQL gerenciado no Neon, com branches `main` (produção), `dev` (Codespaces) e `test` (testes). O backend serve o `frontend/dist`, em um serviço único.

## Consequências

- Persistência sem volume próprio na plataforma de deploy.
- Uma URL pública e nenhum CORS.
- O CI usa um Postgres em container de serviço, sem Neon.
- Dependência do plano gratuito do Neon e de seus limites.
