import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const isGitHubPages = process.env.GITHUB_ACTIONS === 'true';

export default defineConfig({
  // GitHub Pages 项目站点位于 https://<user>.github.io/<repo>/，资源必须带前缀
  base: isGitHubPages ? '/chemlab-3d/' : '/',
  plugins: [react()],
  server: { port: 5173, host: '127.0.0.1' },
  build: { target: 'es2020', chunkSizeWarningLimit: 1600 },
});
