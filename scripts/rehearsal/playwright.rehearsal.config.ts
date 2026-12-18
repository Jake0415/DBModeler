// 복구 리허설 7단계 — 역할별 점검(로그인 · 첫 화면)을 **복원한 서버**(HTTPS 입구)에 돌리는 설정(T-P1-15b · T-P6-703).
// npm run rehearsal:restore가 REHEARSAL_BASE_URL(https://127.0.0.1:<게시 포트>)을 넣어 부른다. 개발 서버(webServer)를 띄우지 않는다.
// 시험 계정 로그인은 e2e/fixtures/account-auth(T-P1-11 storageState와 같은 로그인 · 저장)를 그대로 쓴다.
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.REHEARSAL_BASE_URL;
if (!baseURL) throw new Error('REHEARSAL_BASE_URL(복원한 서버의 HTTPS 주소)이 필요합니다 — npm run rehearsal:restore가 넣는다');

export default defineConfig({
  testDir: '.',
  testMatch: 'role-smoke.rehearsal.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  outputDir: '../../test-results/rehearsal',
  // 시험 자체 서명 인증서(리허설 전용) — 인증서 검사는 이 설정에서만 끈다
  use: { baseURL, ignoreHTTPSErrors: true, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
