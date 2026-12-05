import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake, respostaTexto } from '../backend/agent/llm/fake';
import { OpenAiCompativelClient } from '../backend/agent/llm/openai-compativel';
import { ESPERAS_PADRAO_MS, ProvedoresIndisponiveis, RouterLlmClient } from '../backend/agent/llm/router';
import { ErroProvedor, type MensagemChat } from '../backend/agent/llm/tipos';
import { MENSAGEM_PROVEDOR_INDISPONIVEL } from '../backend/agent/loop';
import { appComLlm, criarHistorico, criarRegistroEmMemoria, itensDePrevisao } from './helpers/agente';
import { contarPrevisoes, limparTabelas, poolDeTeste } from './helpers/banco';

// C12: limite de uso (429), erro de servidor ou tempo esgotado => até 3 novas tentativas com espera crescente,
// troca para o provedor reserva e, se todos falharem, erro controlado.

const MENSAGENS: MensagemChat[] = [{ role: 'user', content: 'oi' }];
const erro429 = () => new ErroProvedor('limite de uso', true, 429);
const erro503 = () => new ErroProvedor('indisponível', true, 503);

// Espera injetada: registra os tempos e não demora.
function esperaFalsa() {
  const esperas: number[] = [];
  return { esperas, esperar: async (ms: number) => void esperas.push(ms) };
}

describe('C12: retry no mesmo provedor', () => {
  test('C12: as esperas padrão são 2 s, 4 s e 8 s', () => {
    expect(ESPERAS_PADRAO_MS).toEqual([2000, 4000, 8000]);
  });

  test('C12: 429 duas vezes e depois sucesso: 3 chamadas, esperas 2 s e 4 s, sem reserva', async () => {
    const principal = criarLlmFake([erro429(), erro429(), respostaTexto('ok')], { provedor: 'gemini' });
    const reserva = criarLlmFake([respostaTexto('reserva')], { provedor: 'groq' });
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, reserva, { esperar: espera.esperar });

    const resposta = await router.completar(MENSAGENS, []);

    expect(resposta.mensagem.content).toBe('ok');
    expect(resposta).toMatchObject({ provedor: 'gemini', usou_reserva: false });
    expect(principal.chamadas).toBe(3);
    expect(reserva.chamadas).toBe(0);
    expect(espera.esperas).toEqual([2000, 4000]);
  });

  test('C12: erro 5xx persistente faz 1 chamada + 3 novas tentativas, com esperas crescentes, e troca para o reserva', async () => {
    const principal = criarLlmFake([erro503()], { repetirUltimo: true, provedor: 'gemini' });
    const reserva = criarLlmFake([respostaTexto('veio do reserva')], { provedor: 'groq' });
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, reserva, { esperar: espera.esperar });

    const resposta = await router.completar(MENSAGENS, []);

    expect(principal.chamadas).toBe(4);
    expect(espera.esperas).toEqual([2000, 4000, 8000]);
    expect(reserva.chamadas).toBe(1);
    expect(resposta.mensagem.content).toBe('veio do reserva');
    expect(resposta).toMatchObject({ provedor: 'groq', usou_reserva: true });
  });

  test('C12: tempo esgotado conta como falha retentável', async () => {
    const principal = criarLlmFake([new ErroProvedor('tempo esgotado', true), respostaTexto('ok')]);
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, undefined, { esperar: espera.esperar });
    expect((await router.completar(MENSAGENS, [])).mensagem.content).toBe('ok');
    expect(espera.esperas).toEqual([2000]);
  });
});

