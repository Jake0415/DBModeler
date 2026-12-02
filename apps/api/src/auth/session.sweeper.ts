import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { SessionService } from './session.service.js';

/** 기한 지남 · 중지 훑기 주기 */
export const SESSION_SWEEP_MS = 60_000;

/**
 * 사용 기한은 시간이 흘러 지나는 것이라 그 순간 DB에 바뀌는 것이 없다 — 요청이 올 때만 보면
 * 요청 없이 열려 있는 연결(SSE · WS)은 모른다. 그래서 주기적으로 훑어 회수(sess_rev 증가 + 알림)로 바꾼다(설계 §13.6).
 * 프로세스마다 돌아도 된다: 세션이 남은 사람만 올리므로 먼저 훑은 쪽이 지우면 다른 쪽은 할 일이 없다.
 */
@Injectable()
export class SessionSweeper implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SessionSweeper');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(@Inject(SessionService) private readonly sessions: Pick<SessionService, 'revokeExpired'>) {}

  onModuleInit() {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick(); }, SESSION_SWEEP_MS);
    this.timer.unref(); // 이 타이머 때문에 프로세스가 살아 있지 않게
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** 한 번 훑기 — 회수한 사용자 수. 실패는 기록만 하고 다음 주기에 다시 한다 */
  async tick(): Promise<number> {
    try {
      const ids = await this.sessions.revokeExpired();
      if (ids.length) this.log.log(`기한 지남 · 중지 사용자 ${ids.length}명의 남은 세션을 회수했습니다`);
      return ids.length;
    } catch (e) {
      this.log.warn(`세션 훑기 실패(다음 주기에 다시): ${e instanceof Error ? e.message : String(e)}`);
      return 0;
    }
  }
}
