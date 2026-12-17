// 읽기 작업 worker(intake.read_model_def) 띄우기 · 끄기 — Playwright webServer에는 worker가 없다.
// e2e/behaviors/import-excel.spec.ts 41 ~ 68줄과 같은 방식(T-P2-304 S-15에서 옮김): pg-boss 스키마 설치(worker:install) → dist/main.js 실행 → ‘worker 준비됨’ 기다림.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');

/** worker를 띄우고 준비될 때까지 기다린다(건강 확인 포트는 아무 빈 포트).
 *  onSpawn: 자식을 **만든 즉시**(준비 대기 전) 넘겨받는다 — 준비 대기 중 시험이 시간 초과돼도 정리 훅이 그 자식을 끌 수 있게(TP4008-R2a)
 *  closing: 정리(worker 끄기 · DB 되돌리기)가 시작됐는지 — 참이면 worker:install · spawn 전에 던진다(TP4008-R2a 수정 4: 시간 초과로 버려진
 *  시험 본문이 이어 돌아 정리 도중 다시 띄우지 않게). 설치(동기 · 수 초) 뒤 spawn 직전에도 다시 본다 — 그 사이 끼어들 수 없다(같은 스레드). */
export async function startImportWorker(timeoutMs = 60_000, onSpawn?: (worker: ChildProcess) => void, closing?: () => boolean): Promise<ChildProcess> {
  const refuse = (at: string) => {
    if (closing?.()) throw new Error(`정리가 시작돼 worker를 띄우지 않습니다(${at} 전)`);
  };
  const win = process.platform === 'win32';
  refuse('worker:install');
  execFileSync(win ? 'npm.cmd' : 'npm', ['run', 'worker:install'], { cwd: ROOT, stdio: 'ignore', shell: win });
  refuse('spawn');
  const worker = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/worker/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, WORKER_HEALTH_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  onSpawn?.(worker);
  // 준비 대기 실패(시간 초과 · exit) — 자식을 끄고 다시 던진다(관문에 남는 프로세스 없게 — TPG6F36-05)
  await new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error(`worker가 ${timeoutMs / 1000}초 안에 준비되지 않았습니다`)), timeoutMs);
    worker.stdout!.on('data', (b: Buffer) => {
      if (b.toString().includes('worker 준비됨')) {
        clearTimeout(t);
        ok();
      }
    });
    worker.stderr!.on('data', () => undefined);
    worker.on('exit', (code) => {
      clearTimeout(t);
      bad(new Error(`worker가 끝났습니다(종료 코드 ${code})`));
    });
  }).catch((err: unknown) => {
    stopImportWorker(worker);
    throw err;
  });
  return worker;
}

/** worker를 끈다 — Windows는 프로세스 트리째(taskkill /T /F). 이미 끝났으면 아무것도 안 함 */
export function stopImportWorker(worker: ChildProcess | null | undefined): void {
  if (!worker?.pid || worker.exitCode !== null) return;
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(worker.pid), '/T', '/F'], { stdio: 'ignore' });
    else worker.kill('SIGTERM');
  } catch {
    // 이미 끝난 worker
  }
}

/** worker를 끄고 **끝난 것(exit)을 확인한 뒤** 돌아온다 — 정리 훅이 DB 되돌리기 전에 쓴다(TP4008-R2a).
 *  Windows는 프로세스 트리째(taskkill /T /F — worker는 자식 프로세스를 만들지 않지만 트리째 끈다), 그 밖은 SIGTERM → 남은 시간의 절반이 지나도 살아 있으면 SIGKILL.
 *  timeoutMs는 **종료 요청부터 exit 확인까지 하나의 제한 시간**이다(taskkill 실행 · SIGKILL 뒤 대기 포함 — TP4008-R3a).
 *  그 안에 끝나지 않으면 던진다(taskkill 실패면 그 이유도 함께) — 정리 훅 실패로 보고하고 DB를 되돌리지 않는다(남은 worker를 숨기지 않는다) */
