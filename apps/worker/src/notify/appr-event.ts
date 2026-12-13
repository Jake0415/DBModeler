// appr.notify 본문 → 결재 사건(T-P3-702) — 순수. 본문에는 실행자 · 사유 · 항목이 없어(701 약속) 그 rev의 이력 행에서 읽는다.
// rev를 올리는 이력 행(승인 · 반려 · 항목별 반려 · 회수 · 실행 취소)만 세면 rev n의 행 = 그 가운데 (n − 1)번째(신청 = rev 1 — apps/api approvals.sql.ts APPR_REV_ACTS와 같은 규칙).
// 의견은 rev를 올리지 않으므로 업무 키 `appr:<문서>:comment:<이력 id>`로 찾는다.
import { APPR_UNDO_HIST_ACT, type ApprNotifyPayload } from '@neodb/domain';
import type { NotifyApprEvent } from '@neodb/rules';

const REV_ACTS: ReadonlySet<string> = new Set(['approve', 'reject', 'reject_items', 'withdraw', APPR_UNDO_HIST_ACT]);

export interface NotifyHistRow { id: number; act: string; who: string; step: string; why: string; items: readonly string[] }
export interface NotifyItemRow { key: string; name: string; op: string; status: string }

/** 사건의 이력 행(없거나 일이 다르면 던진다) — 메일 받는 사람 계산이 사건 시점을 알 때 쓴다(TP4303-05) */
export function apprEventRow(p: ApprNotifyPayload, bizKey: string, hist: readonly NotifyHistRow[]): NotifyHistRow {
  let row: NotifyHistRow | undefined;
  if (p.act === 'comment') {
    const id = Number(/:comment:(\d+)$/.exec(bizKey)?.[1] ?? NaN);
    row = hist.find((h) => h.id === id);
  } else {
    row = p.act === 'submit' ? hist.find((h) => h.act === 'submit') : hist.filter((h) => REV_ACTS.has(h.act))[p.rev - 2];
  }
  if (!row || row.act !== p.act) throw new Error(`결재 이력에서 그 일을 찾지 못했습니다(${p.docId} rev ${p.rev} ${p.act})`);
  return row;
}

/** hist = 거르지 않은 전체 이력(오래된 것부터) */
export function apprEventOf(p: ApprNotifyPayload, bizKey: string, doc: { req: string; batchId: string | null }, hist: readonly NotifyHistRow[], items: readonly NotifyItemRow[], names: ReadonlyMap<string, string>): NotifyApprEvent {
  const h = apprEventRow(p, bizKey, hist);
  const name = (id: string) => names.get(id) ?? id;
  const itemName = new Map(items.map((i) => [i.key, i.name]));
  const applied = items.filter((i) => i.status === 'applied');
  return {
    act: p.act, from: p.from, to: p.to, actor: { id: h.who, name: name(h.who) }, reqName: name(doc.req), why: h.why,
    ...(p.act === 'comment' ? { text: h.why } : {}),
    ...(p.act === 'reject_items' ? { items: h.items.map((k) => ({ name: itemName.get(k) ?? k, why: h.why })) } : {}),
    ...(p.to === 'done' ? { applied: applied.length, rejected: items.filter((i) => i.status === 'rejected').length, changed: applied.filter((i) => i.op !== 'add').map((i) => i.name), batch: doc.batchId !== null } : {}),
  };
}
