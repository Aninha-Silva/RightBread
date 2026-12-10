// O frontend chama só a API da própria origem (sem CORS, sem chaves).

export class ErroDeApi extends Error {
  constructor(
    mensagem: string,
    readonly campos: Record<string, string> = {},
    readonly codigo?: string,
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
    erro?: { mensagem?: string; campos?: Record<string, string>; codigo?: string };
  } | null;
  if (!resposta.ok) {
    throw new ErroDeApi(
      corpo?.erro?.mensagem ?? 'Algo deu errado. Tente de novo.',
      corpo?.erro?.campos,
      corpo?.erro?.codigo,
    );
  }
  return corpo as T;
}

function enviarJson(corpo: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) };
}

export type ItemBase = { produto_id: number; produto: string; base_semana: number };
export type BasePrevisao = {
  semana_alvo: string;
  dias_com_registro: number;
  historico_suficiente: boolean;
  itens: ItemBase[];
  totais: { base: number };
};

export type ItemPrevisao = {
  produto_id: number;
  produto: string;
  base_semana: number;
  quantidade_sugerida: number;
  variacao_unidades: number;
  variacao_percentual: number;
  custo_estimado: number;
  receita_potencial: number;
  justificativa: string | null;
};

export type Previsao = {
  previsao_id: number;
  semana_alvo: string;
  status: 'pendente' | 'aprovado';
  evento: { descricao: string | null; efeito: string; percentual: number | null };
  confianca_geral: 'baixa' | 'media' | 'alta' | null;
  itens: ItemPrevisao[];
  totais: {
    base: number;
    sugerido: number;
    variacao_unidades: number;
    variacao_percentual: number;
    custo_estimado: number;
    receita_potencial: number;
  };
};

export const api = {
  listarProdutos: () => chamar<Produto[]>('/produtos'),
  criarProduto: (produto: { nome: string; custo_unitario: number; preco_venda: number }) =>
    chamar<Produto>('/produtos', enviarJson(produto)),
  registrarVendas: (lote: { data: string; itens: { produto_id: number; quantidade: number }[] }) =>
    chamar<{ data: string; total_itens: number }>('/vendas', enviarJson(lote)),
  buscarBase: () => chamar<BasePrevisao>('/previsao/base'),
  gerarPrevisao: (evento: { descricao?: string; efeito?: string; percentual?: number }) =>
    chamar<Previsao>('/previsao', enviarJson({ evento })),
  aprovarPrevisao: (id: number) =>
    chamar<{ previsao_id: number; status: string }>(`/previsoes/${id}/aprovar`, { method: 'PATCH' }),
};
