import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

function offlineSingleFileTransformPlugin(): Plugin {
  const iconSvg = fs.readFileSync(path.resolve(__dirname, 'public/icon.svg'), 'utf8');
  const iconDataUri = `data:image/svg+xml;base64,${Buffer.from(iconSvg).toString('base64')}`;
  const themeInitCode = fs.readFileSync(path.resolve(__dirname, 'public/theme-init.js'), 'utf8').trim();

  return {
    name: 'offline-singlefile-html',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace('<script src="theme-init.js"></script>', `<script>${themeInitCode}</script>`)
        .replace('<link rel="icon" type="image/svg+xml" href="icon.svg" />', `<link rel="icon" type="image/svg+xml" href="${iconDataUri}" />`)
        .replace(/\s*<link rel="apple-touch-icon"[^>]*\/>/g, '')
        .replace(/\s*<link rel="manifest"[^>]*\/>/g, '');
    },
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist-singlefile');
      const indexFile = path.join(outDir, 'index.html');
      const targetFile = path.join(outDir, 'wordflow-open-offline.html');
      if (fs.existsSync(indexFile)) {
        fs.renameSync(indexFile, targetFile);
      }
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), viteSingleFile(), offlineSingleFileTransformPlugin()],
  build: {
    outDir: 'dist-singlefile',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
