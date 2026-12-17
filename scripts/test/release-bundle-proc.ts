// [T-P6-702] 설치 묶음 시험(release-bundle.test.ts)의 자식 프로세스 정리 — 시간 초과 · 한 분기 실패 뒤 남은 bash와 그 자손을 끝낸다.
// F-335: 비Windows에서도 자손까지 — 자식을 자기 프로세스 그룹의 우두머리로 띄우고(detached) 그룹(-pid)째 끝낸다.
// F-336: 이미 끝난 자식은 끝내지 않는다 — 끝난 뒤 그 PID가 다른 프로세스에 다시 쓰였을 수 있다(taskkill · kill이 엉뚱한 프로세스를 끝냄).
import { spawnSync } from 'node:child_process';

export type KillTarget = { pid?: number; exitCode: number | null; signalCode: NodeJS.Signals | null };
export type KillDeps = {
  platform: NodeJS.Platform;
  /** 외부 명령 실행(Windows taskkill) */
  run?: (cmd: string, args: string[]) => void;
  /** 신호 보내기(process.kill과 같은 꼴 — 음수 PID는 프로세스 그룹) */
  kill?: (pid: number, sig: NodeJS.Signals) => void;
};

/** 자식을 띄울 때 줄 선택 — 비Windows는 새 프로세스 그룹(그룹째 끝낼 수 있게). Windows는 taskkill /T가 자손을 따라간다 */
export const spawnOpts = (platform: NodeJS.Platform): { detached?: boolean } => (platform === 'win32' ? {} : { detached: true });

/** 실행 중인 자식과 그 자손을 끝낸다. 끝낸 시도를 했으면 true, 이미 끝났거나 PID가 없으면 아무것도 하지 않고 false */
export function killTree(p: KillTarget, deps: KillDeps): boolean {
  if (p.pid === undefined || p.exitCode !== null || p.signalCode !== null) return false;
  const run = deps.run ?? ((cmd, args) => { spawnSync(cmd, args, { stdio: 'ignore' }); });
  const kill = deps.kill ?? ((pid, sig) => { process.kill(pid, sig); });
  if (deps.platform === 'win32') {
    run('taskkill', ['/T', '/F', '/PID', String(p.pid)]);
    return true;
  }
  try {
    kill(-p.pid, 'SIGKILL');
  } catch {
    // 그룹이 없으면(우두머리로 띄우지 않았거나 이미 흩어짐) 자식만
    try { kill(p.pid, 'SIGKILL'); } catch { /* 이미 끝남 */ }
  }
  return true;
}
