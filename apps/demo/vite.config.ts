import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@helixgrid/core': r('../../packages/core/src/index.ts'),
      '@helixgrid/react/styles.css': r('../../packages/react/src/styles.css'),
      '@helixgrid/react': r('../../packages/react/src/index.ts'),
    },
  },
  server: { port: 5199 },
});
