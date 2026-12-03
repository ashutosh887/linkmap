import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { measuredInline } from './build/measuredInline';
import { prerender } from './build/prerender';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  base: '/',
  plugins: [measuredInline(), react(), tailwindcss(), prerender()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { fs: { allow: [repoRoot] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 560 },
});
