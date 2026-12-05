import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarApp } from './app';
import { criarPool, lerDatabaseUrl } from './db/pool';

const pool = criarPool(lerDatabaseUrl());

// Em produção o backend serve o frontend gerado, se ele existir.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend/dist');
const app = criarApp(pool, { pastaFrontend: fs.existsSync(dist) ? dist : undefined });

const porta = Number(process.env.PORT) || 3000;
app.listen(porta, () => console.log(`backend na porta ${porta}`));
