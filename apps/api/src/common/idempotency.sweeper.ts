import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { purgeExpiredIdempotency } from '@neodb/db';
import { type Db, InjectDb } from './db.provider.js';

/** 만료 멱등 키 훑기 주기 */
export const IDEMPOTENCY_SWEEP_MS = 10 * 60_000;
/** 한 번에 지울 행 수 · 한 주기에 되풀이할 최대 횟수(긴 잠금 · 긴 주기 없이) */
const BATCH = 1_000;
const MAX_ROUNDS = 20;

/**
 * 만료 멱등 키 정리(T-P2-011) — API 쪽 주기 삭제를 골랐다(worker 작업이 아니라):
 * ① 표를 쓰는 곳이 API 하나뿐이고 앱 계정 권한(DELETE)도 API 몫으로 줬다 — worker에 api 스키마 권한 · 등록을 늘리지 않는다.
 * ② 만료 판정은 차지(claimIdempotency) 때도 하므로(만료 행은 새 요청이 다시 차지) 정리는 표 크기만 줄이는 일이다 — 늦거나 빠져도 동작은 같다.
 * ③ 같은 꼴의 선례(SessionSweeper — 프로세스마다 돌아도 안전한 조건부 쓰기)를 따른다. 여러 프로세스가 동시에 지워도 `expires_at <= now()` 조건이라 결과는 같다.
 */
@Injectable()
export class IdempotencySweeper implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('IdempotencySweeper');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(@InjectDb() private readonly db: Db) {}

  onModuleInit() {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick(); }, IDEMPOTENCY_SWEEP_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** 한 번 훑기 — 지운 행 수. 실패는 기록만 하고 다음 주기에 다시 한다 */
  async tick(): Promise<number> {
    let total = 0;
    try {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const n = await purgeExpiredIdempotency(this.db, BATCH);
        total += n;
        if (n < BATCH) break;
      }
      if (total) this.log.log(`만료된 멱등 키 ${total}개를 지웠습니다`);
    } catch (e) {
      this.log.warn(`멱등 키 훑기 실패(다음 주기에 다시): ${e instanceof Error ? e.message : String(e)}`);
    }
    return total;
  }
}
