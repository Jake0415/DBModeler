import { eq, inArray, sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { Actor, DictItemOp, DictKind } from '@neodb/domain';
import { candConvertNotices, candLinkable, candLinksAllowed, type RulesCtx } from '@neodb/rules';
import { AppError, fail } from '../common/errors.js';
import { auditCand, C, loadCands, lockCands, notifyCand, placeBys, requestItemName, type CandRow, type WriteOrigin } from './candidates.sql.js';

/**
 * 사전 신청(approvalsCreate)의 candLinks — 후보를 신청으로 전환(D-109 1). 신청과 같은 트랜잭션에서 부른다:
 * lockLinkedCands(업무 잠금 자리) → checkCandLinks(실행자 재검사 뒤) → convertCands(신청 행을 쓴 뒤).
 */
export interface CandLink { candId: string; itemKey: string }
type LinkItem = { key: string; kind: DictKind; op: DictItemOp; name: string; after?: Record<string, unknown> };
const badLinks = () => fail('VALIDATION_FORMAT', { label: '요청' }, { field: 'candLinks' });

/** 후보 전환 권한(cand.decide — 임시 비밀번호 막음 포함). 아니면 403 FORBIDDEN */
export function assertCandLinksAllowed(ctx: RulesCtx, me: Actor | undefined, links: readonly CandLink[] | undefined): void {
  if (!candLinksAllowed(ctx, me, links)) throw new AppError(403, 'FORBIDDEN', 'DA만 후보를 처리할 수 있습니다');
}

export const lockLinkedCands = (tx: DbTx, links: readonly CandLink[]): Promise<void> => lockCands(tx, links.map((l) => l.candId));

/** 이을 수 있는가 — 없는 후보 · 같은 종류 · 이름의 추가가 아닌 항목 400, 대기가 아닌 후보 409(reason cand) */
export async function checkCandLinks(tx: DbTx, links: readonly CandLink[], items: readonly LinkItem[]): Promise<Array<{ link: CandLink; cand: CandRow }>> {
  if (!links.length) return [];
  const rows = new Map((await loadCands(tx, inArray(C.id, links.map((l) => l.candId)))).map((r) => [r.id, r]));
  const byKey = new Map(items.map((x) => [x.key, x]));
  return links.map((link) => {
    const cand = rows.get(link.candId), x = byKey.get(link.itemKey);
    if (!cand || !x || !candLinkable(cand, 'da', { kind: x.kind, op: x.op, name: requestItemName(x), status: 'pending' })) throw badLinks();
    if (cand.state !== 'open') throw fail('CONFLICT_STATE', { action: '후보를 처리' }, { detail: { reason: 'cand', candId: cand.id } });
    return { link, cand };
  });
}

/** 후보를 신청 항목에 잇고 감사 · 요청자 알림 */
export async function convertCands(tx: DbTx, ctx: RulesCtx, me: Actor, origin: WriteOrigin, docId: string, why: string, links: ReadonlyArray<{ link: CandLink; cand: CandRow }>): Promise<void> {
  for (const { link, cand } of links) {
    const rev = cand.rev + 1;
    await tx.update(C).set({ docId, docItemKey: link.itemKey, rev, updatedAt: sql`now()` }).where(eq(C.id, cand.id));
    await auditCand(tx, me, origin, { act: 'link', name: cand.name, why, before: { state: 'open' }, after: { state: 'converting', docId, itemKey: link.itemKey } });
    await notifyCand(tx, ctx, { id: cand.id, rev }, candConvertNotices(cand, docId, me.id, cand.createdBy, await placeBys(tx, cand.id)));
  }
}
