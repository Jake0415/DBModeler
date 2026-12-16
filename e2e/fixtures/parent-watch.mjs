// 초기화 자식의 부모 종료 감지(T-P1-13 수정 5 · TP113-06 — D-013 범위 축소분: docs/impl/decisions/D-013-t-p1-13-rereview4.md)
// - 잠금을 쥔 작업자(e2e/fixtures/db-lock.ts DbLock.run)는 초기화 자식(scripts/e2e-db-reset.mjs)을 IPC 채널을 붙여 띄운다.
//   부모가 죽으면(강제 종료 포함) OS 가 그 채널을 닫는다 — 자식은 다음 명령(deps.exec — docker · psql · git)을 시작하기 직전마다
//   채널 연결 · 부모 pid 생존을 확인하고, 끊겼으면 그 명령을 시작하지 않고 끝난다(이벤트 루프가 돌 때 오는 disconnect 에서도 끝낸다).
// - IPC 채널 없이 띄운 실행(npm run e2e:db:reset 직접 실행)은 감시하지 않는다 — 그대로 실행한다.
// - 이미 실행 중인 명령 하나는 끝까지 돈다(동기 실행) — 알려진 한계, D-013.
export const PARENT_GONE_CODE = 75;

/** 실행 의존성(exec)을 부모 종료 감지로 감싼다 — IPC 채널이 없으면 deps 를 그대로 돌려준다 */
// label: 중단 문구의 실행 이름(기본 e2e:db:reset — 선택 시드 실행기 ./legacy-seed-run.mjs 도 같은 감시를 쓴다, T-P5-952 수정 2 · TP5952-RR1-01)
export function withParentWatch(deps, proc = process, label = 'e2e:db:reset') {
  if (!proc.channel) return deps;
  const ppid = proc.ppid;
  // 채널이 자식의 종료를 붙잡지 않게 한다(할 일이 끝나면 그대로 끝난다)
  proc.channel.unref?.();
  const stop = (why) => {
    try {
      proc.stderr.write(`${label} 중단 —부모(잠금을 쥔 작업자 pid ${ppid})가 끝났다(${why}). 다음 명령을 시작하지 않는다(D-013)\n`);
    } catch {
      // 부모 쪽 파이프가 이미 닫혔을 수 있다
    }
    proc.exit(PARENT_GONE_CODE);
  };
  const parentGone = () => {
    if (!proc.connected) return 'IPC 채널 끊김';
    try {
      proc.kill(ppid, 0);
      return null;
    } catch (e) {
      return e?.code === 'EPERM' ? null : '부모 프로세스 없음';
    }
  };
  proc.once('disconnect', () => stop('IPC 채널 끊김'));
  return {
    ...deps,
    exec: (...args) => {
      const why = parentGone();
      if (why) stop(why);
      return deps.exec(...args);
    },
  };
}
