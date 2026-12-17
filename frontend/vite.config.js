import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/ws': { target: 'ws://localhost:4000', ws: true },
    },
    // Hostnames only (no scheme): Vite compares these against the Host header.
    allowedHosts: ['livex.hedefbalaken.com'],
  },
});
