import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.VITE_APP_PORT) || 5177;
  const backendTarget = (env.VITE_API_BASE_URL || '').trim() || 'http://localhost:8080';
  const wsTarget = backendTarget.replace(/^http/, 'ws');

  const securityHeaders = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(self)',
  };

  return {
    plugins: [react()],
    server: {
      host: true,
      port,
      strictPort: true,
      headers: securityHeaders,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
        },
        '/uploads': {
          target: backendTarget,
          changeOrigin: true,
        },
        '/ws': {
          target: wsTarget,
          ws: true,
        },
      },
    },
    preview: {
      port,
      headers: securityHeaders,
    },
  };
});
