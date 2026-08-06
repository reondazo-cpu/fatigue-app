import { defineConfig } from 'vite';

export default defineConfig({
  base: '/fatigue-app/',
  build: {
    rollupOptions: {
      input: { main: 'index.html', sw: 'src/sw.ts' },
      output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  test: { globals: true, environment: 'node' },
});
