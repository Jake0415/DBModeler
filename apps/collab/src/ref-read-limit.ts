// 참조 사본 갱신의 원본 읽기(store.refSources — 원본 확정본 본문 jsonb 풀이) 프로세스 전체 동시 수 상한(T-P6-302 · F-1143).
// 문서 · 연결이 많아도 한때 실행 중인 원본 읽기는 max개까지 — 나머지는 차례로 기다린다. 대기열이 차 있거나 대기가 waitMs를 넘으면
// RefReadBusy로 거절한다(서버는 load-failed 4500으로 닫고, 클라이언트는 다시 붙어 아직 받지 못한 갱신을 다시 보낸다 — 재시도 가능).
// 기본 동시 2: collab 묶음 · 저장 풀(연결 8, server.ts)에서 원본 읽기가 2개까지만 쥐고 저장 · 묶음 · 세션 확인 몫 6을 남긴다.

export class RefReadBusy extends Error {
  constructor(why: 'queue-full' | 'wait-timeout') {
    super(why === 'queue-full' ? '원본 읽기 대기열이 찼습니다 — 다시 시도' : '원본 읽기 차례를 기다리다 기한을 넘겼습니다 — 다시 시도');
    this.name = 'RefReadBusy';
  }
}

export interface RefReadLimitOptions {
  /** 한때 실행 중인 읽기 상한(1 이상) */
  max: number;
  /** 차례를 기다리는 최대 시간(ms) */
  waitMs: number;
  /** 기다리는 요청 수 상한(0이면 자리가 없을 때 바로 거절) */
  queueMax: number;
}

interface Waiter { go: () => void; timer: ReturnType<typeof setTimeout> }

export class RefReadLimit {
  private active = 0;
  private readonly queue: Waiter[] = [];
  constructor(private readonly o: RefReadLimitOptions) {}

  get running(): number { return this.active; }
  get waiting(): number { return this.queue.length; }

  /** 자리를 얻어 fn을 실행하고, 끝나면(던져도) 자리를 돌려준다 */
  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.o.max) { this.active++; return Promise.resolve(); }
    if (this.queue.length >= this.o.queueMax) return Promise.reject(new RefReadBusy('queue-full'));
    return new Promise<void>((resolve, reject) => {
      const w: Waiter = {
        go: () => { clearTimeout(w.timer); resolve(); },
        timer: setTimeout(() => {
          const i = this.queue.indexOf(w);
          if (i >= 0) this.queue.splice(i, 1);
          reject(new RefReadBusy('wait-timeout'));
        }, this.o.waitMs),
      };
      this.queue.push(w);
    });
  }

  private release(): void {
    const next = this.queue.shift();
    if (next) next.go(); // 자리를 그대로 넘긴다(active 그대로)
    else this.active--;
  }
}
