// 읽기 작업 worker(intake.read_model_def) 띄우기 · 끄기 — Playwright webServer에는 worker가 없다.
// e2e/behaviors/import-excel.spec.ts 41 ~ 68줄과 같은 방식(T-P2-304 S-15에서 옮김): pg-boss 스키마 설치(worker:install) → dist/main.js 실행 → ‘worker 준비됨’ 기다림.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');

/** worker를 띄우고 준비될 때까지 기다린다(건강 확인 포트는 아무 빈 포트).
 *  onSpawn: 자식을 **만든 즉시**(준비 대기 전) 넘겨받는다 — 준비 대기 중 시험이 시간 초과돼도 정리 훅이 그 자식을 끌 수 있게(TP4008-R2a) */
export async function startImportWorker(timeoutMs = 60_000, onSpawn?: (worker: ChildProcess) => void): Promise<ChildProcess> {
  const win = process.platform === 'win32';
  execFileSync(win ? 'npm.cmd' : 'npm', ['run', 'worker:install'], { cwd: ROOT, stdio: 'ignore', shell: win });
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
 *  Windows는 프로세스 트리째(taskkill /T /F — worker는 자식 프로세스를 만들지 않지만 트리째 끈다), 그 밖은 SIGTERM → 절반 시간 뒤에도 살아 있으면 SIGKILL.
 *  timeoutMs 안에 끝나지 않으면 던진다(정리 훅 실패로 보고 — 남은 worker를 숨기지 않는다) */
export async function stopImportWorkerAndWait(worker: ChildProcess | null | undefined, timeoutMs = 15_000): Promise<void> {
  if (!worker?.pid || worker.exitCode !== null || worker.signalCode !== null) return;
  const exited = new Promise<void>((ok) => worker.once('exit', () => ok()));
  stopImportWorker(worker);
  let timer: NodeJS.Timeout | undefined;
  const late = (ms: number) => new Promise<'late'>((ok) => (timer = setTimeout(() => ok('late'), ms)));
  try {
    if (process.platform !== 'win32' && (await Promise.race([exited, late(timeoutMs / 2)])) === 'late') worker.kill('SIGKILL');
    clearTimeout(timer);
    if ((await Promise.race([exited, late(timeoutMs)])) === 'late') throw new Error(`worker(pid ${worker.pid})가 ${timeoutMs / 1000}초 안에 끝나지 않았습니다`);
  } finally {
    clearTimeout(timer);
  }
}
