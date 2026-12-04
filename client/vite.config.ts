import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // Read PORT from the root .env so the dev proxy always points at the API server.
  // (Only PORT is used here — no secret ever reaches the client bundle.)
  const env = loadEnv(mode, '..', '');
  const apiPort = env.PORT || '4000';

  return {
    plugins: [react(), tailwindcss()],
    build: { chunkSizeWarningLimit: 800 },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      port: 5173,
      proxy: { '/api': `http://localhost:${apiPort}` },
    },
  };
});
