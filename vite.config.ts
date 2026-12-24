import { defineConfig } from 'vite';

export default defineConfig({
  // Keep production builds portable under the GitHub Pages project path.
  base: './',
  server: {
    port: 5173,
    strictPort: false,
  },
});
