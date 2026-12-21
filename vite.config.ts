import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'copy-vox-assets',
      closeBundle() {
        const src = path.resolve('assets/vox');
        const dst = path.resolve('dist/assets/vox');
        if (fs.existsSync(src)) {
          const manifest = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8')) as { assets: Array<{ path: string }> };
          fs.mkdirSync(dst, { recursive: true });
          fs.copyFileSync(path.join(src, 'manifest.json'), path.join(dst, 'manifest.json'));
          for (const asset of manifest.assets) {
            const rel = asset.path.replace(/^assets\/vox\//, '');
            const from = path.resolve(src, rel);
            if (!from.startsWith(`${src}${path.sep}`) || !fs.existsSync(from)) throw new Error(`Missing or invalid voxel source: ${asset.path}`);
            const to = path.resolve(dst, rel);
            fs.mkdirSync(path.dirname(to), { recursive: true });
            fs.copyFileSync(from, to);
          }
        }
      },
    },
  ],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
