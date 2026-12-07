// 쓰기 구간 — 한 문서에서 '한 번에 하나만' 지나가는 구간(문서별 직렬화, 스파이크 T-P1-14 결론 11 · section.ts 이식).
//
// Hocuspocus 4.9.0은 연결마다 메시지를 차례로 처리할 뿐 문서에서는 차례를 세우지 않고, 쓰기 메시지는 beforeSync를 기다린 **뒤에** 적용한다.
// 판정과 적용 사이에 같은 틱의 다른 연결 메시지가 끼어들므로 한 쓰기의 '판정 → 적용 → 확인'을 구간으로 묶는다(beforeSync 진입 · afterHandleMessage 해제).
//  · 비어 있으면 기다림 없이 그 자리에서 들어간다(enter가 쥔 것을 바로 돌려준다 — Promise가 아니다).
//  · 쥔 것이 있으면 온 순서대로 줄을 서고, 놓을 때 맨 앞에 그 자리에서 넘긴다.
//  · 놓는 것은 쥔 것 자신만. 구간을 쥔 채 I/O · 타이머를 기다리지 않는다.
export interface SectionStats {
  entered: number;
  waited: number;
  maxWaiting: number;
  waitMs: number;
  waitMaxMs: number;
  heldMs: number;
  heldMaxMs: number;
}

export class WriteSection<T extends object> {
  private current: { who: T; at: number } | null = null;
  private readonly line: { who: T; since: number; go: (who: T) => void }[] = [];

  constructor(private readonly stats: SectionStats, private readonly now: () => number = () => performance.now()) {}

  get holder(): T | null {
    return this.current === null ? null : this.current.who;
  }

  get waiting(): number {
    return this.line.length;
  }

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

  /** 구간 안에서 fn(동기)을 돌리고 놓는다 — fn이 던져도 놓는다 */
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
