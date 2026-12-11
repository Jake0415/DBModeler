import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { InjectDb, type Db } from '../common/db.provider.js';
import { purgeDrafts } from './term-wizard.sql.js';

const SWEEP_MS = 60 * 60_000;
const BATCH = 500;

/** 30일 지난 저장한 분석 정리 — 다시 열지 않은 것은 읽을 때 지워지지 않으므로(IdempotencySweeper와 같은 꼴) */
@Injectable()
export class TermDraftSweeper implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('TermDraftSweeper');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(@InjectDb() private readonly db: Db) {}

  onModuleInit() {
    this.timer ??= setInterval(() => { void this.tick(); }, SWEEP_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<number> {
    try {
      return await purgeDrafts(this.db, BATCH);
    } catch (e) {
      this.log.warn(`저장한 분석 정리 실패(다음 주기에 다시): ${e instanceof Error ? e.message : String(e)}`);
      return 0;
    }
  }
}
