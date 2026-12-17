// e2e worker 정리 도우미 단위 시험(T-P6-401b 수정 1 · TP6401b-01)
// - workerTracker: 만든 즉시 담은 worker를 DB 되돌리기 전(beforeRestore)에 모두 끝난 것을 확인 — 확인 실패면 던진다(TP4008-R2a 방식)
// - stopThenCleanup: worker 끄기 확인이 실패해도 임시 파일 삭제 · 환경 변수 복원은 모두 돈다(그 뒤 끄기 오류를 다시 던진다)
import { spawn, type ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { stopThenCleanup, workerTracker } from '../../e2e/fixtures/import-worker';

const idle = (): ChildProcess => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
const exited = (w: ChildProcess) => w.exitCode !== null || w.signalCode !== null;

describe('[TP6401b-01] e2e worker 정리', () => {
  it('stopThenCleanup — 끄기 확인이 실패해도 정리를 모두 돌리고 그 오류를 다시 던진다', async () => {
    const done: string[] = [];
    await expect(
      stopThenCleanup(
        async () => {
          throw new Error('worker(pid 1)가 끝나지 않았습니다');
        },
        () => done.push('env'),
        () => done.push('dir'),
      ),
    ).rejects.toThrow('worker(pid 1)가 끝나지 않았습니다');
    expect(done).toEqual(['env', 'dir']);
  });

  it('stopThenCleanup — 정리 하나가 던져도 나머지 정리는 돈다(첫 오류를 던진다)', async () => {
    const done: string[] = [];
    await expect(
      stopThenCleanup(
        async () => {},
        () => {
          throw new Error('env 복원 실패');
        },
        () => done.push('dir'),
      ),
    ).rejects.toThrow('env 복원 실패');
    expect(done).toEqual(['dir']);
  });

  it('workerTracker — 담은 worker를 모두 끄고 끝난 것을 확인, 그 뒤 closing이라 새로 담은 자식은 바로 끈다', async () => {
    const t = workerTracker();
    const a = idle();
    t.track(a);
    expect(t.isClosing()).toBe(false);
    await t.stopAll();
    expect(exited(a)).toBe(true);
    expect(t.isClosing()).toBe(true);
    const b = idle();
    t.track(b);
    await t.stopAll();
    expect(exited(b)).toBe(true);
  }, 30_000);

  it('workerTracker — 끝난 것을 확인하지 못하면 던진다(DB 되돌리기 전 관문) · 다음 확인에서 다시 본다', async () => {
    let fail = true;
    const seen: ChildProcess[] = [];
    const t = workerTracker(async (w) => {
      seen.push(w!);
      if (fail) throw new Error('종료 대기 시간 초과');
    });
    const a = idle();
    try {
      t.track(a);
      await expect(t.stopAll()).rejects.toThrow('worker 1개가 끝난 것을 확인하지 못했습니다 — 종료 대기 시간 초과');
      fail = false;
      await t.stopAll();
      expect(seen).toEqual([a, a]);
    } finally {
      a.kill();
    }
  });
});
