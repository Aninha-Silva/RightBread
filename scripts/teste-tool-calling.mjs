// Teste de tool calling dos provedores do PãoCerto (Node 18+, sem dependências).
// Uso, na raiz do projeto, no Codespace:  node scripts/teste-tool-calling.mjs
// Lê LLM_BASE_URL (principal: Gemini) e LLM_FALLBACK_BASE_URL (reserva: Groq) do ambiente.
// Nunca imprime chaves.

const PADROES = [
  { host: 'generativelanguage.googleapis.com', modelo: 'gemini-3.1-flash-lite', chave: 'GEMINI_API_KEY' },
  { host: 'groq.com', modelo: 'openai/gpt-oss-120b', chave: 'GROQ_API_KEY' },
];

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'consultar_historico',
      description: 'Consulta as vendas dos últimos N dias e devolve, por produto, o total vendido e a base da semana.',
      parameters: {
        type: 'object',
        properties: { dias_retroativos: { type: 'integer', minimum: 7, maximum: 60 } },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'salvar_previsao',
      description: 'Salva a previsão de produção da próxima semana. Use depois de consultar o histórico.',
      parameters: {
        type: 'object',
        properties: {
          itens: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                produto_id: { type: 'integer' },
                quantidade_sugerida: { type: 'integer', minimum: 1 },
                justificativa: { type: 'string', maxLength: 200 },
              },
              required: ['produto_id', 'quantidade_sugerida', 'justificativa'],
            },
          },
          confianca_geral: { type: 'string', enum: ['baixa', 'media', 'alta'] },
        },
        required: ['itens', 'confianca_geral'],
      },
    },
  },
];

const HISTORICO_FALSO = JSON.stringify({
  dias_com_registro: 30,
  vendas_por_produto: [
    { produto_id: 1, produto: 'Pão Francês', custo_unitario: 0.4, preco_venda: 1.0, total_vendido: 3000, base_semana: 700 },
  ],
});

function config(prefixo) {
  const url = process.env[prefixo];
  if (!url) return null;
  const padrao = PADROES.find((p) => url.includes(p.host));
  if (!padrao) return { url, erro: `host desconhecido em ${prefixo}` };
  const chave = process.env[padrao.chave];
  if (!chave) return { url, erro: `${padrao.chave} não está definida` };
  return { url: url.replace(/\/$/, ''), modelo: padrao.modelo, chave, nomeChave: padrao.chave };
}

async function chamar(cfg, messages) {
  const res = await fetch(`${cfg.url}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.chave}` },
    body: JSON.stringify({ model: cfg.modelo, messages, tools: TOOLS, tool_choice: 'auto', temperature: 0 }),
    signal: AbortSignal.timeout(30000),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${texto.slice(0, 300)}`);
  const msg = JSON.parse(texto).choices?.[0]?.message;
  if (!msg) throw new Error('resposta sem choices[0].message');
  return msg;
}

async function testar(rotulo, cfg) {
  console.log(`\n== ${rotulo}: ${cfg.modelo} (${new URL(cfg.url).host}, chave ${cfg.nomeChave}) ==`);
  const messages = [
    { role: 'system', content: 'Você planeja a produção de uma padaria. Use as tools. Responda em português.' },
    { role: 'user', content: 'Consulte o histórico dos últimos 30 dias e depois salve a previsão da próxima semana para todos os produtos.' },
  ];

  // Rodada 1: o modelo deve pedir consultar_historico.
  const r1 = await chamar(cfg, messages);
  const call1 = r1.tool_calls?.[0];
  if (!call1) throw new Error(`rodada 1 sem tool_calls (resposta: ${(r1.content || '').slice(0, 120)})`);
  console.log(`  rodada 1: pediu ${call1.function.name}(${call1.function.arguments})`);
  if (call1.function.name !== 'consultar_historico') throw new Error('rodada 1 chamou a tool errada');

  // Devolve a mensagem do modelo inteira (preserva campos extras, como assinaturas de raciocínio do Gemini).
  messages.push({ role: 'assistant', content: r1.content ?? null, tool_calls: r1.tool_calls });
  for (const c of r1.tool_calls) {
    messages.push({ role: 'tool', tool_call_id: c.id, content: HISTORICO_FALSO });
  }

  // Rodada 2: o modelo deve pedir salvar_previsao com argumentos válidos.
  const r2 = await chamar(cfg, messages);
  const call2 = r2.tool_calls?.[0];
  if (!call2) throw new Error(`rodada 2 sem tool_calls (resposta: ${(r2.content || '').slice(0, 120)})`);
  if (call2.function.name !== 'salvar_previsao') throw new Error(`rodada 2 chamou ${call2.function.name}`);
  const args = JSON.parse(call2.function.arguments);
  const item = args.itens?.[0];
  const ok = Array.isArray(args.itens) && args.itens.length === 1 && item.produto_id === 1 &&
    Number.isInteger(item.quantidade_sugerida) && item.quantidade_sugerida > 0 &&
    ['baixa', 'media', 'alta'].includes(args.confianca_geral);
  console.log(`  rodada 2: pediu salvar_previsao(${call2.function.arguments.slice(0, 160)})`);
  if (!ok) throw new Error('rodada 2 com argumentos fora do schema');
  console.log('  RESULTADO: OK');
}

let falhou = false;
for (const [rotulo, prefixo] of [['PRINCIPAL', 'LLM_BASE_URL'], ['RESERVA', 'LLM_FALLBACK_BASE_URL']]) {
  const cfg = config(prefixo);
  if (!cfg) { console.log(`\n== ${rotulo}: ${prefixo} não definida, pulando ==`); continue; }
  if (cfg.erro) { console.log(`\n== ${rotulo}: FALHOU, ${cfg.erro} ==`); falhou = true; continue; }
  try {
    await testar(rotulo, cfg);
  } catch (e) {
    console.log(`  RESULTADO: FALHOU, ${e.message}`);
    falhou = true;
  }
}
process.exit(falhou ? 1 : 0);