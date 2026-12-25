import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // content/private/ はアプリに取り込まない。問題データは実行時に端末へ読み込む。
  server: { fs: { deny: ['content/private/**'] } },
});
