import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/main/preload.ts', formats: ['cjs'], fileName: () => 'preload.js' },
    outDir: 'dist/compiled/src/main',
    emptyOutDir: false,
    rolldownOptions: { external: ['electron'] },
  },
});
