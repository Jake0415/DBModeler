import {
  AREA_LIFE_DENY, AREA_LIFE_WHY_MAX, AREA_NAME_MAX, holdExpired, holdPurgeDate,
  type AreaBulkPlanRow, type AreaLifeAct, type AreaLifeDeny, type AreaLifeDenyReason, type AreaLifeMsgParams, type AreaLifeState, type AreaUse,
} from '@neodb/domain';

/**
 * T-P6-101 업무 영역 정리 판정 — 형 · 문구는 @neodb/domain area-life.ts. 화면(흐리게 + 이유)과 서버(실행 직전 다시 판정 — X-04)가 같은 함수를 쓴다.
 * 목업: app.js areaUse · areaHasHistory · areaActWhy · archiveArea · restoreArea · deleteArea · purgeExpiredAreas · moveAreaToSystem · copyAreaToSystem,
 * system.html softDelArea · reviveArea · purgeArea · reqWhy · plan · order.
 */

/** 이력 = 확정본 · 결재 문서 · 다른 영역의 참조(목업 areaHasHistory) — 결재 중(review)은 따로 막는다 */
export const areaHasHistory = (u: AreaUse): boolean => u.confirmed || u.docs > 0 || u.refBy.length > 0;
/** ⋯ 메뉴 · 정리 창이 무엇을 할지 — 이력 있으면 사용 중지, 없으면 삭제(30일 보관)(목업 system.html 184 · 226줄) */
export const areaCleanupKind = (u: AreaUse): 'off' | 'delete' => (areaHasHistory(u) ? 'off' : 'delete');
/** 다른 시스템으로: 확정본 · 결재 문서가 있으면 복제, 아니면 옮기기(참조만 있으면 옮긴다 — 목업 moveAreaToSystem u.confirmed || u.docs) */
export const areaMoveMode = (u: AreaUse): 'move' | 'clone' => (u.confirmed || u.docs > 0 ? 'clone' : 'move');

/** DB 칸 → 상태(deleted_at이 먼저 — 삭제할 때도 off를 켠다) */
export const areaLifeState = (r: { off: boolean; deletedAt: Date | string | null }): AreaLifeState => (r.deletedAt ? 'deleted' : r.off ? 'off' : 'live');

/** 상태 전이표 — 'gone' = 행을 지운다(영구 삭제) */
export const AREA_LIFE_NEXT: Readonly<Record<AreaLifeState, Partial<Record<AreaLifeAct, AreaLifeState | 'gone'>>>> = Object.freeze({
  live: { off: 'off', delete: 'deleted', move: 'live', clone: 'live' },
  off: { restore: 'live' },
  deleted: { revive: 'live', purge: 'gone', auto_purge: 'gone' },
});
export const areaLifeNext = (s: AreaLifeState, act: AreaLifeAct): AreaLifeState | 'gone' | null => AREA_LIFE_NEXT[s][act] ?? null;

/**
 * 판정 입력 — 서버는 잠근 영역 행 · 다시 모은 이력으로 채운다.
 * canManage = 실행 직전 area.manage(저장소의 지금 계정 · 역할 — 목업 liveCan), roleChanged = 화면이 본 역할과 지금 역할이 다름(서버는 세션 sess_rev · FORBIDDEN_STALE_PERMISSION 경로).
 * nameTaken = 이름 겹침 — restore · revive: 같은 시스템의 사용 중(삭제 아님) 영역, move: 대상 시스템의 모든 영역(보관 포함 — X-10), clone: 대상 시스템의 모든 영역(cloneName 기준).
 * target = 옮기기 · 복제 대상(null = 고를 다른 사용 시스템이 없음) · same = 지금 시스템 · active = 사용 중(사용 중지 · 삭제 아님)
 */
export interface AreaLifeGateInput {
  exists: boolean;
  state: AreaLifeState;
  use: AreaUse;
  canManage: boolean;
  roleChanged: boolean;
  now: Date;
  purgeAt: Date | null;
  name?: string;
  why?: string | null;
  confirm?: boolean;
  nameTaken?: boolean;
  target?: { code: string; name: string; active: boolean; same: boolean } | null;
  cloneName?: string;
  /** F-1904 · D-196: 영역이 속한 시스템(없으면 보지 않음 — 지금 동작). 사용 중지 · 삭제(30일 보관)면 다시 사용 · 되살리기를 막는다(시스템을 함께 켜지 않음) */
  system?: { name: string; state: AreaLifeState } | null;
}

