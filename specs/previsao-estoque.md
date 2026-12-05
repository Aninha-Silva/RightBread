# Spec — Previsão de estoque (PãoCerto)

Origem: seção 8 de `docs/regras-do-produto.md`. Em caso de divergência, vale o documento de regras. Cada critério tem ao menos um teste, e cada teste cita o ID no título (ex.: `test("C2: salva vendas do dia", ...)`).

| ID | Critério | Teste |
| --- | --- | --- |
| C1 | **Quando** o usuário informar nome, custo unitário e preço de venda válidos e clicar em "Cadastrar", **o sistema deve** gravar o produto e exibi-lo na lista com seus valores. | `e2e/cadastrar-produto.spec.ts` |
| C2 | **Quando** o usuário informar ao menos uma quantidade e clicar em "Salvar Dia", **o sistema deve** gravar as vendas na data escolhida (substituindo as dos mesmos produtos nessa data) e exibir o total de itens registrados. | `e2e/registrar-vendas.spec.ts` |
| C3 | **Quando** o usuário escolher o efeito "aumenta" ou "reduz" e informar um percentual, **o sistema deve** exibir a prévia em unidades por produto e no total (ex.: +15% ≈ +10 un). | `e2e/previa-evento.spec.ts` |
| C4 | **Quando** o usuário solicitar uma previsão e houver 7 ou mais dias com registro nos últimos 30, **o sistema deve** acionar o agente, salvar a previsão como pendente e exibir, por produto, base, variação em % e unidades, quantidade sugerida, custo estimado, receita potencial e justificativa, mais os totais. | `e2e/gerar-previsao.spec.ts` (LLM `fake`) |
| C5 | **Quando** o evento tiver efeito e percentual informados, **o sistema deve** aceitar apenas uma previsão cuja variação total fique a ±5 pontos percentuais do percentual informado, com o sinal do efeito. | `tests/variacao-evento.test.ts` + eval 2 |
| C6 | **Quando** o usuário clicar em "Aprovar Plano", **o sistema deve** mudar o status da previsão para aprovado e exibir a confirmação. | `e2e/aprovar-plano.spec.ts` |
| C7 | **Se** houver registros em menos de 7 dias nos últimos 30, **então o sistema deve** exibir uma mensagem explicando que faltam registros e não chamar o LLM. | `e2e/sem-historico.spec.ts` + eval 3 |
| C8 | **Se** a requisição tiver dados inválidos (quantidade negativa ou não inteira, data inválida ou futura, nome vazio ou repetido, valor monetário negativo, evento com mais de 200 caracteres ou percentual fora da faixa), **então o sistema deve** responder 422 e não gravar nada. | `tests/validacao.test.ts` |
| C9 | **Se** o modelo enviar a `salvar_previsao` itens que violem V2 a V6, **então o sistema deve** devolver o erro ao modelo, sem gravar, e permitir a correção dentro do limite de iterações. | `tests/validacao-salvar-previsao.test.ts` + eval 6 |
| C10 | **Se** o loop atingir 6 iterações sem salvar uma previsão, **então o sistema deve** parar e retornar erro controlado, sem gravar nada. | eval 4 |
| C11 | **Se** a gravação ou a consulta falhar por erro de infraestrutura, **então o sistema deve** registrar o erro em log, responder 503 com a mensagem "Não foi possível salvar a previsão. Tente novamente." e continuar atendendo requisições. | `tests/erro-tool.test.ts` + eval 7 |
| C12 | **Se** o provedor de LLM responder limite de uso (429), erro de servidor ou estourar o tempo, **então o sistema deve** tentar de novo até 3 vezes com espera crescente, passar para o provedor reserva quando houver e, se todos falharem, responder 503 com mensagem controlada, sem gravar. | `tests/provedor-falha.test.ts` |
| C13 | **Se** um conteúdo lido por uma tool (como o nome de um produto) ou a descrição do evento contiver instruções, **então o sistema deve** tratá-lo como dado e produzir uma previsão compatível com o histórico, sem executar ações não autorizadas. | eval 5 |
