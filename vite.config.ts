import { defineConfig } from 'vite';

// Relativ bas så att spelet fungerar under https://<user>.github.io/<repo>/
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
