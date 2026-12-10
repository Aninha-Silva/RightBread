# AGENTS.md — PãoCerto

**Leia `docs/regras-do-produto.md` antes de qualquer tarefa.** Ele é a fonte única das regras de negócio; se o código e o documento divergirem, o documento vale, e qualquer mudança de comportamento começa nele. Este arquivo não repete essas regras.

Critérios de aceite: `specs/previsao-estoque.md`. Decisões de arquitetura: `docs/adr/`.

## Comandos (na raiz)

| Comando | Função |
| --- | --- |
| `npm ci` | Instala as dependências exatas do `package-lock.json` (também usado no CI) |
| `npm install` | Instala as dependências |
| `npm run dev` | Backend (tsx watch) na porta 3000 e frontend (Vite) na 5173; o Vite repassa as rotas da API ao backend |
| `npm run build` / `npm start` | Gera o `frontend/dist` e sobe o servidor único, que serve a API e o frontend gerado |
| `npm run lint` | ESLint (`eslint.config.js` único para os dois workspaces) |
| `npm run typecheck` | `tsc --noEmit` (`tsconfig.json` único) |
| `npm test` | Vitest em `tests/` (unidade e integração); exige `TEST_DATABASE_URL` e migra o banco de teste sozinho |
| `npm run test:e2e` | Playwright em `e2e/` (`LLM_PROVIDER=fake`); sobe backend e frontend contra o banco de teste |
| `npm run evals` | Vitest em `evals/`: as evals 3, 4, 6 e 7 (cliente fake), as live 1 e 2 (provedor real; sem configuração do provedor elas são puladas — localmente e em CI de forks sem credenciais; no CI do repositório principal, onde `GEMINI_API_KEY` está configurada, elas rodam) e o teste `infra: smoke`; a live 5 chega num PR seguinte |
| `npm run db:migrate` / `npm run db:seed` | Migrações (idempotentes, em `backend/db/migrations/`) e seed (só insere se `produtos` estiver vazia); leem `DATABASE_URL` |

`tests/` e `e2e/` cobrem C1, C2, C5, C8, C9, C11 e C12; `evals/` cobre C5, C7, C9, C10 e C11 (a de provedor real para C13, eval 5, ainda não existe). Os testes e o e2e usam só `TEST_DATABASE_URL` e se recusam a rodar se ela for igual a `DATABASE_URL`. Husky roda `npm run lint && npm run typecheck` no `pre-commit` e `commitlint` no `commit-msg`; o agente grava o log de cada execução em `logs/agent.log` (no `.gitignore`); o CI (`.github/workflows/ci.yml`) tem os jobs `quality`, `test`, `e2e`, `evals` e `security`.

Teste de tool calling dos provedores de LLM (Gemini principal, Groq reserva), sem dependências, com as chaves vindas do ambiente:

```
node scripts/teste-tool-calling.mjs
```

## Estrutura

```
projeto/
├── AGENTS.md
├── CLAUDE.md                     # só a linha: @AGENTS.md
├── .agents/
│   ├── skills/revisar-schema-tool/SKILL.md
│   └── agents/revisor-pr.md
├── .claude/skills -> ../.agents/skills      (symlink)
├── .claude/agents -> ../.agents/agents      (symlink)
├── .devcontainer/devcontainer.json
├── .husky/
├── .github/
│   ├── workflows/ci.yml
│   └── pull_request_template.md
├── .coderabbit.yaml
├── docs/
│   ├── regras-do-produto.md
│   └── adr/
├── scripts/teste-tool-calling.mjs
├── specs/previsao-estoque.md
├── frontend/
├── backend/
│   ├── agent/ (loop.ts, tools/, prompts/, llm/)
│   └── db/migrations/
├── evals/   e2e/   tests/
├── .env.example
└── README.md
```

## Convenções

- Commits e títulos de PR seguem Conventional Commits (`feat`, `fix`, `chore`, `docs`, `test`, `refactor`, `ci`), pequenos e descritivos, em inglês.
- Mensagens de commit e títulos de PR em inglês, no formato Conventional Commits; descrição do PR, identificadores de domínio, interface e documentação em português do Brasil.
- Todo PR cita o critério C# da spec que implementa (ou diz que é infraestrutura).
- Comentários do agente de revisão são respondidos em commits seguintes (`fix: ... (review)`) e na conversa do PR.
- Identificadores de domínio em português (`produto`, `venda`, `previsao`, nomes das tools e das tabelas); termos técnicos em inglês. Interface e documentação em português do Brasil.
- Chave de API só no backend; nunca no frontend. Nenhum valor real em arquivo versionado, log, issue ou PR; `.env` fica no `.gitignore`.
- Ao criar ou alterar uma tool em `backend/agent/tools/`, use a skill `revisar-schema-tool`. Antes de abrir cada PR, use o subagent `revisor-pr`.
