import express from 'express';
import type pg from 'pg';
import { rotaNaoEncontrada, tratarErros } from './erros';
import { rotasProdutos } from './rotas/produtos';
import { rotasVendas } from './rotas/vendas';

export type OpcoesApp = {
  // Relógio injetável para testar datas (RN12); o padrão é o relógio real.
  agora?: () => Date;
  // Pasta do frontend gerado; se informada, é servida na mesma origem (deploy único, sem CORS).
  pastaFrontend?: string;
};

export function criarApp(pool: pg.Pool, opcoes: OpcoesApp = {}): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' })); // seção 7.4
  app.use(rotasProdutos(pool));
  app.use(rotasVendas(pool, opcoes.agora ?? (() => new Date())));
  if (opcoes.pastaFrontend) app.use(express.static(opcoes.pastaFrontend));
  app.use(rotaNaoEncontrada);
  app.use(tratarErros);
  return app;
}
