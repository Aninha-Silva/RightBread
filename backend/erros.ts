import type { ErrorRequestHandler, RequestHandler } from 'express';

// Formato de erro da seção 7.3 de docs/regras-do-produto.md.
export type CodigoErro = 'validacao' | 'historico_insuficiente' | 'nao_encontrado' | 'servico_indisponivel';

const STATUS: Record<CodigoErro, number> = {
  validacao: 422,
  historico_insuficiente: 422,
  nao_encontrado: 404,
  servico_indisponivel: 503,
};

export class ErroApi extends Error {
  constructor(
    readonly codigo: CodigoErro,
    mensagem: string,
    readonly campos?: Record<string, string>,
  ) {
    super(mensagem);
  }
}

export const rotaNaoEncontrada: RequestHandler = (_req, res) => {
  res.status(404).json({ erro: { codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' } });
};

// O Express só reconhece um handler de erro com 4 parâmetros, mesmo que `_next` não seja usado.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const tratarErros: ErrorRequestHandler = (erro, _req, res, _next) => {
  if (erro instanceof ErroApi) {
    res.status(STATUS[erro.codigo]).json({
      erro: { codigo: erro.codigo, mensagem: erro.message, ...(erro.campos ? { campos: erro.campos } : {}) },
    });
    return;
  }

  // Erros do parser de corpo (body-parser) trazem `type`.
  const tipo = (erro as { type?: string }).type;
  if (tipo === 'entity.too.large') {
    res.status(422).json({ erro: { codigo: 'validacao', mensagem: 'O corpo da requisição passa do limite de 100 KB.' } });
    return;
  }
  if (tipo === 'entity.parse.failed') {
    res.status(422).json({ erro: { codigo: 'validacao', mensagem: 'O corpo da requisição não é um JSON válido.' } });
    return;
  }

  // Qualquer outra falha (ex.: banco fora do ar): registra só a mensagem e responde de forma controlada.
  console.error('erro inesperado:', erro instanceof Error ? erro.message : String(erro));
  res.status(503).json({
    erro: { codigo: 'servico_indisponivel', mensagem: 'Serviço indisponível no momento. Tente novamente.' },
  });
};
