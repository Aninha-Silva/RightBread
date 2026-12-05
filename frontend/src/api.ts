// O frontend chama só a API da própria origem (sem CORS, sem chaves).

export class ErroDeApi extends Error {
  constructor(
    mensagem: string,
    readonly campos: Record<string, string> = {},
  ) {
    super(mensagem);
  }
}

export type Produto = { id: number; nome: string; custo_unitario: number; preco_venda: number };

async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, init);
  } catch {
    throw new ErroDeApi('Não foi possível conectar ao servidor. Verifique sua conexão e tente de novo.');
  }
  const corpo = (await resposta.json().catch(() => null)) as {
    erro?: { mensagem?: string; campos?: Record<string, string> };
  } | null;
  if (!resposta.ok) {
    throw new ErroDeApi(corpo?.erro?.mensagem ?? 'Algo deu errado. Tente de novo.', corpo?.erro?.campos);
  }
  return corpo as T;
}

function enviarJson(corpo: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) };
}

export const api = {
  listarProdutos: () => chamar<Produto[]>('/produtos'),
  criarProduto: (produto: { nome: string; custo_unitario: number; preco_venda: number }) =>
    chamar<Produto>('/produtos', enviarJson(produto)),
  registrarVendas: (lote: { data: string; itens: { produto_id: number; quantidade: number }[] }) =>
    chamar<{ data: string; total_itens: number }>('/vendas', enviarJson(lote)),
};
