import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const portal = (process.env.VITE_PORTAL || '').trim().toLowerCase();
  const rawAdsenseId = (process.env.VITE_ADSENSE_CLIENT_ID || '').trim();
  const adsenseClientId = /^ca-pub-[0-9]{8,22}$/i.test(rawAdsenseId) ? rawAdsenseId : '';
  const adsenseTestAttr =
    (process.env.VITE_ADSENSE_TEST_MODE || '').trim().toLowerCase() === 'true'
      ? ' data-adbreak-test="on"'
      : '';
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-portal-sdk',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            let sdkTag = '';
            if (portal === 'crazygames') {
              sdkTag = '    <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n';
            } else if (portal === 'bountyboard') {
              sdkTag = '    <script src="https://www.bountyboard.gg/arcade-sdk/v1.js"></script>\n';
            } else if (portal === 'y8') {
              sdkTag = '    <script src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js" async></script>\n';
            } else if (portal === 'gamepix') {
              sdkTag = '    <script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js"></script>\n';
            } else if (portal === 'yandex') {
              sdkTag = '    <script src="/sdk.js"></script>\n';
            } else if (adsenseClientId) {
              sdkTag =
                `    <script async${adsenseTestAttr} data-ad-frequency-hint="45s" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseClientId}" crossorigin="anonymous"></script>\n` +
                `    <script>window.adsbygoogle=window.adsbygoogle||[];var adBreak=adConfig=function(o){adsbygoogle.push(o);};</script>\n`;
            }
            if (!sdkTag) return html;
            return html.replace('</head>', `${sdkTag}  </head>`);
          },
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'inline-singlefile-build',
        apply: 'build',
        enforce: 'post',
        generateBundle(_options, bundle) {
          const htmlAsset = bundle['index.html'];
          if (!htmlAsset || htmlAsset.type !== 'asset' || typeof htmlAsset.source !== 'string') {
            return;
          }
          let html = htmlAsset.source;
          for (const [fileName, chunk] of Object.entries(bundle)) {
            if (chunk.type === 'asset' && fileName.endsWith('.css')) {
              const cssText = typeof chunk.source === 'string' ? chunk.source : new TextDecoder().decode(chunk.source);
              const linkRegex = new RegExp(`<link[^>]*href=["'](?:\\.?\\/)?${fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`, 'i');
              html = html.replace(linkRegex, () => `<style>${cssText}</style>`);
              delete bundle[fileName];
            } else if (chunk.type === 'chunk' && fileName.endsWith('.js')) {
              const scriptRegex = new RegExp(`<script[^>]*src=["'](?:\\.?\\/)?${fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*></script>`, 'i');
              html = html.replace(scriptRegex, () => `<script type="module">${chunk.code}</script>`);
              delete bundle[fileName];
            }
          }
          htmlAsset.source = html;
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
