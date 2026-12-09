import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { ErroApi } from '../erros';
import { idPrevisaoSchema, validar } from '../validacao';

// RN11: a previsão nasce `pendente`; aprovar muda para `aprovado`. Aprovar de novo responde 200 sem alterar nada,
// id inexistente responde 404, e aprovar não dispara nenhuma outra ação.
export function rotasPrevisoes(pool: pg.Pool): Router {
  const rotas = Router();

  rotas.patch('/previsoes/:id/aprovar', async (req, res) => {
    const { id } = validar(z.object({ id: idPrevisaoSchema }), req.params);

    // Só a previsão pendente é atualizada; a já aprovada fica intocada.
    await pool.query("update previsoes set status = 'aprovado' where id = $1 and status = 'pendente'", [id]);
    const { rows } = await pool.query<{ id: number; status: string }>('select id, status from previsoes where id = $1', [id]);
    const previsao = rows[0];
    if (!previsao) throw new ErroApi('nao_encontrado', 'Previsão não encontrada.');

    res.json({ previsao_id: previsao.id, status: previsao.status });
  });

  return rotas;
}
