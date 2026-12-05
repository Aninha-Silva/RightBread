# ADR 0001 — LLM com tool calling em vez de modelo de ML treinado

## Contexto

Não há dado real de vendas em volume suficiente nem tempo para treinar e validar um modelo estatístico. O dono da padaria precisa de uma sugestão semanal que considere um evento descrito em texto livre.

## Decisão

A previsão é uma heurística assistida por LLM com tool calling (`consultar_historico` e `salvar_previsao`). As partes numéricas (base, variação, custo, receita) são calculadas pelo código, nunca pelo modelo.

## Consequências

- A previsão não tem a precisão estatística de um modelo treinado, e o README diz isso.
- As saídas do modelo passam por schema Zod e pelas validações V1 a V6 antes de qualquer gravação.
- Evals cobrem comportamento, recusa e parada do agente.
