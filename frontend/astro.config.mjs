import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    build: {
      chunkSizeWarningLimit: 750,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/three/')) return 'vendor-three';
            if (id.includes('node_modules/motion/')) return 'vendor-motion';
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/lucide-react/')
            ) {
              return 'vendor-ui';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      allowedHosts: true,
      proxy: {
        '/api': 'http://127.0.0.1:3000',
      },
    },
  },
});