describe('C12: troca para o reserva', () => {
  test('C12: o reserva fica ativo até o fim da execução e o principal não é chamado de novo', async () => {
    const principal = criarLlmFake([erro429()], { repetirUltimo: true, provedor: 'gemini' });
    const reserva = criarLlmFake([respostaTexto('um'), respostaTexto('dois')], { provedor: 'groq' });
    const router = new RouterLlmClient(principal, reserva, { esperar: esperaFalsa().esperar });

    await router.completar(MENSAGENS, []);
    const chamadasDoPrincipal = principal.chamadas;
    const segunda = await router.completar(MENSAGENS, []);

    expect(segunda).toMatchObject({ provedor: 'groq', usou_reserva: true });
    expect(principal.chamadas).toBe(chamadasDoPrincipal);
  });

  test('C12: erro que não vale nova tentativa (ex.: chave inválida) vai direto ao reserva, sem esperar', async () => {
    const principal = criarLlmFake([new ErroProvedor('chave inválida', false, 401)], { repetirUltimo: true });
    const reserva = criarLlmFake([respostaTexto('ok')], { provedor: 'groq' });
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, reserva, { esperar: espera.esperar });

    const resposta = await router.completar(MENSAGENS, []);

    expect(principal.chamadas).toBe(1);
    expect(espera.esperas).toEqual([]);
    expect(resposta.usou_reserva).toBe(true);
  });

  test.each([
    [400, 'requisição recusada'],
    [401, 'chave inválida'],
    [403, 'acesso negado'],
    [404, 'modelo inexistente'],
  ])('C12: HTTP %i no principal não tem retry e vai direto ao reserva, sem espera', async (status, motivo) => {
    const principal = criarLlmFake([new ErroProvedor(motivo, false, status)], { repetirUltimo: true, provedor: 'gemini' });
    const reserva = criarLlmFake([respostaTexto('ok')], { provedor: 'groq' });
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, reserva, { esperar: espera.esperar });

    const resposta = await router.completar(MENSAGENS, []);

    expect(principal.chamadas).toBe(1);
    expect(espera.esperas).toEqual([]);
    expect(reserva.chamadas).toBe(1);
    expect(resposta).toMatchObject({ provedor: 'groq', usou_reserva: true });
  });

  test('C12: erro não recuperável também no reserva: 1 chamada em cada, sem espera, e erro controlado', async () => {
    const principal = criarLlmFake([new ErroProvedor('chave inválida', false, 401)], { repetirUltimo: true });
    const reserva = criarLlmFake([new ErroProvedor('modelo inexistente', false, 404)], { repetirUltimo: true });
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, reserva, { esperar: espera.esperar });

    await expect(router.completar(MENSAGENS, [])).rejects.toBeInstanceOf(ProvedoresIndisponiveis);
    expect(principal.chamadas).toBe(1);
    expect(reserva.chamadas).toBe(1);
    expect(espera.esperas).toEqual([]);
  });

  test('C12: o reserva repete a mesma regra de retry', async () => {
    const principal = criarLlmFake([erro503()], { repetirUltimo: true });
    const reserva = criarLlmFake([erro429(), respostaTexto('ok')], { provedor: 'groq' });
    const espera = esperaFalsa();
    const router = new RouterLlmClient(principal, reserva, { esperar: espera.esperar });

    await router.completar(MENSAGENS, []);

    expect(reserva.chamadas).toBe(2);
    expect(espera.esperas).toEqual([2000, 4000, 8000, 2000]);
  });

  test('C12: principal e reserva falham: erro controlado depois de 4 chamadas em cada um', async () => {
    const principal = criarLlmFake([erro503()], { repetirUltimo: true });
    const reserva = criarLlmFake([erro429()], { repetirUltimo: true });
    const router = new RouterLlmClient(principal, reserva, { esperar: esperaFalsa().esperar });

    await expect(router.completar(MENSAGENS, [])).rejects.toBeInstanceOf(ProvedoresIndisponiveis);
    expect(principal.chamadas).toBe(4);
    expect(reserva.chamadas).toBe(4);
  });

  test('C12: sem reserva configurado, o erro do principal vira erro controlado', async () => {
    const principal = criarLlmFake([erro503()], { repetirUltimo: true });
    const router = new RouterLlmClient(principal, undefined, { esperar: esperaFalsa().esperar });

    await expect(router.completar(MENSAGENS, [])).rejects.toBeInstanceOf(ProvedoresIndisponiveis);
    expect(principal.chamadas).toBe(4);
  });

  test('C12: erro que não é do provedor (bug) não é engolido nem dispara o reserva', async () => {
    const principal = criarLlmFake([]); // roteiro vazio lança Error comum
    const reserva = criarLlmFake([respostaTexto('ok')]);
    const router = new RouterLlmClient(principal, reserva, { esperar: esperaFalsa().esperar });

    await expect(router.completar(MENSAGENS, [])).rejects.toThrow(/roteiro/);
    expect(reserva.chamadas).toBe(0);
  });
});

