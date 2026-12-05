import { describe, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake, respostaTexto } from '../backend/agent/llm/fake';
import { OpenAiCompativelClient } from '../backend/agent/llm/openai-compativel';
import { ESPERAS_PADRAO_MS, ProvedoresIndisponiveis, RouterLlmClient } from '../backend/agent/llm/router';
import { ErroProvedor, type MensagemChat } from '../backend/agent/llm/tipos';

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
