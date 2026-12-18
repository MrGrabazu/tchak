import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Settings recommended by Tauri: fixed port, don't clear the console.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'es2022',
    sourcemap: true,
    // The score view chunk holds VexFlow and its embedded music font (~1 MB). It is loaded
    // from disk by the desktop app, only when the score is first shown.
    chunkSizeWarningLimit: 1100,
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
