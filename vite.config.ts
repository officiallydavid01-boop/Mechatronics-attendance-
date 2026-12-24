import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const port = Number(process.env.PORT ?? 3000);

// Hostnames the dev server accepts. Add PREVIEW_HOST to allow another preview hostname.
const allowedHosts = [
  'localhost',
  '127.0.0.1',
  ...(process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : []),
  'pv-6caacdcb7d26-a37l-e6c4fba6-1600-41ef-a901-9c0da767723c.freebuff.site',
];

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port,
    strictPort: true,
    allowedHosts,
  },
  preview: {
    host: '0.0.0.0',
    port,
    strictPort: true,
    allowedHosts,
  },
});
