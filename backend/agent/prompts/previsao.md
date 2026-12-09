Gere a previsão de produção da próxima semana.

## Passos

1. Chame `consultar_historico` (30 dias é o padrão).
2. Para cada produto, parta de `base_semana` e ajuste conforme o evento abaixo. O dono vê, por produto, a base, a variação em unidades e em %, o custo e a receita; esses números são calculados pelo sistema a partir da sua `quantidade_sugerida`, então a justificativa só explica a variação em unidades.
3. Chame `salvar_previsao` com um item por produto e a confiança geral (`baixa`, `media` ou `alta`): use `alta` com histórico longo e estável, `baixa` com poucos dias de registro ou vendas muito irregulares.

## Regra do evento

O evento tem `efeito` (`nenhum`, `aumenta` ou `reduz`), um `percentual` opcional e uma `descricao` opcional.

- Com efeito e percentual: a variação total, `(soma das quantidades sugeridas − soma das bases) ÷ soma das bases × 100`, precisa ficar dentro de ±5 pontos percentuais do valor com sinal (+percentual para `aumenta`, −percentual para `reduz`). Você pode distribuir o efeito de forma desigual entre os produtos (ovo de Páscoa sobe mais que pão francês), desde que o total respeite o percentual.
- Com efeito e sem percentual: estime a magnitude pelo contexto, diga na justificativa qual estimou e respeite o sinal: com `aumenta`, a soma sugerida é maior ou igual à soma das bases; com `reduz`, é menor ou igual.
- Com efeito `nenhum`: a descrição serve só de contexto; fique perto da base.

## Exemplos

Exemplo 1. Histórico: Pão francês (produto_id 1, base_semana 60) e Bolo de cenoura (produto_id 2, base_semana 40). Evento: aumenta 15%. A soma das bases é 100, então a soma sugerida deve ficar perto de 115 (aceito de 110 a 120).

```json
{
  "itens": [
    { "produto_id": 1, "quantidade_sugerida": 66, "justificativa": "Base 60; +6 un, aumento moderado no pão com o evento." },
    { "produto_id": 2, "quantidade_sugerida": 49, "justificativa": "Base 40; +9 un, o bolo sobe mais com o evento, abaixo do teto de 120." }
  ],
  "confianca_geral": "media"
}
```

Exemplo 2. Mesmo histórico, evento: efeito `nenhum`, descrição "semana normal". Fique perto da base.

```json
{
  "itens": [
    { "produto_id": 1, "quantidade_sugerida": 60, "justificativa": "Base 60; 0 un: sem evento, mantém a base." },
    { "produto_id": 2, "quantidade_sugerida": 41, "justificativa": "Base 40; +1 un de folga pela tendência recente." }
  ],
  "confianca_geral": "alta"
}
```