export async function stopImportWorkerAndWait(worker: ChildProcess | null | undefined, timeoutMs = 15_000): Promise<void> {
  if (!worker?.pid || worker.exitCode !== null || worker.signalCode !== null) return;
  const deadline = Date.now() + timeoutMs;
  const left = () => Math.max(0, deadline - Date.now());
  const exited = new Promise<void>((ok) => worker.once('exit', () => ok()));
  const gone = () => worker.exitCode !== null || worker.signalCode !== null;
  let killErr = '';
  let timer: NodeJS.Timeout | undefined;
  const late = (ms: number) => new Promise<'late'>((ok) => (timer = setTimeout(() => ok('late'), ms)));
  try {
    if (process.platform === 'win32') {
      try {
        execFileSync('taskkill', ['/pid', String(worker.pid), '/T', '/F'], { stdio: 'pipe', timeout: Math.max(1, left()) });
      } catch (e) {
        // 오류 문구는 콘솔 코드 페이지(CP949)라 깨진다 — 종료 코드 · 오류 코드(ETIMEDOUT 등)로 적는다
        const err = e as { status?: number | null; code?: string };
        killErr = `종료 코드 ${err.status ?? '없음'}${err.code ? ` · ${err.code}` : ''}`;
      }
    } else {
      worker.kill('SIGTERM');
      if (!gone() && (await Promise.race([exited, late(left() / 2)])) === 'late') worker.kill('SIGKILL');
      clearTimeout(timer);
    }
    if (!gone() && (await Promise.race([exited, late(left())])) === 'late')
      throw new Error(`worker(pid ${worker.pid})가 종료 요청부터 ${timeoutMs / 1000}초 안에 끝나지 않았습니다${killErr ? ` — taskkill 실패: ${killErr}` : ''}`);
  } finally {
    clearTimeout(timer);
  }
}

/** 한 시험 파일이 띄운 worker 자식 추적(TP4008-R2a 방식 — T-P6-401b TP6401b-01에서 도우미로 묶음).
 *  track: startImportWorker의 onSpawn에 넘긴다 — **만든 즉시**(준비 대기 전) 담는다. 정리가 시작된 뒤 담긴 자식은 바로 끈다.
 *  isClosing: startImportWorker의 closing에 넘긴다 — 정리 중이면 새로 띄우지 않는다.
 *  stopAll: resetScenarioBeforeAll({ beforeRestore })에 넘긴다 — 담긴 자식이 **모두 끝난 것**을 확인하고, 하나라도 확인하지 못하면 던진다(DB를 되돌리지 않는다).
 *  stop: 끄고 기다리는 함수(기본 stopImportWorkerAndWait) — 단위 시험이 실패를 흉내 낼 때만 바꾼다. */
export function workerTracker(stop: (worker: ChildProcess) => Promise<void> = (w) => stopImportWorkerAndWait(w)) {
  const spawned = new Set<ChildProcess>();
  let closing = false;
  return {
    track(worker: ChildProcess): void {
      spawned.add(worker);
      if (closing) stopImportWorker(worker);
    },
    isClosing: (): boolean => closing,
    async stopAll(): Promise<void> {
      closing = true;
      while (spawned.size) {
        const batch = [...spawned];
        const res = await Promise.allSettled(batch.map((w) => stop(w)));
        const failed = res.flatMap((r) => (r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
        if (failed.length) throw new Error(`worker ${failed.length}개가 끝난 것을 확인하지 못했습니다 — ${failed.join(' / ')}`);
        for (const w of batch) spawned.delete(w);
      }
    },
  };
}

/** worker 끄기(stop)를 해 보고, 성공 · 실패와 상관없이 정리(임시 파일 삭제 · 환경 변수 복원 등)를 **모두** 돌린다.
 *  정리 하나가 던져도 나머지는 돈다. 그 뒤 첫 오류(끄기 오류 먼저)를 다시 던진다 — 숨기지 않는다(TP6401b-01). */
export async function stopThenCleanup(stop: () => Promise<void>, ...cleanups: Array<() => void>): Promise<void> {
  const errors: unknown[] = [];
  try {
    await stop();
  } catch (e) {
    errors.push(e);
  } finally {
    for (const c of cleanups) {
      try {
        c();
      } catch (e) {
        errors.push(e);
      }
    }
  }
  if (errors.length) throw errors[0];
}
