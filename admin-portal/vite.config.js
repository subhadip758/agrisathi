import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3001,
    proxy: {
      '/api': {
        target: 'https://agrisathi-v3-backend-production.up.railway.app',
        changeOrigin: true,
      },
    },
  },
});
