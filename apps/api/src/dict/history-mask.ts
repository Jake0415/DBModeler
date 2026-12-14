import type { Actor } from '@neodb/domain';
import type { DbTx } from '@neodb/db';
import { visibleSystems } from '@neodb/rules';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import type { Db } from '../common/db.provider.js';

type Side = Record<string, unknown> | null;

/**
 * 반영 기록(before · after)의 적용 범위 시스템 코드도 본문 targetSystem과 같은 규칙(F-1467 · F-1237 — dict.service shownSystem):
 * 조회 범위(model.view) 밖 시스템 코드는 null로 가린다. 사전 상세 이력 · 버전 엑셀 · 변경 내역 목록 · CSV ·
 * 결재 상세 items[].before · after(TP4207b-02 — D-115 코드 가림 규칙)가 같은 판정을 쓴다.
 */
export async function maskHistorySystems<T extends { before: Side; after: Side }>(db: Db | DbTx, actor: Actor, rows: readonly T[]): Promise<T[]> {
  const codeOf = (o: Side): string | null => (o && typeof o.targetSystem === 'string' && o.targetSystem !== '' ? o.targetSystem : null);
  const codes = [...new Set(rows.flatMap((r) => [codeOf(r.before), codeOf(r.after)]).filter((c): c is string => c !== null))];
  if (!codes.length) return [...rows];
  const { ctx, users } = await loadRulesCtx(db);
  const shown = new Set(visibleSystems(ctx, users.get(actor.id), 'model.view', codes));
  const mask = (o: Side): Side => {
    const c = codeOf(o);
    return c !== null && !shown.has(c) ? { ...o, targetSystem: null } : o;
  };
  return rows.map((r) => ({ ...r, before: mask(r.before), after: mask(r.after) }));
}
