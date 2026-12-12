import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const target = `http://127.0.0.1:${process.env.SEMIVRA_PORT ?? 4317}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': { target, changeOrigin: true }, '/socket.io': { target, ws: true, changeOrigin: true } },
  },
  build: { outDir: 'dist', sourcemap: false },
});
