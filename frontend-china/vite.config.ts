import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Use import.meta.env instead of process.env for better browser compatibility, especially Safari
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { esbuildOptions: { target: 'es2020' },
    exclude: [
      '@neo4j-nvl/base',
      '@neo4j-nvl/react'
    ],
    include: [
      // 关键：强制 Vite 预构建这个 CJS 模块，生成正确的 default 导出
      'cytoscape-cose-bilkent',
      'bin-pack',
      '@neo4j-bloom/dagre',
      'graphlib',``
      '@segment/facade',
      'lodash',
      'concaveman'
    ]
    },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash][extname]',
      },
    },
  },
});
