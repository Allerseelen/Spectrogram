/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the static build works from any sub-path (GitHub Pages).
  base: './',
  build: {
    rolldownOptions: {
      // The Spectrogram Tool, and the Source-Filter Tool at source-filter/.
      input: ['index.html', 'source-filter/index.html'],
    },
  },
  worker: {
    format: 'es',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
