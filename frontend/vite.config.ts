import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// COOP/COEP enable multithreaded WASM for the Zama SDK once the real client is wired in.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  server: { headers: isolation },
  preview: { headers: isolation },
  build: { chunkSizeWarningLimit: 1600 },
});
