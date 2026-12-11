import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, basename } from 'node:path';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const visionDir = resolve(require.resolve('@mediapipe/tasks-vision'), '..');
const model = resolve(__dirname, 'public/models/hand_landmarker.task');
const installedVisionVersion = JSON.parse(readFileSync(resolve(visionDir, 'package.json'), 'utf8')).version;
if (installedVisionVersion !== '0.10.35') {
  throw new Error(`Expected MediaPipe 0.10.35, found ${installedVisionVersion}; update the versioned asset path and staging script together.`);
}

export default defineConfig({
  // The large model is served by the VPS in production, not packaged for Vercel.
  publicDir: false,
  plugins: [react(), {
    name: 'local-mediapipe-assets',
    configureServer(server) {
      server.middlewares.use('/mediapipe/0.10.35', (req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        let file: string | undefined;
        if (path === '/hand_landmarker.task') file = model;
        else if (/^\/wasm\/vision_wasm_(internal|module_internal|nosimd_internal)\.(js|wasm)$/.test(path)) {
          file = resolve(visionDir, 'wasm', basename(path));
        }
        if (!file || !existsSync(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
  }],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
      '/ws': { target: 'ws://localhost:8000', ws: true, changeOrigin: true },
      '/healthz': { target: 'http://localhost:8000', changeOrigin: true },
      '/readyz': { target: 'http://localhost:8000', changeOrigin: true },
    },
  },
});
