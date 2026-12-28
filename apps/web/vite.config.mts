import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwind()],
  // Confirmations are a page of their own, which the workbench cannot reach.
  build: { rolldownOptions: { input: ['index.html', 'confirm.html', 'diagram.html', 'visual.html', 'app.html', 'pointer.html'] } },
});
