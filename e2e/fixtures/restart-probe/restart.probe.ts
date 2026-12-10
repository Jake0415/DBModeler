// 시나리오 DB fixture 재시작 확인용 안쪽 시험 파일(T-P2-G6F40 · F-803) — e2e/fixtures/scenario-db-restart.spec.ts 가 probe.config.ts 로 돌린다.
// - 초기화 명령은 가짜: PROBE_RESET_MS 동안 기다린 뒤 PROBE_LOG 에 ‘시작 · 끝’을 적는 node 명령(실제 DB 를 건드리지 않는다).
// - 대상 DB 는 시험용 이름(PROBE_DB — 없는 DB) · 지문 읽기는 고정 값 — 잠금(advisory lock)만 실제 Postgres 에서 잡는다.
// - PROBE_HOOK_TIMEOUT_MS 가 있으면 훅 시간 제한으로 넘긴다(초기화가 그보다 오래 걸리는 경우 — 시간 초과 뒤 정리 순서 확인).
import { appendFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { databaseUrl, resetScenarioBeforeAll, urlForDb } from '../scenario-db';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 가 필요하다(scenario-db-restart.spec.ts 가 넘긴다)`);
  return v;
};
const log = env('PROBE_LOG');
const fakeReset = `const fs=require('node:fs');const [log,ms]=process.argv.slice(1);fs.appendFileSync(log,'reset-start '+Date.now()+'\\n');setTimeout(()=>fs.appendFileSync(log,'reset-end '+Date.now()+'\\n'),Number(ms));`;

resetScenarioBeforeAll({
  url: urlForDb(databaseUrl(), env('PROBE_DB')),
  reset: { cmd: process.execPath, args: ['-e', fakeReset, log, env('PROBE_RESET_MS')] },
  read: async () => ({ fingerprint: 'probe', accounts: {} }),
  ...(process.env.PROBE_HOOK_TIMEOUT_MS ? { timeoutMs: Number(process.env.PROBE_HOOK_TIMEOUT_MS) } : {}),
});

for (const n of [1, 2, 3]) {
  test(`probe ${n}`, async () => {
    appendFileSync(log, `test ${n} pid ${process.pid}\n`);
  });
}
