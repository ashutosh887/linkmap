import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { measuredInline } from './build/measuredInline';
import { prerender } from './build/prerender';
import { depthCheck } from './build/depthCheck';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  base: '/',
  plugins: [depthCheck(fileURLToPath(new URL('../queries', import.meta.url))), measuredInline(), react(), tailwindcss(), prerender()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { fs: { allow: [repoRoot] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 560 },
});
