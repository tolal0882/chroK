import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative base keeps the build working from any hosting path.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'preload-map-entry',
      transformIndexHtml: {
        order: 'post',
        handler(_html, { bundle }) {
          if (!bundle) return;
          // The map is the initial view, including for guests.
          return Object.values(bundle)
            .filter((entry) => entry.type === 'chunk' && (entry.name === 'MapPage' || entry.name === 'maplibre'))
            .map((entry) => ({
              tag: 'link',
              attrs: { rel: 'modulepreload', href: './' + entry.fileName, crossorigin: true },
              injectTo: 'head',
            }));
        },
      },
    },
  ],
  build: {
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    modulePreload: {
      // Keep secondary auth screens outside the map startup path.
      resolveDependencies: (filename, deps) =>
        filename.endsWith('.html')
          ? deps.filter((dep) => !dep.includes('maplibre') && !dep.includes('MapPage') && !dep.includes('auth-screens'))
          : deps,
    },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'maplibre', test: /node_modules[\\/]maplibre-gl/ },
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)/ },
            {
              name: 'auth-screens',
              test: /src[\\/]pages[\\/]LoginPage[\\/](screens|components[\\/](Field|GoogleDialog|OtpInput|PasswordStrength|ScreenSection|Segment|StatusBanner))/,
            },
          ],
        },
      },
    },
  },
});
