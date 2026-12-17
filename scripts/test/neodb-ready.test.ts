// [T-P6-701] neodb.sh 준비 판정(ready_verdict) 단위 시험 — 리뷰 1 TP6701-01.
// 일회성 서비스(db-migrate · worker-install)는 성공 종료(0)를, 나머지는 running · healthy를 기대 개수만큼 요구한다.
// neodb.sh 안의 표시(# >>> ready_verdict ~ # <<< ready_verdict) 구간만 떼어 bash로 돌린다 — docker는 부르지 않는다(exit_code를 가짜로 바꾼다).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

function findBash(): string {
  if (process.env.NEODB_TEST_BASH) return process.env.NEODB_TEST_BASH;
  if (process.platform !== 'win32') return 'bash';
  const ex = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  const cand = join(ex, '..', '..', '..', 'bin', 'bash.exe');
  if (!existsSync(cand)) throw new Error(`Git Bash를 찾지 못했습니다(${cand}) — NEODB_TEST_BASH로 지정`);
  return cand;
}
const BASH = findBash();

/** neodb.sh에서 판정 구간만 */
const block = (() => {
  const sh = readFileSync(join(ROOT, 'infra/neodb.sh'), 'utf8').replace(/\r\n/g, '\n');
  const m = /# >>> ready_verdict[^\n]*\n([\s\S]*?)# <<< ready_verdict/.exec(sh);
  return m?.[1] ?? '';
})();

/** compose 설정의 서비스별 기대 개수($STAGE/svc 꼴: 서비스 이미지 개수) */
const SVC = ['postgres neodb/postgres:T 1', 'db-migrate neodb/api:T 1', 'api neodb/api:T 2', 'erd-collab neodb/erd-collab:T 1',
  'worker-install neodb/job-worker:T 1', 'job-worker neodb/job-worker:T 1', 'web neodb/web:T 1'].join('\n');
/** 모두 준비된 상태(compose ps -a 꼴: 서비스 이름 상태 health) */
const READY = ['postgres P-postgres running healthy', 'db-migrate P-db-migrate exited ', 'api P-api-1 running healthy', 'api P-api-2 running healthy',
  'erd-collab P-erd-collab running healthy', 'worker-install P-worker-install exited ', 'job-worker P-job-worker running healthy', 'web P-web running healthy'];

/** 판정 실행 — codes: 컨테이너 이름 → 종료 코드(가짜 exit_code) */
function verdict(states: string[], codes: Record<string, string> = {}, svc = SVC) {
  const fake = `exit_code() { case "$1" in ${Object.entries(codes).map(([n, c]) => `${n}) echo ${c} ;;`).join(' ')} *) echo 0 ;; esac; }`;
  const dir = mkdtempSync(join(tmpdir(), 'neodb-ready-'));
  const file = join(dir, 'svc');
  writeFileSync(file, `${svc}\n`);
  const script = `set -u\n${block}\n${fake}\nprintf '%s\\n' "$STATES_TEXT" | ready_verdict "$SVC_FILE"\n`;
  try {
    const r = spawnSync(BASH, ['-c', script], { encoding: 'utf8', env: { ...process.env, STATES_TEXT: states.join('\n'), SVC_FILE: file.replace(/\\/g, '/') } });
    return { code: r.status, out: (r.stdout ?? '').trim(), err: r.stderr ?? '' };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe('[T-P6-701] neodb.sh 준비 판정 — 일회성 서비스(db-migrate · worker-install)는 성공 종료, 나머지는 running · healthy(TP6701-01)', () => {
  it('neodb.sh에 판정 구간(ready_verdict)이 있고 일회성 서비스 목록에 db-migrate · worker-install이 있다', () => {
    expect(block).toMatch(/ready_verdict\(\)/);
    // T-P6-703 — backup(compose up 때 상태 확인만 하고 끝남)도 일회성
    expect(block).toMatch(/ONESHOT_SVCS='db-migrate worker-install backup'/);
  });

  it('모두 준비됨(일회성 두 개 종료 0 · 나머지 healthy) → 종료 0 · 출력 없음', () => {
    const r = verdict(READY);
    expect(r.err).toBe('');
    expect(r).toMatchObject({ code: 0, out: '' });
  });

  it('worker-install이 실패 종료(1) → 즉시 실패(종료 2) · FAIL worker-install 1 — 시간 초과까지 기다리지 않는다', () => {
    const r = verdict(READY, { 'P-worker-install': '1' });
    expect(r).toMatchObject({ code: 2, out: 'FAIL worker-install 1' });
  });

  it('db-migrate가 실패 종료(3) → 즉시 실패 · FAIL db-migrate 3', () => {
    expect(verdict(READY, { 'P-db-migrate': '3' })).toMatchObject({ code: 2, out: 'FAIL db-migrate 3' });
  });

  it('일회성 서비스가 dead → 즉시 실패', () => {
    const s = READY.map((l) => l.replace('P-worker-install exited ', 'P-worker-install dead '));
    expect(verdict(s, { 'P-worker-install': '137' })).toMatchObject({ code: 2, out: 'FAIL worker-install 137' });
  });

  it('worker-install이 아직 실행 중 · job-worker가 starting → 아직(종료 1) · 대기 목록에 둘 다', () => {
    const s = READY.map((l) => l.replace('P-worker-install exited ', 'P-worker-install running ').replace('P-job-worker running healthy', 'P-job-worker running starting'));
    const r = verdict(s);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/worker-install 0\/1/);
    expect(r.out).toMatch(/job-worker 0\/1/);
    expect(r.out).not.toMatch(/FAIL/);
  });

  it('worker-install 컨테이너가 아직 없음(만들어지기 전) → 아직', () => {
    const r = verdict(READY.filter((l) => !l.startsWith('worker-install ')));
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/worker-install 0\/1/);
  });

  it('api 복제본 하나가 unhealthy → 아직 · api 1/2(일회성 판정과 섞이지 않는다)', () => {
    const r = verdict(READY.map((l) => l.replace('P-api-2 running healthy', 'P-api-2 running unhealthy')));
    expect(r).toMatchObject({ code: 1 });
    expect(r.out).toMatch(/api 1\/2/);
  });

  it('일회성 서비스가 running healthy로 남아 있어도 성공으로 세지 않는다(성공 종료만)', () => {
    const r = verdict(READY.map((l) => l.replace('P-worker-install exited ', 'P-worker-install running healthy')));
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/worker-install 0\/1/);
  });

  it('compose 설정에 worker-install이 없으면(이전 판 묶음) 그 서비스는 보지 않는다', () => {
    const svc = SVC.split('\n').filter((l) => !l.startsWith('worker-install ')).join('\n');
    expect(verdict(READY.filter((l) => !l.startsWith('worker-install ')), {}, svc)).toMatchObject({ code: 0, out: '' });
  });
});
