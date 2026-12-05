import {
  ErroProvedor,
  type LlmClient,
  type MensagemAssistente,
  type MensagemChat,
  type RespostaLlm,
  type ToolCallLlm,
} from './tipos';

// Cliente roteirizado: sem rede e sem custo. Usado em e2e, evals determinísticas e testes.
export type RespostaFake = {
  content?: string | null;
  tool_calls?: ToolCallLlm[];
  tokens_in?: number;
  tokens_out?: number;
};

// Um passo do roteiro é uma resposta, um erro de provedor ou uma função que decide olhando as mensagens.
export type PassoFake = RespostaFake | ErroProvedor | ((mensagens: MensagemChat[]) => RespostaFake | ErroProvedor);

export type OpcoesFake = {
  // Depois do último passo, repete o último em vez de falhar (ex.: modelo que nunca para).
  repetirUltimo?: boolean;
  provedor?: string;
  usouReserva?: boolean;
};

let contadorIds = 0;

// Resposta do assistente com uma tool call, como um provedor real a devolveria.
export function chamadaTool(nome: string, argumentos: unknown): RespostaFake {
  contadorIds += 1;
  const texto = typeof argumentos === 'string' ? argumentos : JSON.stringify(argumentos);
  return { tool_calls: [{ id: `call_fake_${contadorIds}`, type: 'function', function: { name: nome, arguments: texto } }] };
}

export function respostaTexto(content: string): RespostaFake {
  return { content };
}

export class LlmFake implements LlmClient {
  chamadas = 0;
  tokens_in = 0;
  tokens_out = 0;
  // Mensagens recebidas em cada chamada, para os testes inspecionarem o que o loop enviou.
  recebidas: MensagemChat[][] = [];
  private posicao = 0;

  constructor(
    private readonly roteiro: PassoFake[],
    private readonly opcoes: OpcoesFake = {},
  ) {}

  async completar(mensagens: MensagemChat[]): Promise<RespostaLlm> {
    this.chamadas += 1;
    this.recebidas.push(structuredClone(mensagens));

    let indice = this.posicao;
    if (indice >= this.roteiro.length) {
      if (!this.opcoes.repetirUltimo || this.roteiro.length === 0) throw new Error('roteiro do fake esgotado');
      indice = this.roteiro.length - 1;
    } else {
      this.posicao += 1;
    }

    const passo = this.roteiro[indice]!;
    const resultado = typeof passo === 'function' ? passo(mensagens) : passo;
    if (resultado instanceof ErroProvedor) {
      resultado.provedor ??= this.opcoes.provedor ?? 'fake';
      throw resultado;
    }

    const tokens_in = resultado.tokens_in ?? 100;
    const tokens_out = resultado.tokens_out ?? 20;
    this.tokens_in += tokens_in;
    this.tokens_out += tokens_out;

    const mensagem: MensagemAssistente = { role: 'assistant', content: resultado.content ?? null };
    if (resultado.tool_calls) mensagem.tool_calls = resultado.tool_calls;
    return {
      mensagem,
      tokens_in,
      tokens_out,
      provedor: this.opcoes.provedor ?? 'fake',
      usou_reserva: this.opcoes.usouReserva ?? false,
    };
  }
}

export function criarLlmFake(roteiro: PassoFake[], opcoes?: OpcoesFake): LlmFake {
  return new LlmFake(roteiro, opcoes);
}