describe('C12: cliente openai-compatible', () => {
  const config = { baseUrl: 'https://provedor.exemplo/v1', nome: 'exemplo', modelo: 'modelo-x', chave: 'chave-secreta-123' };
  const corpoOk = {
    choices: [{ message: { role: 'assistant', content: null, tool_calls: [] as unknown[] } }],
    usage: { prompt_tokens: 12, completion_tokens: 5 },
  };
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

  async function falhaCom(resposta: Response | Error) {
    const fetchFalso = (async () => {
      if (resposta instanceof Error) throw resposta;
      return resposta;
    }) as typeof fetch;
    const cliente = new OpenAiCompativelClient(config, { fetch: fetchFalso });
    return cliente.completar(MENSAGENS, []).then(
      () => {
        throw new Error('a chamada deveria falhar');
      },
      (e: unknown) => e as ErroProvedor,
    );
  }

  test.each([
    [429, true],
    [500, true],
    [503, true],
    [401, false],
    [404, false],
    [400, false],
  ])('C12: HTTP %i é retentável? %s', async (status, retentavel) => {
    const erro = await falhaCom(json({ error: 'x' }, status));
    expect(erro).toBeInstanceOf(ErroProvedor);
    expect(erro).toMatchObject({ retentavel, status });
    expect(erro.message).not.toContain(config.chave);
  });

  test('C12: o erro do cliente real diz qual provedor falhou', async () => {
    expect(await falhaCom(json({ error: 'x' }, 503))).toMatchObject({ provedor: 'exemplo' });
    expect(await falhaCom(new TypeError('fetch failed'))).toMatchObject({ provedor: 'exemplo' });
  });

  test('C12: ProvedoresIndisponiveis traz o último provedor tentado e se era o reserva', async () => {
    const principal = criarLlmFake([erro503()], { repetirUltimo: true, provedor: 'gemini' });
    const reserva = criarLlmFake([erro429()], { repetirUltimo: true, provedor: 'groq' });
    const comReserva = new RouterLlmClient(principal, reserva, { esperar: esperaFalsa().esperar });
    await expect(comReserva.completar(MENSAGENS, [])).rejects.toMatchObject({ provedor: 'groq', usouReserva: true });
    const semReserva = new RouterLlmClient(principal, undefined, { esperar: esperaFalsa().esperar });
    await expect(semReserva.completar(MENSAGENS, [])).rejects.toMatchObject({ provedor: 'gemini', usouReserva: false });
  });

  test('C12: falha de rede é retentável', async () => {
    expect(await falhaCom(new TypeError('fetch failed'))).toMatchObject({ retentavel: true });
  });

  test('C12: estourar o tempo limite de 30 s (aqui reduzido) é retentável', async () => {
    const fetchLento = ((_url: string, init: RequestInit) =>
      new Promise((_resolver, rejeitar) => {
        init.signal!.addEventListener('abort', () => rejeitar(init.signal!.reason));
      })) as unknown as typeof fetch;
    const cliente = new OpenAiCompativelClient(config, { fetch: fetchLento, tempoLimiteMs: 20 });
    const erro = await cliente.completar(MENSAGENS, []).then(
      () => {
        throw new Error('a chamada deveria falhar');
      },
      (e: unknown) => e as ErroProvedor,
    );
    expect(erro).toBeInstanceOf(ErroProvedor);
    expect(erro).toMatchObject({ retentavel: true });
    expect(erro.message).toMatch(/tempo esgotado/);
  });

  test('C12: resposta 200 sem mensagem é retentável', async () => {
    expect(await falhaCom(json({ choices: [] }))).toMatchObject({ retentavel: true });
  });

  test('C12: envia modelo, tools e chave, e reenvia as tool_calls do assistente exatamente como recebidas', async () => {
    const toolCall = {
      id: 'call_1',
      type: 'function',
      function: { name: 'consultar_historico', arguments: '{"dias_retroativos":30}' },
      extra_content: { google: { thought_signature: 'assinatura-do-gemini' } },
    };
    const requisicoes: { url: string; init: RequestInit }[] = [];
    const fetchFalso = (async (url: string, init: RequestInit) => {
      requisicoes.push({ url, init });
      return requisicoes.length === 1
        ? json({ ...corpoOk, choices: [{ message: { role: 'assistant', content: null, tool_calls: [toolCall] } }] })
        : json(corpoOk);
    }) as unknown as typeof fetch;
    const cliente = new OpenAiCompativelClient(config, { fetch: fetchFalso });
    const tools = [{ type: 'function' as const, function: { name: 'consultar_historico', description: 'd', parameters: {} } }];

    const primeira = await cliente.completar(MENSAGENS, tools);
    expect(primeira.mensagem.tool_calls).toEqual([toolCall]);
    expect(primeira).toMatchObject({ tokens_in: 12, tokens_out: 5, provedor: 'exemplo', usou_reserva: false });

    const historico: MensagemChat[] = [
      ...MENSAGENS,
      primeira.mensagem,
      { role: 'tool', tool_call_id: 'call_1', content: '<dados>{}</dados>' },
    ];
    await cliente.completar(historico, tools);

    expect(requisicoes[0]!.url).toBe('https://provedor.exemplo/v1/chat/completions');
    const cabecalhos = requisicoes[0]!.init.headers as Record<string, string>;
    expect(cabecalhos.authorization).toBe('Bearer chave-secreta-123');
    const corpoPrimeira = JSON.parse(requisicoes[0]!.init.body as string);
    expect(corpoPrimeira).toMatchObject({ model: 'modelo-x', temperature: 0, tools });
    const corpoSegunda = JSON.parse(requisicoes[1]!.init.body as string);
    // A mensagem do assistente volta idêntica, inclusive extra_content.
    expect(corpoSegunda.messages[1]).toEqual({ role: 'assistant', content: null, tool_calls: [toolCall] });
  });

  test('C12: a chamada de tool do fake e do cliente real têm o mesmo formato', () => {
    const { tool_calls } = chamadaTool('salvar_previsao', { a: 1 });
    expect(tool_calls![0]).toMatchObject({ type: 'function', function: { name: 'salvar_previsao', arguments: '{"a":1}' } });
  });
});

