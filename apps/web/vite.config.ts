// apps/web 개발 서버 · 빌드 (T-P1-07)
// - 포트: 루트 .env의 WEB_PORT(없으면 5173) · API는 API_PORT(없으면 3000)
// - /api 프록시: changeOrigin을 켜지 않는다 — Host 머리가 웹 주소(localhost:WEB_PORT)로 그대로 가서 브라우저가 보낸
//   Origin과 같은 host가 된다. API 가드(쓰기 요청은 Origin host = Host)를 그대로 통과하고, 세션 쿠키도 같은 출처로 붙는다.
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const webPort = Number(env.WEB_PORT ?? 5173);
  const apiPort = Number(env.API_PORT ?? 3000);
  return {
    plugins: [react()],
    server: {
      port: webPort,
      strictPort: true,
      proxy: { '/api': { target: `http://localhost:${apiPort}`, changeOrigin: false } },
    },
    preview: { port: webPort, strictPort: true, proxy: { '/api': { target: `http://localhost:${apiPort}`, changeOrigin: false } } },
    build: { outDir: 'dist', sourcemap: true },
  };
});
