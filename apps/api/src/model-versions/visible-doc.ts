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
 * 확정을 만든 문서(TP2604f-04 · D-063 보완) — 순서로 추측하지 않는다.
 * ① 그 사본의 done 문서가 하나뿐이면 그것(확정은 review 버전의 마지막 승인 한 번으로만 일어난다 — model-effects confirm).
 * ② 여럿이면(0009 이전 자료처럼 같은 버전 문서들이 한 사본에 이어진 경우) 이력에 마지막 단계 승인(act=approve · step=결재선 마지막 단계 — 확정 전이를 만든 승인)을
 *    남긴 문서가 하나로 정해질 때만 그것. ③ 그래도 하나로 못 정하면(또는 done이 없으면) null — 링크 없음.
 */
export function confirmingDocOf(docs: readonly DocWithHist[]): DocRow | null {
  const done = docs.filter((d) => d.row.step === 'done');
  if (done.length === 1) return done[0]!.row;
  const marked = done.filter((d) => {
    const last = d.row.line[d.row.line.length - 1];
    return !!last && d.hist.some((h) => h.act === 'approve' && h.step === last);
  });
  return marked.length === 1 ? marked[0]!.row : null;
}

/**
 * 열람 판정(F-449): 확정본은 모델 열람(호출 쪽이 영역 범위를 이미 봄)으로 허용 — docId는 그 확정을 만든 문서(confirmingDocOf, D-063 · TP2604f-04)로,
 * 호출자가 그 문서를 볼 수 있든 없든 같다(문서 내용은 approvalsGet이 따로 판정 — 못 보면 404). 확정을 만든 문서를 하나로 정할 수 없으면 null(링크 없음).
 * 결재 중 · 반려 · 회수 사본은 볼 수 있는 문서가 있어야(없으면 null → 404).
 */
export function snapshotAccess(ctx: RulesCtx, me: Actor | undefined, kind: ModelSnapshotKind, docs: readonly DocWithHist[]): { docId: string | null } | null {
  if (kind === 'confirmed') return { docId: confirmingDocOf(docs)?.id ?? null };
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

/**
 * 목록 docVisible(F-741 · T-P3-005 — 계약 ModelVersionSummary.docVisible): 호출자가 응답 docId 문서를 볼 수 있나(@neodb/rules canUserSeeDoc — 결재 상세와 같은 판정).
 * docId는 D-063 규칙(snapshotAccess) 그대로 두고 링크 여부만 이것으로 — 화면이 문서마다 approvalsGet(200/404)으로 판정하던 것을 대신한다. docId가 null이면 false.
 */
export function docVisibleOf(ctx: RulesCtx, me: Actor | undefined, docs: readonly DocWithHist[], docId: string | null): boolean {
  if (!docId) return false;
  const d = docs.find((x) => x.row.id === docId);
  return !!d && canUserSeeDoc(ctx, me, toApprovalDoc(d.row, d.hist));
}
