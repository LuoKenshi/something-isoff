import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    devvit({
      client: {
        build: {
          chunkSizeWarningLimit: 2000,
          sourcemap: process.env['SIO_SKIP_CLIENT_MAPS'] !== '1',
        },
      },
    }),
  ],
});
