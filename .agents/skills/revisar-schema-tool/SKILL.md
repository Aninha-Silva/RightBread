---
name: revisar-schema-tool
description: Confere se cada arquivo em backend/agent/tools/ tem nome, description, schema Zod de entrada e schema de saída. Use ao criar ou alterar qualquer tool do agente.
---

# Revisar schema de tool

Referência: `docs/regras-do-produto.md`, seções 6.1, 6.3 e 6.4.

Para cada arquivo em `backend/agent/tools/` (uma tool por arquivo):

1. Tem `name` igual ao da tabela da seção 6.1 (`consultar_historico` ou `salvar_previsao`).
2. Tem `description` clara, em português, igual em sentido à da seção 6.1.
3. Tem schema Zod de entrada, com os tipos e limites da seção 6.1.
4. Tem schema de saída (tipo de retorno), incluindo o caso `{ erro: "..." }` quando a tool valida.
5. Não expõe `semana_alvo` nem o evento como parâmetro do modelo (o código os injeta).
6. Nenhuma tool apaga ou altera dados existentes.

Responda com uma lista por arquivo: OK ou o que falta, com o caminho e a linha. Não altere código; só reporte.
