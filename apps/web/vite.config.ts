// apps/web 개발 서버 · 빌드 (T-P1-07)
// - 포트: 루트 .env의 WEB_PORT(없으면 5173) · API는 API_PORT(없으면 3000)
// - /api 프록시: changeOrigin을 켜지 않는다 — Host 머리가 웹 주소(localhost:WEB_PORT)로 그대로 가서 브라우저가 보낸
//   Origin과 같은 host가 된다. API 가드(쓰기 요청은 Origin host = Host)를 그대로 통과하고, 세션 쿠키도 같은 출처로 붙는다.
// - /collab 프록시(T-P2-406w): 공동 편집 WebSocket → apps/collab(COLLAB_PORT, 없으면 4320). 같은 이유로 changeOrigin을 켜지 않는다
//   (collab은 Origin host = Host가 아니면 업그레이드를 403으로 거절 — apps/collab/src/auth/origin.ts). 운영은 nginx location /collab.
// - 판 정보 · 기관명(T-P1-26, D-027): define __NEODB_BUILD__ — 읽기는 src/lib/buildInfo.ts 한 곳.
//   버전 = 루트 package.json version, 빌드 = NEODB_BUILD_ID → git 짧은 해시 → 'dev', 환경 = VITE_NEODB_ENV, 기관명 = VITE_NEODB_ORG_NAME
//   (빈 값이면 buildInfo.ts 기본값 — 환경 ‘개발’ · 기관명 ‘한국데이터진흥원’). 환경 변수는 프로세스 환경 → 루트 .env 순.
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const root = fileURLToPath(new URL('../..', import.meta.url));

function gitShortHash() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const webPort = Number(env.WEB_PORT ?? 5173);
  const apiPort = Number(env.API_PORT ?? 3000);
  const collabPort = Number(env.COLLAB_PORT ?? 4320);
  const proxy = {
    '/api': { target: `http://localhost:${apiPort}`, changeOrigin: false },
    '/collab': { target: `ws://localhost:${collabPort}`, ws: true, changeOrigin: false },
  };
  const version = JSON.parse(readFileSync(`${root}/package.json`, 'utf-8')).version ?? '';
  const build = {
    product: 'NeoDB',
    version,
    build: env.NEODB_BUILD_ID || gitShortHash() || 'dev',
    env: env.VITE_NEODB_ENV ?? '',
    org: env.VITE_NEODB_ORG_NAME ?? '',
  };
  return {
    plugins: [react()],
    define: { __NEODB_BUILD__: JSON.stringify(build) },
    server: {
      port: webPort,
      strictPort: true,
      proxy,
    },
    preview: { port: webPort, strictPort: true, proxy },
    build: { outDir: 'dist', sourcemap: true },
  };
});