const deny = (reason: AreaLifeDenyReason, p: AreaLifeMsgParams = {}): AreaLifeDeny => ({ reason, code: AREA_LIFE_DENY[reason].code, msg: AREA_LIFE_DENY[reason].msg(p) });

/** 상태가 이 행위를 못 받을 때의 이유 */
function stateDeny(act: AreaLifeAct, s: AreaLifeState): AreaLifeDeny {
  if (act === 'restore') return deny('not_off');
  if (act === 'revive' || act === 'purge' || act === 'auto_purge') return deny('not_deleted');
  return deny(s === 'off' ? 'is_off' : 'is_deleted');
}

/**
 * 실행 직전 판정(null = 해도 됨). 순서: 없음 → (자동이 아니면) 권한 바뀜 → Admin 아님 → (다시 사용 · 되살리기가 아니면) 결재 중 → 상태 전이 → 행위별 조건.
 * 자동 영구 삭제(auto_purge)는 누가 열든 돈다 — 권한을 보지 않고, 예정일 · 결재 중 · 이력만 본다(이력 · 결재 중이면 건드리지 않음 — Admin이 처리).
 */
export function areaLifeGate(act: AreaLifeAct, i: AreaLifeGateInput): AreaLifeDeny | null {
  return gate(act, i, false);
}

/**
 * 미리보기(GET — 정리 창 · 옮기기 · 복제 창을 열 때) 판정(TP6101-05): 권한 · 결재 중 · 상태 · 이력 · 대상 · 이름 겹침(되돌리기 · 옮기기)만 본다.
 * 사유 · 복제 이름 · 확인 체크는 GET에 없으므로 실행 판정(areaLifeGate)에서만 본다 — 목업 system.html 209 · 226 · 263줄(창은 입력란을 열고 제출 때 검사).
 * 복제 미리보기는 이름 겹침으로 막지 않는다(TP6101-RR1-02 — 목업 210줄 nameHit = !copy): 겹침은 실행 때 제출한 복제 이름으로 name_taken_clone(254줄)
 */
export function areaLifePreviewGate(act: AreaLifeAct, i: AreaLifeGateInput): AreaLifeDeny | null {
  return gate(act, i, true);
}

/** preview = 실행 때만 보는 입력 검사(사유 · 복제 이름 · 되돌릴 수 없음 확인)를 건너뛴다 */
function gate(act: AreaLifeAct, i: AreaLifeGateInput, preview: boolean): AreaLifeDeny | null {
  if (!i.exists) return deny('not_found');
  if (act !== 'auto_purge') {
    if (i.roleChanged) return deny('role_changed');
    if (!i.canManage) return deny('no_perm');
  }
  // F-1904 · D-196: 권한 다음에 시스템 상태(목업 areaActWhy → areaSysOffWhy)
  if ((act === 'restore' || act === 'revive') && i.system && i.system.state !== 'live') {
    return deny(i.system.state === 'deleted' ? 'system_deleted' : 'system_off', { system: i.system.name, act });
  }
  if (act !== 'restore' && act !== 'revive' && i.use.review) return deny('review');
  if (!areaLifeNext(i.state, act)) return stateDeny(act, i.state);
  const p: AreaLifeMsgParams = { name: i.name, system: i.target?.name, purgeDate: holdPurgeDate(i.purgeAt) };
  const why = (i.why ?? '').trim();
  switch (act) {
    case 'off':
      if (preview) return null;
      if (!why) return deny('why_required');
      if (why.length > AREA_LIFE_WHY_MAX) return deny('why_too_long');
      return null;
    case 'delete':
      if (areaHasHistory(i.use)) return deny('has_history');
      if (!preview && why.length > AREA_LIFE_WHY_MAX) return deny('why_too_long');
      return null;
    case 'restore':
      return i.nameTaken ? deny('name_taken_restore', p) : null;
    case 'revive':
      if (holdExpired(i.purgeAt, i.now)) return deny('expired', p);
      return i.nameTaken ? deny('name_taken_revive', p) : null;
    case 'purge':
      if (areaHasHistory(i.use)) return deny('has_history');
      return i.confirm || preview ? null : deny('confirm_required');
    case 'auto_purge':
      if (!holdExpired(i.purgeAt, i.now)) return deny('not_expired');
      return areaHasHistory(i.use) ? deny('has_history') : null;
    case 'move':
    case 'clone': {
      const t = i.target;
      if (!t) return deny('no_target');
      if (t.same) return deny('same_system');
      if (!t.active) return deny('target_inactive');
      if (act === 'move') {
        if (areaMoveMode(i.use) === 'clone') return deny('needs_clone');
        return i.nameTaken ? deny('name_taken_move', p) : null;
      }
      const nm = (i.cloneName ?? '').trim();
      if (!preview && !nm) return deny('name_required');
      if (!preview && nm.length > AREA_NAME_MAX) return deny('name_too_long');
      // TP6101-RR1-02: 복제 이름 겹침은 실행 때 제출한 이름(cloneName)으로만 — 미리보기는 고친 이름이 없어 막지 않는다(목업 system.html 210 · 254줄)
      if (preview) return null;
      return i.nameTaken ? deny('name_taken_clone', p) : null;
    }
  }
}

