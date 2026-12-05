import express from 'express';
import type pg from 'pg';
import type { LlmClient } from './agent/llm/tipos';
import type { RegistroAgente } from './agent/log';
import { rotaNaoEncontrada, tratarErros } from './erros';
import { rotasProdutos } from './rotas/produtos';
import { rotasVendas } from './rotas/vendas';

export type OpcoesApp = {
  // Relógio injetável para testar datas (RN12); o padrão é o relógio real.
  agora?: () => Date;
  // Pasta do frontend gerado; se informada, é servida na mesma origem (deploy único, sem CORS).
  pastaFrontend?: string;
  // Fábrica do cliente de LLM, chamada uma vez por execução do agente (o reserva vale só até o fim dela).
  criarLlm?: () => LlmClient;
  // Destino do log do agente (seção 6.8).
  registro?: RegistroAgente;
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
