// 쓰기 구간 — 한 문서에서 '한 번에 하나만' 지나가는 구간(문서별 직렬화). 서버(src/collab.ts)가 문서마다 하나씩 둔다.
//
// 왜 필요한가: Hocuspocus 4는 연결마다 큐를 두고 메시지를 처리하며, 쓰기 메시지는 beforeSync 훅을 기다린(await) **뒤에** 실제 문서에 적용한다.
// 훅 본문이 await 없이 끝나도 '판정'(훅)과 '적용' 사이에는 마이크로태스크 경계가 여럿 있고, 같은 틱에 큐에 들어온 다른 연결의 메시지가 그 사이에서 돈다
// (한 소켓에 같은 문서의 연결을 여럿 실으면 실제로 그렇게 된다). 그래서 한 쓰기의 '사본 판정 → 실제 적용 → 확인'을 구간으로 묶어,
// 앞선 쓰기의 적용이 끝나기 전에는 다음 판정이 시작되지 못하게 한다. 문 여닫기(고정 · 해제 · review)도 같은 구간을 지난다 —
// 판정과 적용 사이에 문이 닫히거나 열리지 않는다.
//
// 규칙
//  · 비어 있으면 기다림 없이 그 자리에서 들어간다(enter가 쥔 것을 바로 돌려준다 — Promise가 아니다).
//  · 쥔 것이 있으면 줄을 선다(온 순서대로). 놓을 때 줄의 맨 앞에 **그 자리에서** 넘겨준다 — 넘겨받은 쪽이 깨어나기 전에 온 것도 끼어들지 못한다.
//  · 놓는 것은 쥔 것 자신만 할 수 있다. 쥐지 않은 것이 놓으면(두 번 놓기 포함) 아무 일도 없다.
//  · 구간을 쥔 채 실제 대기(I/O · 타이머)를 하지 않는다 — 쥐는 쪽의 약속이다. 서버에서는 구간을 쥔 시간이 한 I/O 이벤트의 마이크로태스크 안에서 끝난다.
import type { DocStats } from './protocol.ts';

/** 구간이 세는 값(DocStats.serial에서 자체 검사 unjudged를 뺀 것) */
export type SectionStats = Omit<DocStats['serial'], 'unjudged'>;

export class WriteSection<T extends object> {
  private current: { who: T; at: number } | null = null;
  private readonly line: { who: T; since: number; go: (who: T) => void }[] = [];
  private readonly stats: SectionStats;
  private readonly now: () => number;

  /** stats는 이 구간이 그대로 고쳐 쓰는 집계 칸이다(서버의 문서 통계). now는 시계(ms) — 시험이 손으로 돌릴 수 있게 받는다. */
  constructor(stats: SectionStats, now: () => number = () => performance.now()) {
    this.stats = stats;
    this.now = now;
  }

  /** 지금 구간을 쥔 것(없으면 null) */
  get holder(): T | null {
    return this.current === null ? null : this.current.who;
  }

  /** 줄에 서 있는 수 */
  get waiting(): number {
    return this.line.length;
  }

  /**
   * 구간에 들어간다. 비어 있으면 who를 바로 돌려주고(기다림 없음), 쥔 것이 있으면 차례가 올 때 who로 풀리는 Promise를 돌려준다.
   * 돌려받은 뒤에는 반드시 leave(who)로 놓는다 — 놓지 않으면 이 문서의 쓰기가 모두 멈춘다.
   */
  enter(who: T): T | Promise<T> {
    const s = this.stats;
    s.entered++;
    if (this.current === null) {
      this.current = { who, at: this.now() };
      return who;
    }
    s.waited++;
    const since = this.now();
    return new Promise<T>((go) => {
      this.line.push({ who, since, go });
      s.maxWaiting = Math.max(s.maxWaiting, this.line.length);
    });
  }

  /** 구간을 놓는다. who가 지금 쥔 것이 아니면 아무것도 하지 않고 false. 줄에 선 것이 있으면 맨 앞에 그 자리에서 넘겨준다. */
  leave(who: T): boolean {
    const cur = this.current;
    if (cur === null || cur.who !== who) return false;
    const s = this.stats;
    const t = this.now();
    const held = t - cur.at;
    s.heldMs += held;
    s.heldMaxMs = Math.max(s.heldMaxMs, held);
    const next = this.line.shift();
    if (next === undefined) {
      this.current = null;
      return true;
    }
    const waited = t - next.since;
    s.waitMs += waited;
    s.waitMaxMs = Math.max(s.waitMaxMs, waited);
    this.current = { who: next.who, at: t };
    next.go(next.who);
    return true;
  }

  /** 구간 안에서 fn을 돌리고 놓는다 — fn이 던져도 놓는다. fn은 동기여야 한다(구간을 쥔 채 기다리지 않는다). */
  async run<R>(who: T, fn: () => R): Promise<R> {
    const entering = this.enter(who);
    if (entering instanceof Promise) await entering;
    try {
      return fn();
    } finally {
      this.leave(who);
    }
  }
}
