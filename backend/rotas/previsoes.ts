import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { MENSAGEM_ERRO_INFRA } from '../agent/loop';
import { ErroApi } from '../erros';
import { idPrevisaoSchema, validar } from '../validacao';

// RN11: a previsão nasce `pendente`; aprovar muda para `aprovado`. Aprovar de novo responde 200 sem alterar nada,
// id inexistente responde 404, e aprovar não dispara nenhuma outra ação.
export function rotasPrevisoes(pool: pg.Pool): Router {
  const rotas = Router();

  rotas.patch('/previsoes/:id/aprovar', async (req, res) => {
    const { id } = validar(z.object({ id: idPrevisaoSchema }), req.params);

    // Transação com a linha travada (`for update`):
    // - pendente: vira aprovado;
    // - já aprovada: nada é escrito (RN11), a linha não ganha nova versão;
    // - aprovações simultâneas: a segunda espera a trava da primeira, lê a linha já aprovada e também responde 200;
    // - id ausente: 404.
    let encontrada: boolean;
    const client = await pool.connect().catch((erro: unknown) => {
      console.error('falha ao aprovar a previsão:', erro instanceof Error ? erro.message : String(erro));
      throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    });
    try {
      await client.query('begin');
      const { rows } = await client.query<{ status: string }>('select status from previsoes where id = $1 for update', [id]);
      encontrada = rows.length > 0;
      if (rows[0]?.status === 'pendente') await client.query("update previsoes set status = 'aprovado' where id = $1", [id]);
      await client.query('commit');
    } catch (erro) {
      await client.query('rollback').catch(() => undefined);
      // C11: falha de banco ao gravar vira 503 com a mensagem controlada, e o processo segue atendendo.
      console.error('falha ao aprovar a previsão:', erro instanceof Error ? erro.message : String(erro));
      throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    } finally {
      client.release();
    }
    if (!encontrada) throw new ErroApi('nao_encontrado', 'Previsão não encontrada.');

    res.json({ previsao_id: id, status: 'aprovado' });
  });

  return rotas;
}
