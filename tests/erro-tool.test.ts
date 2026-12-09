import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { MENSAGEM_ERRO_INFRA } from '../backend/agent/loop';
import { chamadaTool, criarLlmFake, type LlmFake } from '../backend/agent/llm/fake';
import { appComLlm, criarHistorico, criarRegistroEmMemoria, itensDePrevisao, type ProdutoDeTeste } from './helpers/agente';
import { contarPrevisoes, limparTabelas, poolComFalha, poolDeTeste } from './helpers/banco';

// C11: falha de infraestrutura (banco) na consulta ou na gravação => registra em log, responde 503 com
// "Não foi possível salvar a previsão. Tente novamente." e continua atendendo requisições.

let pool: pg.Pool;
let produtos: ProdutoDeTeste[];
let base: number;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  ({ produtos, base } = await criarHistorico(pool));
});

afterAll(async () => {
  await pool?.end();
});

const roteiroNormal = () => [
  chamadaTool('consultar_historico', { dias_retroativos: 30 }),
  chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, base), confianca_geral: 'media' }),
];

function montar(falha: (sql: string) => boolean) {
  const registro = criarRegistroEmMemoria();
  let llm: LlmFake | undefined;
  const app = appComLlm(poolComFalha(pool, falha), () => (llm = criarLlmFake(roteiroNormal())), registro);
  return { app, registro, llm: () => llm! };
}

const pedir = (app: ReturnType<typeof appComLlm>) => request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

describe('C11: erro de infraestrutura', () => {
  test('C11: banco falha na consulta do histórico: 503 com a mensagem controlada, log e nada gravado', async () => {
    const { app, registro, llm } = montar((sql) => /join produtos/i.test(sql));

    const resposta = await pedir(app);

    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ erro: { codigo: 'servico_indisponivel', mensagem: MENSAGEM_ERRO_INFRA } });
    expect(MENSAGEM_ERRO_INFRA).toBe('Não foi possível salvar a previsão. Tente novamente.');
    expect(registro.toolCalls).toEqual([expect.objectContaining({ tool: 'consultar_historico', status: 'erro' })]);
    expect(registro.toolCalls[0]!.result).toMatch(/falha simulada/);
    expect(registro.resumos[0]).toMatchObject({ status: 'erro_infra', iteracoes: 1 });
    // O erro não volta ao modelo: ele não foi chamado de novo.
    expect(llm().chamadas).toBe(1);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C11: banco falha ao gravar: 503 com a mensagem controlada e a transação é desfeita', async () => {
    const { app, registro } = montar((sql) => /insert into previsao_itens/i.test(sql));

    const resposta = await pedir(app);

    expect(resposta.status).toBe(503);
    expect(resposta.body.erro.mensagem).toBe(MENSAGEM_ERRO_INFRA);
    expect(registro.toolCalls.map((l) => [l.tool, l.status])).toEqual([
      ['consultar_historico', 'ok'],
      ['salvar_previsao', 'erro'],
    ]);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C11: banco falha ao contar os dias com registro: mesma resposta 503, sem chamar o LLM', async () => {
    let criacoes = 0;
    const app = appComLlm(
      poolComFalha(pool, (sql) => /count\(distinct data\)/i.test(sql)),
      () => {
        criacoes += 1;
        return criarLlmFake(roteiroNormal());
      },
    );
    const resposta = await pedir(app);
    expect(resposta.status).toBe(503);
    expect(resposta.body.erro.mensagem).toBe(MENSAGEM_ERRO_INFRA);
    expect(criacoes).toBe(0);
  });

  test('C11: a resposta de erro não vaza o motivo interno', async () => {
    const { app } = montar((sql) => /insert into previsoes/i.test(sql));
    const resposta = await pedir(app);
    expect(JSON.stringify(resposta.body)).not.toMatch(/falha simulada|previsoes|insert/i);
  });

  test('C11: depois da falha o servidor continua atendendo, inclusive uma nova previsão', async () => {
    let falhando = true;
    const registro = criarRegistroEmMemoria();
    const app = appComLlm(
      poolComFalha(pool, (sql) => falhando && /insert into previsoes/i.test(sql)),
      () => criarLlmFake(roteiroNormal()),
      registro,
    );

    expect((await pedir(app)).status).toBe(503);
    expect((await request(app).get('/produtos')).status).toBe(200);

    falhando = false;
    const sucesso = await pedir(app);
    expect(sucesso.status).toBe(200);
    expect(sucesso.body).toMatchObject({ previsao_id: expect.any(Number), semana_alvo: '2026-W50', status: 'pendente' });
    expect(sucesso.body.itens).toHaveLength(produtos.length);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 1, itens: produtos.length });
    expect(registro.resumos.map((r) => r.status)).toEqual(['erro_infra', 'ok']);
  });
});
