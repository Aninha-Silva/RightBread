import { migrar } from '../backend/db/migrate';
import { poolDeTeste } from './helpers/banco';

// Garante o schema no banco de teste antes de qualquer teste (migração idempotente).
export default async function setup(): Promise<void> {
  const pool = poolDeTeste();
  try {
    await migrar(pool);
  } finally {
    await pool.end();
  }
}
