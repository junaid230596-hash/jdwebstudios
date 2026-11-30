import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5175, proxy: { '/api': 'http://localhost:4000' } },
  preview: { port: 4175, proxy: { '/api': 'http://localhost:4000' } },
});
