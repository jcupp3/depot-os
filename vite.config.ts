import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: { modulePreload: false, assetsInlineLimit: 100000000, cssCodeSplit: false },
  // Playwright owns e2e/; Vitest runs everything else.
  test: { exclude: [...configDefaults.exclude, 'e2e/**', 'dist-server/**'] },
});
