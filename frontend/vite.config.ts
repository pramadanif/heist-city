import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// COOP/COEP enable multithreaded WASM for the Zama SDK.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** The same /api/topup as on Vercel, for `npm run dev` (FUEL_KEY from the shell environment, see .env.example). */
const devTopUp = (): Plugin => ({
  name: 'dev-topup',
  configureServer(server) {
    server.middlewares.use('/api/topup', (req, res) => {
      let raw = '';
      req.on('data', c => { raw += c; });
      req.on('end', async () => {
        const { topUp } = await server.ssrLoadModule('/server/topup.ts');
        let address: unknown;
        try { address = JSON.parse(raw).address; } catch { /* bad body */ }
        try {
          const out = await topUp(address, req.socket.remoteAddress ?? '');
          res.statusCode = out.status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(out.body));
        } catch { res.statusCode = 502; res.end('{"error":"Could not reach Sepolia. Try again."}'); }
      });
    });
  },
});

/** The share card needs absolute URLs to the public site (no trailing slash). */
const siteUrl = (): Plugin => ({
  name: 'site-url',
  // VITE_SITE_URL if set, else the production address Vercel gives every build, else this game's own
  transformIndexHtml: html => html.replaceAll('__SITE_URL__', (process.env.VITE_SITE_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
    || 'https://heist-city-six.vercel.app').replace(/\/$/, '')),
});

export default defineConfig({
  plugins: [react(), devTopUp(), siteUrl()],
  server: { headers: isolation },
  preview: { headers: isolation },
  // the relayer SDK loads its WASM and worker next to itself with import.meta.url
  optimizeDeps: { exclude: ['@zama-fhe/sdk', '@fhevm/sdk'] },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1600, target: 'es2022' },
});
