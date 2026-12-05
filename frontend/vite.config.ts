import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Em desenvolvimento o frontend fala só com a própria origem (5173); o Vite repassa
// as rotas da API ao backend na porta 3000. Em produção o backend serve o frontend.
const backend = { target: 'http://localhost:3000', changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/produtos': backend,
      '/vendas': backend,
      '/previsao': backend,
      '/previsoes': backend,
      '/health': backend,
    },
  },
});
