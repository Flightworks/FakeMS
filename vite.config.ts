import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function offlineWorker(): Plugin {
  const icons = ['icon-192.png', 'icon-512.png'];
  let base: string;
  return {
    name: 'fakems-offline-worker',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const worker = readFileSync(new URL('./build/offline-worker.js', import.meta.url), 'utf8');
        const template = JSON.parse(readFileSync(new URL('./build/manifest.json', import.meta.url), 'utf8'));
        const manifest = JSON.stringify({ ...template, id: base, start_url: base, scope: base });
        const digest = createHash('sha256').update(worker).update(manifest);
        for (const asset of icons) {
          digest.update(asset).update(readFileSync(new URL(`./public/${asset}`, import.meta.url)));
        }
        const files = Object.keys(bundle).sort();
        for (const file of files) {
          const output = bundle[file];
          digest.update(file).update(output.type === 'chunk' ? output.code : output.source);
        }
        const assets = [...files, ...icons, 'manifest.json'];
        const version = digest.digest('hex').slice(0, 16);
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: manifest });
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `const PRECACHE_ASSETS = ${JSON.stringify(assets)};\nconst SHELL_VERSION = ${JSON.stringify(version)};\n${worker}`,
        });
      },
    },
  };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      base: '/FakeMS/',
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react(), offlineWorker()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
