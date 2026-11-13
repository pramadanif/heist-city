import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// COOP/COEP enable multithreaded WASM for the Zama SDK.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** The same /api/fund as on Vercel, for `npm run dev` (SPONSOR_KEY from the shell environment). */
const devSponsor = (): Plugin => ({
  name: 'dev-sponsor',
  configureServer(server) {
    server.middlewares.use('/api/fund', (req, res) => {
      let raw = '';
      req.on('data', c => { raw += c; });
      req.on('end', async () => {
        const { sponsor } = await server.ssrLoadModule('/server/sponsor.ts');
        let address: unknown;
        try { address = JSON.parse(raw).address; } catch { /* bad body */ }
        try {
          const out = await sponsor(address, req.socket.remoteAddress ?? '');
          res.statusCode = out.status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(out.body));
        } catch { res.statusCode = 502; res.end('{"error":"Could not reach Sepolia. Try again."}'); }
      });
    });
  },
});

export default defineConfig({
  plugins: [react(), devSponsor()],
  server: { headers: isolation },
  preview: { headers: isolation },
  // the relayer SDK loads its WASM and worker next to itself with import.meta.url
  optimizeDeps: { exclude: ['@zama-fhe/relayer-sdk'] },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1600, target: 'es2022' },
});
