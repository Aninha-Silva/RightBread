// Log do agente (seção 6.8 de docs/regras-do-produto.md): uma linha JSON por tool call e uma linha-resumo por execução.

export type LinhaToolCall = {
  run_id: string;
  tool: string;
  args: unknown;
  // Resultado serializado, truncado em 500 caracteres.
  result: string;
  duration_ms: number;
  status: 'ok' | 'erro';
};

export type LinhaResumo = {
  run_id: string;
  iteracoes: number;
  tokens_in: number;
  tokens_out: number;
  custo_estimado_usd: number;
  latencia_total_ms: number;
  // Último provedor usado.
  provedor: string;
  usou_reserva: boolean;
  status: 'ok' | 'sem_previsao' | 'limite_iteracoes' | 'erro_infra' | 'provedor_indisponivel';
};

export interface RegistroAgente {
  toolCall(linha: LinhaToolCall): void;
  resumo(linha: LinhaResumo): void;
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMITE_RESULTADO = 500;

// Trunca o resultado de uma tool em 500 caracteres para o log (seção 6.8).
export function truncarResultado(texto: string): string {
  return texto.length > LIMITE_RESULTADO ? texto.slice(0, LIMITE_RESULTADO) : texto;
}

type OpcoesRegistro = {
  // Padrão: logs/agent.log na raiz do repositório.
  arquivo?: string;
  // Padrão: console.log.
  saida?: (linha: string) => void;
  agora?: () => Date;
};

const ARQUIVO_PADRAO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../logs/agent.log');

// Cada linha vai para o arquivo e para o stdout, em JSON. Falha ao gravar o arquivo não derruba a requisição.
export function criarRegistroAgente(opcoes: OpcoesRegistro = {}): RegistroAgente {
  const arquivo = opcoes.arquivo ?? ARQUIVO_PADRAO;
  const saida = opcoes.saida ?? ((linha: string) => console.log(linha));
  const agora = opcoes.agora ?? (() => new Date());

  function escrever(dados: object): void {
    const linha = JSON.stringify({ ts: agora().toISOString(), ...dados });
    saida(linha);
    try {
      fs.mkdirSync(path.dirname(arquivo), { recursive: true });
      fs.appendFileSync(arquivo, `${linha}\n`);
    } catch (erro) {
      console.error('não foi possível gravar o log do agente:', erro instanceof Error ? erro.message : String(erro));
    }
  }

  return {
    toolCall: (linha) => escrever(linha),
    resumo: (linha) => escrever(linha),
  };
}
