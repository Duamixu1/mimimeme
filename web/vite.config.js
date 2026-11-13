import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';
import { chatApiPlugin } from './server/chat-api.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, '');
  return {
    plugins: [chatApiPlugin({ apiKey: env.ANTHROPIC_API_KEY })],
    server: { host: true },
    build: {
      target: 'es2022',
      rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html') } },
    },
  };
});
