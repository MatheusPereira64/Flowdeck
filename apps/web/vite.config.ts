import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // xfwd: a API sabe o IP real de quem acessa pela rede (celular) e exige a senha
    proxy: { '/api': { target: 'http://127.0.0.1:3333', xfwd: true } },
  },
  build: { chunkSizeWarningLimit: 2500 },
  define: { 'process.env.IS_PREACT': JSON.stringify('false') },
});