describe('C12: de ponta a ponta em POST /previsao', () => {
  let pool: pg.Pool;

  beforeEach(async () => {
    pool ??= poolDeTeste();
    await limparTabelas(pool);
  });

  afterAll(async () => {
    await pool?.end();
  });

  const pedir = (app: ReturnType<typeof appComLlm>) => request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

  test('C12: principal fora do ar: o reserva conclui a previsão, que fica ativo até o fim da execução', async () => {
    const { produtos, base } = await criarHistorico(pool);
    const principal = criarLlmFake([erro503()], { repetirUltimo: true, provedor: 'gemini' });
    const reserva = criarLlmFake(
      [
        chamadaTool('consultar_historico', { dias_retroativos: 30 }),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, base), confianca_geral: 'media' }),
      ],
      { provedor: 'groq' },
    );
    const espera = esperaFalsa();
    const registro = criarRegistroEmMemoria();
    const app = appComLlm(pool, () => new RouterLlmClient(principal, reserva, { esperar: espera.esperar }), registro);

    const resposta = await pedir(app);

    expect(resposta.status).toBe(200);
    expect(resposta.body.status).toBe('pendente');
    expect(principal.chamadas).toBe(4); // só na 1ª chamada do loop; na 2ª o reserva já estava ativo
    expect(reserva.chamadas).toBe(2);
    expect(espera.esperas).toEqual([2000, 4000, 8000]);
    // As tentativas de retry não contam como iterações do loop.
    expect(registro.resumos[0]).toMatchObject({ iteracoes: 2, provedor: 'groq', usou_reserva: true, status: 'ok' });
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 1, itens: produtos.length });
  });

  test('C12: principal e reserva falham: 503 com a mensagem controlada e nada gravado', async () => {
    await criarHistorico(pool);
    const principal = criarLlmFake([erro429()], { repetirUltimo: true, provedor: 'gemini' });
    const reserva = criarLlmFake([erro503()], { repetirUltimo: true, provedor: 'groq' });
    const espera = esperaFalsa();
    const registro = criarRegistroEmMemoria();
    const app = appComLlm(pool, () => new RouterLlmClient(principal, reserva, { esperar: espera.esperar }), registro);

    const resposta = await pedir(app);

    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ erro: { codigo: 'servico_indisponivel', mensagem: MENSAGEM_PROVEDOR_INDISPONIVEL } });
    expect(MENSAGEM_PROVEDOR_INDISPONIVEL).toBe('O serviço de previsão está indisponível no momento. Tente novamente em alguns minutos.');
    expect(espera.esperas).toEqual([2000, 4000, 8000, 2000, 4000, 8000]);
    // O resumo diz que o reserva foi tentado, mesmo com a execução terminando em erro.
    expect(registro.resumos[0]).toMatchObject({ status: 'provedor_indisponivel', iteracoes: 1, provedor: 'groq', usou_reserva: true });
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C12: principal com 404 e reserva fora do ar (5xx): o reserva faz o retry e o resultado é o 503 controlado', async () => {
    await criarHistorico(pool);
    const principal = criarLlmFake([new ErroProvedor('modelo inexistente', false, 404)], { repetirUltimo: true });
    const reserva = criarLlmFake([erro503()], { repetirUltimo: true });
    const espera = esperaFalsa();
    const app = appComLlm(pool, () => new RouterLlmClient(principal, reserva, { esperar: espera.esperar }));

    const resposta = await request(app).post('/previsao').send({ evento: { efeito: 'nenhum' } });

    expect(resposta.status).toBe(503);
    expect(resposta.body.erro.mensagem).toBe(MENSAGEM_PROVEDOR_INDISPONIVEL);
    expect(principal.chamadas).toBe(1);
    expect(reserva.chamadas).toBe(4);
    expect(espera.esperas).toEqual([2000, 4000, 8000]);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C12: sem reserva configurado, o principal esgotado também dá 503 controlado', async () => {
    await criarHistorico(pool);
    const principal = criarLlmFake([new ErroProvedor('tempo esgotado', true)], { repetirUltimo: true, provedor: 'gemini' });
    const registro = criarRegistroEmMemoria();
    const app = appComLlm(pool, () => new RouterLlmClient(principal, undefined, { esperar: esperaFalsa().esperar }), registro);
    const resposta = await pedir(app);
    expect(registro.resumos[0]).toMatchObject({ status: 'provedor_indisponivel', provedor: 'gemini', usou_reserva: false });
    expect(resposta.status).toBe(503);
    expect(resposta.body.erro.mensagem).toBe(MENSAGEM_PROVEDOR_INDISPONIVEL);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C12: configuração de LLM ausente responde 503 controlado, sem vazar variáveis', async () => {
    await criarHistorico(pool);
    const app = appComLlm(pool, () => {
      throw new Error('LLM_BASE_URL não definida.');
    });
    const resposta = await pedir(app);
    expect(resposta.status).toBe(503);
    expect(resposta.body.erro.mensagem).toBe(MENSAGEM_PROVEDOR_INDISPONIVEL);
  });
});
