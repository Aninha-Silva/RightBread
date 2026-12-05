# AGENTS.md — PãoCerto

**Leia `docs/regras-do-produto.md` antes de qualquer tarefa.** Ele é a fonte única das regras de negócio; se o código e o documento divergirem, o documento vale, e qualquer mudança de comportamento começa nele. Este arquivo não repete essas regras.

Critérios de aceite: `specs/previsao-estoque.md`. Decisões de arquitetura: `docs/adr/`.

## Comandos (na raiz)

| Comando | Função |
| --- | --- |
| `npm install` | Instala as dependências |
| `npm run dev` | Backend na porta 3000 e frontend na 5173 |
| `npm run build` / `npm start` | Gera o frontend e sobe o servidor único |
| `npm run lint` / `npm run typecheck` | ESLint e `tsc --noEmit` |
| `npm test` | Testes de unidade e integração |
| `npm run test:e2e` | Playwright |
| `npm run evals` | As 7 evals |
| `npm run db:migrate` / `npm run db:seed` | Migrações e seed |

Esses comandos passam a existir conforme o monorepo é montado; até lá, só o script abaixo roda.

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
