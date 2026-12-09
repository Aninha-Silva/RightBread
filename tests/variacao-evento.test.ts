import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake, respostaTexto } from '../backend/agent/llm/fake';
import type { Evento } from '../backend/validacao';
import { appComLlm, criarHistorico, criarRegistroEmMemoria, type ProdutoDeTeste } from './helpers/agente';
import { contarPrevisoes, limparTabelas, poolDeTeste } from './helpers/banco';

// C5 (RN5): com efeito e percentual, só é aceita a previsão cuja variação total fica a ±5 pontos percentuais do valor
// com sinal. Pela rota inteira: o agente (fake) tenta salvar uma soma; fora da faixa, o erro volta ao modelo e nada é
// gravado. Histórico: 2 produtos com base 70 cada, soma das bases 140 (1 ponto percentual = 1,4 unidade).

let pool: pg.Pool;
let produtos: ProdutoDeTeste[];

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  ({ produtos } = await criarHistorico(pool));
});

afterAll(async () => {
  await pool?.end();
});

// Divide a soma pedida entre os dois produtos (o efeito pode ser desigual; só o total importa).
function itensComSoma(soma: number) {
  const primeiro = Math.floor(soma / 2);
  return [
    { produto_id: produtos[0]!.id, quantidade_sugerida: primeiro, justificativa: 'Base 70.' },
    { produto_id: produtos[1]!.id, quantidade_sugerida: soma - primeiro, justificativa: 'Base 70.' },
  ];
}

// O modelo tenta salvar uma vez com a soma pedida; se receber erro, desiste (responde só texto).
async function tentarSalvar(evento: Evento, soma: number) {
  const registro = criarRegistroEmMemoria();
  const app = appComLlm(
    pool,
    () =>
      criarLlmFake([
        chamadaTool('consultar_historico', { dias_retroativos: 30 }),
        chamadaTool('salvar_previsao', { itens: itensComSoma(soma), confianca_geral: 'media' }),
        respostaTexto('Não consegui ajustar.'),
      ]),
    registro,
  );
  const resposta = await request(app).post('/previsao').send({ evento });
  const salvamento = registro.toolCalls.find((l) => l.tool === 'salvar_previsao')!;
  return { resposta, resultadoDaTool: salvamento.result };
}

async function esperarAceita(evento: Evento, soma: number) {
  const { resposta } = await tentarSalvar(evento, soma);
  expect(resposta.status).toBe(200);
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 1, itens: 2 });
  const { rows } = await pool.query('select evento_efeito, evento_percentual from previsoes');
  expect(rows).toEqual([{ evento_efeito: evento.efeito, evento_percentual: evento.percentual }]);
}

async function esperarRecusada(evento: Evento, soma: number, faixa: RegExp) {
  const { resposta, resultadoDaTool } = await tentarSalvar(evento, soma);
  expect(resultadoDaTool).toMatch(faixa); // o modelo recebe a faixa aceita para corrigir
  expect(resposta.status).toBe(503);
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
}

describe('C5: aumenta 15% aceita a variação total de +10% a +20%', () => {
  const evento: Evento = { descricao: 'Páscoa', efeito: 'aumenta', percentual: 15 };

  test.each([
    [154, '+10%, limite inferior'],
    [161, '+15%, exato'],
    [168, '+20%, limite superior'],
  ])('C5: soma %i (%s) é aceita e salva', async (soma) => {
    await esperarAceita(evento, soma);
  });

  test.each([
    [153, '+9,3%'],
    [169, '+20,7%'],
    [140, '0%, sem aumento'],
  ])('C5: soma %i (%s) é recusada e nada é gravado', async (soma) => {
    await esperarRecusada(evento, soma, /\+10,0%.*\+20,0%/);
  });
});

describe('C5: reduz 10% aceita a variação total de −15% a −5%', () => {
  const evento: Evento = { descricao: 'chuva forte', efeito: 'reduz', percentual: 10 };

  test.each([
    [119, '−15%, limite inferior'],
    [126, '−10%, exato'],
    [133, '−5%, limite superior'],
  ])('C5: soma %i (%s) é aceita e salva', async (soma) => {
    await esperarAceita(evento, soma);
  });

  test.each([
    [118, '−15,7%'],
    [134, '−4,3%'],
  ])('C5: soma %i (%s) é recusada e nada é gravado', async (soma) => {
    await esperarRecusada(evento, soma, /-15,0%.*-5,0%/);
  });

  test('C5: com reduz, uma soma acima das bases é recusada pelo sinal do efeito', async () => {
    await esperarRecusada(evento, 154, /reduz a demanda/);
  });
});
