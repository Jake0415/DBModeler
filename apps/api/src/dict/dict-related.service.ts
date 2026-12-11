import { Inject, Injectable } from '@nestjs/common';
import { readItemDiag, readJudgeGens, readRediagInput, saveItemDiag } from '@neodb/db';
import type { Actor, DictKind } from '@neodb/domain';
import { canUser, dictRelated, type DictRelatedRow } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { readRelated } from './dict-related.sql.js';

export interface DictRelatedDto { items: DictRelatedRow[]; total: number; bad: number; domainCandidates: Array<{ id: string; name: string }>; at: string }

/** 계산하는 사이 사전 세대가 바뀌면 다시 읽는 횟수(계약 dictionaryRediagnose) */
const TRIES = 3;

/** 연관 항목 · 재진단(T-P3-202b · MD-35) — 읽기 권한은 dict.view. 저장 결과(dict.item_diags)는 언제든 다시 만들 수 있는 값이라 잠금 · 멱등 · 감사가 없다 */
@Injectable()
export class DictRelatedService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** 저장된 결과가 지금 사전 세대면 그대로, 아니면 새로 계산 */
  async get(actor: Actor, kind: DictKind, id: string): Promise<DictRelatedDto> {
    this.recheck(actor);
    const [d, gens] = await Promise.all([readItemDiag(this.db, kind, id), readJudgeGens(this.db)]);
    // domainCandidates는 저장하지 않는다 — 용어의 도메인은 외래 키(필수)라 ‘사전에 없음’인 저장 결과가 없다
    if (d && d.dictGen === gens.dict) return { items: d.rows as unknown as DictRelatedRow[], total: d.total, bad: d.bad, domainCandidates: [], at: d.at };
    return this.compute(kind, id);
  }

  async rediagnose(actor: Actor, kind: DictKind, id: string): Promise<DictRelatedDto> {
    this.recheck(actor);
    return this.compute(kind, id);
  }

  private async compute(kind: DictKind, id: string): Promise<DictRelatedDto> {
    for (let i = 1; ; i++) {
      const got = await readRediagInput(this.db, { kind, itemId: id }, (tx) => readRelated(tx, { kind, id }));
      if (!got?.input) throw fail('NOT_FOUND');
      const r = dictRelated(got.input);
      const saved = await saveItemDiag(this.db, { kind, itemId: id, dictGen: got.dictGen, total: r.total, bad: r.bad, rows: r.items as unknown as Array<Record<string, unknown>> });
      if (!saved && i < TRIES) continue;
      const at = saved ? (await readItemDiag(this.db, kind, id))?.at : undefined;
      return { items: r.items, total: r.total, bad: r.bad, domainCandidates: r.domainCandidates.map((x) => ({ id: x.id, name: x.name })), at: at ?? new Date().toISOString() };
    }
  }

  private recheck(actor: Actor): void {
    if (!canUser(baseCtx(), actor, 'dict.view')) throw fail('FORBIDDEN', { roles: '로그인한 사용자', action: '연관 항목을 조회' });
  }
}
