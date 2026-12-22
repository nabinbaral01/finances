import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Use the shared accounting core from source: the browser previews with the exact same maths as the server.
    alias: { '@pa/core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)) },
  },
  // /jinsi: Jinsi Khata (apps/jinsi, next dev on 3001), on the same address so the login cookie is shared.
  server: { port: 5173, proxy: { '/api': process.env.API_URL ?? 'http://localhost:3000', '/jinsi': { target: process.env.JINSI_URL ?? 'http://localhost:3001', ws: true } } },
  build: { outDir: 'dist', sourcemap: false },
});
