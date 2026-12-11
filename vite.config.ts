import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    'import.meta.env.VITE_DEMO_MODE': JSON.stringify(
      mode === 'demo' || process.env.VITE_DEMO_MODE === 'true' ? 'true' : 'false'
    ),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
}));

