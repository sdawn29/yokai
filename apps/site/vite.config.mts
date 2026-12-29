import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwind()],
  // The build fills this in. The dev server shows the page as it is when no release could be read.
  define: { __RELEASE__: 'null' },
});
