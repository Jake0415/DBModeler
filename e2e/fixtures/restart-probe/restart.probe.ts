// 시나리오 DB fixture 재시작 확인용 안쪽 시험 파일(T-P2-G6F40 · F-803) — e2e/fixtures/scenario-db-restart.spec.ts 가 probe.config.ts 로 돌린다.
// - 초기화 명령은 가짜: PROBE_RESET_MS 동안 기다린 뒤 PROBE_LOG 에 ‘시작 · 끝’을 적는 node 명령(실제 DB 를 건드리지 않는다).
//   가짜 DB 상태는 PROBE_STATE 파일 한 줄 — 초기화 시작 때 ‘gone’(지워짐), 끝날 때 ‘seed’. 지문 읽기는 그 파일 내용을 지문으로 돌려준다(읽을 때마다 ‘read <지문>’ 기록).
// - 대상 DB 는 시험용 이름(PROBE_DB — 없는 DB) — 잠금(advisory lock)만 실제 Postgres 에서 잡는다.
// - PROBE_HOOK_TIMEOUT_MS 가 있으면 훅 시간 제한으로 넘긴다(초기화가 그보다 오래 걸리는 경우 — 시간 초과 뒤 정리 순서 확인).
// - 수정 1(TPG6F40-01):
//   PROBE_DIRTY_BEFOREALL=1 — 시드 초기화가 성공한 뒤 다른 준비 훅(beforeAll)이 DB 를 바꾸고(‘dirty’) 실패한다(시험 본문은 돌지 않는다).
//   PROBE_RESET_FAIL_ONCE=1 — 첫 초기화가 DB 를 지운 채(‘gone’) 실패한다(도중에 끊긴 초기화 → 종료 정리가 다시 만드는 경로).
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { databaseUrl, resetScenarioBeforeAll, urlForDb } from '../scenario-db';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 가 필요하다(scenario-db-restart.spec.ts 가 넘긴다)`);
  return v;
};
const log = env('PROBE_LOG');
const state = env('PROBE_STATE');
const failOnce = process.env.PROBE_RESET_FAIL_ONCE === '1' ? `${state}.failed` : '';
const fakeReset = [
  `const fs=require('node:fs');const [log,state,ms,failOnce]=process.argv.slice(1);`,
  `fs.appendFileSync(log,'reset-start '+Date.now()+'\\n');fs.writeFileSync(state,'gone');`,
  `if(failOnce&&!fs.existsSync(failOnce)){fs.writeFileSync(failOnce,'1');fs.appendFileSync(log,'reset-fail '+Date.now()+'\\n');process.exit(1);}`,
  `setTimeout(()=>{fs.writeFileSync(state,'seed');fs.appendFileSync(log,'reset-end '+Date.now()+'\\n');},Number(ms));`,
].join('');
const readFake = (label: string) => async () => {
  const fp = readFileSync(state, 'utf8').trim();
  appendFileSync(log, `read ${label} ${fp}\n`);
  return { fingerprint: fp, accounts: {} };
};

resetScenarioBeforeAll({
  url: urlForDb(databaseUrl(), env('PROBE_DB')),
  reset: { cmd: process.execPath, args: ['-e', fakeReset, log, state, env('PROBE_RESET_MS'), failOnce] },
  read: readFake('db'),
  readTemplate: async () => {
    appendFileSync(log, 'read tpl seed\n');
    return { fingerprint: 'seed', accounts: {} };
  },
  ...(process.env.PROBE_HOOK_TIMEOUT_MS ? { timeoutMs: Number(process.env.PROBE_HOOK_TIMEOUT_MS) } : {}),
});

if (process.env.PROBE_DIRTY_BEFOREALL === '1') {
  test.beforeAll('다른 준비 훅 — DB 를 바꾸고 실패', async () => {
    writeFileSync(state, 'dirty');
    appendFileSync(log, `dirty ${Date.now()}\n`);
    throw new Error('준비 훅 강제 실패(PROBE_DIRTY_BEFOREALL)');
  });
}

for (const n of [1, 2, 3]) {
  test(`probe ${n}`, async () => {
    appendFileSync(log, `test ${n} pid ${process.pid}\n`);
  });
}
