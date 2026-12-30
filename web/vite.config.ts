import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@tensorflow/')) return 'tfjs';
          if (id.includes('node_modules/@react-three/')) return 'r3f';
          if (id.includes('node_modules/three/')) return 'three';
        },
      },
    },
  },
});
