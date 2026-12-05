import { ErroProvedor, type DefinicaoTool, type LlmClient, type MensagemChat, type RespostaLlm } from './tipos';

// Esperas entre as tentativas no mesmo provedor (seção 6.2): 3 novas tentativas, com 2 s, 4 s e 8 s.
export const ESPERAS_PADRAO_MS = [2000, 4000, 8000];

export class ProvedoresIndisponiveis extends Error {
  constructor(
    mensagem: string,
    // Último provedor tentado e se ele era o reserva: o resumo do log registra isso mesmo quando tudo falha.
    readonly provedor: string | undefined,
    readonly usouReserva: boolean,
  ) {
    super(mensagem);
    this.name = 'ProvedoresIndisponiveis';
  }
}

export type OpcoesRouter = {
  esperas?: number[];
  // Injetável para os testes não demorarem.
  esperar?: (ms: number) => Promise<void>;
};

const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

// Envolve o principal e o reserva (opcional). Uma instância vale por execução do agente:
// depois que troca para o reserva, ele fica ativo até o fim da execução, sem voltar ao principal.
// As tentativas de retry não contam como iterações do loop.
export class RouterLlmClient implements LlmClient {
  private usandoReserva = false;
  private readonly esperas: number[];
  private readonly esperar: (ms: number) => Promise<void>;

  constructor(
    private readonly principal: LlmClient,
    private readonly reserva?: LlmClient,
    opcoes: OpcoesRouter = {},
  ) {
    this.esperas = opcoes.esperas ?? ESPERAS_PADRAO_MS;
    this.esperar = opcoes.esperar ?? dormir;
  }

  async completar(mensagens: MensagemChat[], tools: DefinicaoTool[]): Promise<RespostaLlm> {
    if (!this.usandoReserva) {
      try {
        return { ...(await this.comRetry(this.principal, mensagens, tools)), usou_reserva: false };
      } catch (erro) {
        if (!(erro instanceof ErroProvedor)) throw erro;
        if (!this.reserva) {
          throw new ProvedoresIndisponiveis(`Provedor principal indisponível: ${erro.message}`, erro.provedor, false);
        }
        this.usandoReserva = true;
      }
    }

    try {
      return { ...(await this.comRetry(this.reserva!, mensagens, tools)), usou_reserva: true };
    } catch (erro) {
      if (!(erro instanceof ErroProvedor)) throw erro;
      throw new ProvedoresIndisponiveis(`Provedores indisponíveis: ${erro.message}`, erro.provedor, true);
    }
  }

  private async comRetry(cliente: LlmClient, mensagens: MensagemChat[], tools: DefinicaoTool[]): Promise<RespostaLlm> {
    for (let tentativa = 0; ; tentativa += 1) {
      try {
        return await cliente.completar(mensagens, tools);
      } catch (erro) {
        const podeTentarDeNovo = erro instanceof ErroProvedor && erro.retentavel && tentativa < this.esperas.length;
        if (!podeTentarDeNovo) throw erro;
        await this.esperar(this.esperas[tentativa]!);
      }
    }
  }
}
