import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // Use relative paths for built assets
  server: {
    port: 5173,
    open: true
  }
});
