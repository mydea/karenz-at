import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Load env vars (SENTRY_* are build-time secrets, so no VITE_ prefix — they
  // must never end up in the client bundle).
  const env = loadEnv(mode, '.', '');
  const uploadSourceMaps = Boolean(env.SENTRY_AUTH_TOKEN);

  return {
    plugins: [
      react(),
      // Uploads source maps to Sentry so minified stack traces get resolved
      // back to the original source. Only runs when SENTRY_AUTH_TOKEN is set
      // (i.e. CI / release builds), so local builds are unaffected.
      uploadSourceMaps &&
        sentryVitePlugin({
          org: env.SENTRY_ORG,
          project: env.SENTRY_PROJECT,
          authToken: env.SENTRY_AUTH_TOKEN,
          // Delete the .map files from the build output after uploading so
          // they are not served publicly.
          sourcemaps: {
            filesToDeleteAfterUpload: ['./dist/**/*.map'],
          },
        }),
    ],
    resolve: {
      alias: {
        '@': '/src',
      },
    },
    build: {
      // Generate source maps only when uploading to Sentry. 'hidden' emits the
      // .map files (for the plugin to upload) without adding a sourceMappingURL
      // comment to the bundle, so browsers never try to fetch the maps — which
      // the plugin deletes from dist after upload anyway.
      sourcemap: uploadSourceMaps ? 'hidden' : false,
    },
  };
});
