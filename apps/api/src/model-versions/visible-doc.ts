import type { Actor, ModelSnapshotKind, Step } from '@neodb/domain';
import { canUserSeeDoc, type RulesCtx } from '@neodb/rules';
import { toApprovalDoc, type DocRow, type HistRow } from '../approvals/approvals.sql.js';

/**
 * 사본에 연결된 결재 문서 고르기(F-449 · TP2601-R2-01 — 계약 modelVersionsGetSnapshot 설명 · 설계 §13.2) — 목록 · 스냅샷 · 항목 응답이 같이 쓰는 한 규칙.
 * 한 사본에 문서가 여럿이면 호출자가 열람할 수 있는(@neodb/rules canUserSeeDoc) 문서 중 가장 최근(신청 시각 · 번호 내림차순)을 고른다. 없으면 null.
 * 응답 docId는 이 결과로만 채운다 — 볼 수 없는 문서 id를 내보내지 않는다.
 */
export interface DocWithHist { row: DocRow; hist: readonly HistRow[] }

const newer = (a: DocRow, b: DocRow): number => {
  const ta = new Date(a.createdAt).getTime(), tb = new Date(b.createdAt).getTime();
  if (ta !== tb) return tb - ta;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
};

export function visibleDocOf(ctx: RulesCtx, me: Actor | undefined, docs: readonly DocWithHist[]): DocRow | null {
  for (const d of [...docs].sort((x, y) => newer(x.row, y.row))) if (canUserSeeDoc(ctx, me, toApprovalDoc(d.row, d.hist))) return d.row;
  return null;
}

export const REVIEW_STEPS: readonly Step[] = ['da', 'biz', 'final'];

/**
 * 사본 종류(계약 ModelSnapshotKind) — 결재 중 = 진행 중 문서가 가리키는 사본 · 확정 = confirmed 버전의 snapshot_id · 나머지(반려 · 회수 · 이전 판) ended.
 */
export function snapshotKindOf(o: { snapshotId: string; version: { state: string; snapshotId: string | null } | null; docs: readonly DocRow[] }): ModelSnapshotKind {
  if (o.docs.some((d) => REVIEW_STEPS.includes(d.step))) return 'review';
  if (o.version?.state === 'confirmed' && o.version.snapshotId === o.snapshotId) return 'confirmed';
  return 'ended';
}

/**
 * 확정을 만든 문서(TP2604f-04 · D-063 보완) — 확정은 review 버전에서 마지막 승인 한 번으로만 일어난다(model-effects confirm: review → confirmed, 같은 트랜잭션에서
 * 그 문서가 step=done). 확정된 버전에는 확정 신청(state=edit 필요)도 다시 할 수 없으므로 같은 버전 사본에 done 문서가 생기는 길은 그 하나뿐이다.
 * 그래서 사본의 done 문서 중 가장 먼저 끝난 것(done_at → 신청 시각 → 번호 오름차순)이 확정을 만든 문서다. 반려 · 회수 문서는 고르지 않는다. 없으면(이전 판 자료) null.
 */
export function confirmingDocOf(docs: readonly DocWithHist[]): DocRow | null {
  const at = (r: DocRow) => new Date(r.doneAt ?? r.createdAt).getTime();
  const done = docs.map((d) => d.row).filter((r) => r.step === 'done');
  done.sort((x, y) => at(x) - at(y) || new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime() || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return done[0] ?? null;
}

/**
 * 열람 판정(F-449): 확정본은 모델 열람(호출 쪽이 영역 범위를 이미 봄)으로 허용 — docId는 그 확정을 만든 문서(confirmingDocOf, D-063 · TP2604f-04)로,
 * 호출자가 그 문서를 볼 수 있든 없든 같다(문서 내용은 approvalsGet이 따로 판정 — 못 보면 404). 확정을 만든 문서가 없으면(이전 판 자료) 볼 수 있는 문서, 그것도 없으면 null.
 * 결재 중 · 반려 · 회수 사본은 볼 수 있는 문서가 있어야(없으면 null → 404).
 */
export function snapshotAccess(ctx: RulesCtx, me: Actor | undefined, kind: ModelSnapshotKind, docs: readonly DocWithHist[]): { docId: string | null } | null {
  if (kind === 'confirmed') {
    const made = confirmingDocOf(docs);
    return { docId: made ? made.id : (visibleDocOf(ctx, me, docs)?.id ?? null) };
  }
  const seen = visibleDocOf(ctx, me, docs);
  return seen ? { docId: seen.id } : null;
}

/**
 * 사본 하나의 종류 · 열람 · docId(TP2602-05) — 목록(modelVersionsList)과 사본 조회(modelVersionsGetSnapshot)가 같이 쓰는 한 규칙.
 * 결재 중 사본은 진행 중 문서만으로, 그 밖(확정 · 끝남)은 연결 문서 전부(승인 · 반려 · 회수)에서 볼 수 있는 가장 최근 것을 고른다.
 */
export function snapshotDocAccess(
  ctx: RulesCtx, me: Actor | undefined, o: { snapshotId: string; version: { state: string; snapshotId: string | null } | null; docs: readonly DocWithHist[] },
): { kind: ModelSnapshotKind; docId: string | null } | null {
  const kind = snapshotKindOf({ snapshotId: o.snapshotId, version: o.version, docs: o.docs.map((d) => d.row) });
  const access = snapshotAccess(ctx, me, kind, kind === 'review' ? o.docs.filter((d) => REVIEW_STEPS.includes(d.row.step)) : o.docs);
  return access ? { kind, docId: access.docId } : null;
}
