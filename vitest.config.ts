import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@helixgrid/core': r('./packages/core/src/index.ts'),
      '@helixgrid/dom': r('./packages/dom/src/index.ts'),
      '@helixgrid/angular-native': r('./packages/angular-native/src/index.ts'),
      '@helixgrid/vue-native': r('./packages/vue-native/src/index.ts'),
      '@helixgrid/react': r('./packages/react/src/index.ts'),
      '@helixgrid/vue': r('./packages/vue/src/index.ts'),
      '@helixgrid/angular': r('./packages/angular/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.{ts,tsx}', 'dotnet/test/*.test.js'],
    environment: 'node',
    benchmark: { include: ['packages/*/bench/**/*.bench.ts'] },
  },
});
