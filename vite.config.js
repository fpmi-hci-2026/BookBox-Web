import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { BOOKBOX_API_ORIGIN = 'http://127.0.0.1:3000' } = loadEnv(mode, process.cwd(), 'BOOKBOX_API_ORIGIN');
  return {
    server: {
      proxy: { '/v1': { target: BOOKBOX_API_ORIGIN, changeOrigin: true } },
    },
  };
});
