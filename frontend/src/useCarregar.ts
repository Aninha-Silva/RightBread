import { useCallback, useEffect, useState } from 'react';
import { api, type Produto } from './api';

export type EstadoProdutos =
  | { situacao: 'carregando' }
  | { situacao: 'erro'; mensagem: string }
  | { situacao: 'pronto'; produtos: Produto[] };

// Carrega o catálogo, com estados de carregamento e erro e a opção de tentar de novo.
export function useProdutos(): { estado: EstadoProdutos; recarregar: () => void } {
  const [estado, setEstado] = useState<EstadoProdutos>({ situacao: 'carregando' });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    api
      .listarProdutos()
      .then((produtos) => ativo && setEstado({ situacao: 'pronto', produtos }))
      .catch((erro: Error) => ativo && setEstado({ situacao: 'erro', mensagem: erro.message }));
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  const recarregar = useCallback(() => {
    setEstado({ situacao: 'carregando' });
    setTentativa((n) => n + 1);
  }, []);

  return { estado, recarregar };
}
