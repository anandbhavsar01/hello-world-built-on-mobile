import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode single` packs the whole app into one HTML file for sharing a preview.
export default defineConfig(({ mode }) => ({
  base: './',
  server: { proxy: { '/api': 'http://localhost:8787' } },
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react()],
  build: mode === 'single' ? { outDir: 'dist-single', copyPublicDir: false } : {},
}));