/**
 * 모델러의 Admin에게 정리 요청(W-7 — 목업 system.html reqRole · reqWhy · 242줄). 권한표(PERMS)는 그대로 두고 요청 전용으로 판정한다(TP6101-04):
 * Admin이 아닌(canManage = area.manage 없음) 모델러(modeler = 지금 역할에 modeler)만, 그 영역에 model.edit(canEditArea — 담당 범위)가 있을 때 보낸다.
 * biz 단독은 model.edit가 있어도 not_modeler, Admin(모델러 겸임 포함)은 직접 정리하므로 admin_direct. admins = 받을 Admin 수(사용 중 · area.manage). 사유 필수(1000자까지)
 */
export interface AreaRequestGateInput { exists: boolean; roleChanged: boolean; canManage: boolean; modeler: boolean; canEditArea: boolean; review: boolean; admins: number; why: string }
export function areaRequestGate(i: AreaRequestGateInput): AreaLifeDeny | null {
  if (!i.exists) return deny('not_found');
  if (i.roleChanged) return deny('role_changed');
  if (i.canManage) return deny('admin_direct');
  if (!i.modeler) return deny('not_modeler');
  if (!i.canEditArea) return deny('not_scope');
  if (i.review) return deny('review_request');
  const why = i.why.trim();
  if (!why) return deny('why_required');
  if (why.length > AREA_LIFE_WHY_MAX) return deny('why_too_long');
  return i.admins > 0 ? null : deny('no_admin');
}

/** 모두 옮기기 · 복제 처리 순서 — 참조되는 영역 먼저(깊이 우선, 고리는 처음 만난 곳에서 끊음 · 목록 밖 참조는 무시 — 목업 order) */
export function areaBulkOrder(areas: ReadonlyArray<{ id: string; refsTo: readonly string[] }>): string[] {
  const by = new Map(areas.map((a) => [a.id, a]));
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const r of by.get(id)!.refsTo) if (by.has(r)) visit(r);
    out.push(id);
  };
  for (const a of areas) visit(a.id);
  return out;
}

/**
 * 계획 행(목업 plan) — 입력은 처리 순서대로. deny = 그 영역의 move 판정(대상 · 이름 조건 밖 — 권한 · 결재 중 · 상태), nameHit = 대상 시스템에 같은 이름 영역(copiedFromThis = 그 영역이 이 영역의 복제본).
 * 막히면 건너뜀(이유 글), 아니면 확정본 · 결재 문서 있으면 복제 · 없으면 옮기기
 */
export interface AreaBulkFacts {
  id: string;
  name: string;
  use: AreaUse;
  deny: AreaLifeDeny | null;
  nameHit: { copiedFromThis: boolean } | null;
  typeChanges: number;
  refsKeep: number;
  refsLost: number;
}
export function areaBulkPlan(facts: readonly AreaBulkFacts[], targetName: string): AreaBulkPlanRow[] {
  return facts.map((f, i) => {
    const clone = areaMoveMode(f.use) === 'clone';
    const why = clone ? (f.use.confirmed ? '확정본' : '결재 이력') : null;
    const skipWhy = f.deny ? f.deny.msg : f.nameHit ? `${targetName}에 같은 이름 ‘${f.name}’이 있음${f.nameHit.copiedFromThis ? '(이미 복제함)' : ''}` : null;
    return {
      order: i + 1, areaId: f.id, name: f.name, action: skipWhy ? 'skip' : clone ? 'clone' : 'move', why, skipWhy,
      typeChanges: f.typeChanges, refsKeep: f.refsKeep, refsLost: f.refsLost,
    };
  });
}
/** [모두 처리] 켬 — 건너뜀 아닌 행이 하나라도 있을 때(BH-system-059) */
export const areaBulkRunnable = (rows: readonly AreaBulkPlanRow[]): boolean => rows.some((r) => r.action !== 'skip');
