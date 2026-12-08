// 연결당 쓰기 메시지 빈도 상한(§13.1 ‘크기 · 빈도 상한’ — 수치는 조정자 판단: 초당 50 · 버스트 200 · 10초 안 3번 넘으면 닫기).
// 근거: 스파이크 사람 속도 구성 10명 초당 201건 — 한 사람 초당 약 20건의 2.5배 여유. 작업용 사본에서 걸리는 묶음을 되풀이해 보내 이벤트 루프를 잡는 연결을 막는다.
export interface RateOptions {
  perSec: number;
  burst: number;
  strikes: number;
  strikeWindowMs: number;
}

/** ok = 받음 · limited = 이 메시지 거부(rate-limited) · close = 창 안에서 넘음이 거듭돼 연결을 닫는다 */
export type RateVerdict = 'ok' | 'limited' | 'close';

export class RateGate {
  private tokens: number;
  private last: number;
  private inStrike = false;
  private strikes: number[] = [];

  constructor(private readonly o: RateOptions, private readonly now: () => number = () => Date.now()) {
    this.tokens = o.burst;
    this.last = now();
  }

  /** 창 안의 넘음 횟수(연속으로 넘는 동안은 한 번) */
  get strikeCount(): number {
    return this.strikes.length;
  }

  take(): RateVerdict {
    const t = this.now();
    this.tokens = Math.min(this.o.burst, this.tokens + ((t - this.last) * this.o.perSec) / 1000);
    this.last = t;
    if (this.tokens >= 1) {
      this.tokens -= 1;
      this.inStrike = false;
      return 'ok';
    }
    if (!this.inStrike) {
      this.inStrike = true;
      this.strikes = this.strikes.filter((s) => t - s <= this.o.strikeWindowMs);
      this.strikes.push(t);
      if (this.strikes.length >= this.o.strikes) return 'close';
    }
    return 'limited';
  }
}
