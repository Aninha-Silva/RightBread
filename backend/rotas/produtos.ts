import { Router } from 'express';
import type pg from 'pg';
import { ErroApi } from '../erros';
import { produtoSchema, validar } from '../validacao';

type LinhaProduto = { id: number; nome: string; custo_unitario: string; preco_venda: string };

// numeric(8,2) volta do pg como texto; a API entrega número.
function paraApi(l: LinhaProduto) {
  return { id: l.id, nome: l.nome, custo_unitario: Number(l.custo_unitario), preco_venda: Number(l.preco_venda) };
}

export function rotasProdutos(pool: pg.Pool): Router {
  const rotas = Router();

  rotas.get('/produtos', async (_req, res) => {
    const { rows } = await pool.query<LinhaProduto>(
      'select id, nome, custo_unitario, preco_venda from produtos order by lower(nome), id',
    );
    res.json(rows.map(paraApi));
  });

  rotas.post('/produtos', async (req, res) => {
    const produto = validar(produtoSchema, req.body);
    try {
      const { rows } = await pool.query<LinhaProduto>(
        `insert into produtos (nome, custo_unitario, preco_venda) values ($1, $2, $3)
         returning id, nome, custo_unitario, preco_venda`,
        [produto.nome, produto.custo_unitario, produto.preco_venda],
      );
      res.status(201).json(paraApi(rows[0]!));
    } catch (erro) {
      const violacao = erro as { code?: string; constraint?: string };
      if (violacao.code === '23505' && violacao.constraint === 'produtos_nome_uq') {
        const mensagem = 'Já existe um produto com esse nome.';
        throw new ErroApi('validacao', mensagem, { nome: mensagem });
      }
      throw erro;
    }
  });

  return rotas;
}
