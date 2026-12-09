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

    // Um único update atômico: o 200 só sai se a linha foi de fato marcada como aprovada neste comando.
    // Sem condição de status, duas aprovações simultâneas da mesma previsão respondem 200 (a segunda espera o lock
    // da primeira e reaplica o mesmo valor), e a já aprovada mantém os mesmos dados (RN11). Id ausente vira 404.
    let previsao: { id: number } | undefined;
    try {
      const { rows } = await pool.query<{ id: number }>("update previsoes set status = 'aprovado' where id = $1 returning id", [id]);
      previsao = rows[0];
    } catch (erro) {
      // C11: falha de banco ao gravar vira 503 com a mensagem controlada, e o processo segue atendendo.
      console.error('falha ao aprovar a previsão:', erro instanceof Error ? erro.message : String(erro));
      throw new ErroApi('servico_indisponivel', MENSAGEM_ERRO_INFRA);
    }
    if (!previsao) throw new ErroApi('nao_encontrado', 'Previsão não encontrada.');

    res.json({ previsao_id: previsao.id, status: 'aprovado' });
  });

  return rotas;
}
