import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base ensures assets resolve cleanly on GitHub Pages
// (both https://<user>.github.io/<repo>/ and custom domains).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
});
