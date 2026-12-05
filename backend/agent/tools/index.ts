import { consultarHistoricoTool } from './consultar_historico';
import { salvarPrevisaoTool } from './salvar_previsao';
import { definicaoParaLlm, type Tool } from './tipos';

// O agente só tem estas 2 tools (seção 6.7): nenhuma apaga ou altera dados existentes.
export const TOOLS: Tool[] = [consultarHistoricoTool, salvarPrevisaoTool];

export const DEFINICOES_LLM = TOOLS.map(definicaoParaLlm);
