import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const BUILD_CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
];

function productionCspMetaPlugin(): Plugin {
  let isBuild = false;
  return {
    name: 'production-csp-meta',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    transformIndexHtml(html) {
      if (!isBuild) return html;
      const directives = process.env.TAURI_ENV_PLATFORM
        ? BUILD_CSP_DIRECTIVES
        : [...BUILD_CSP_DIRECTIVES, 'upgrade-insecure-requests'];
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${directives.join('; ')}" />`,
      );
    },
  };
}

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), productionCspMetaPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
  },
});
