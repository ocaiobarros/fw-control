import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server bound to loopback only. The API is FastAPI on 127.0.0.1:8744 (never exposed).
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8744',
        changeOrigin: false,
        secure: false,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
  },
});
