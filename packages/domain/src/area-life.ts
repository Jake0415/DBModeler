/**
 * T-P6-101 업무 영역 정리 계약 — 옮기기 · 복제 · 사용 중지 · 삭제(30일 보관) · 다시 사용 · 되살리기 · 영구 삭제 · 자동 영구 삭제 · 모두 옮기기 · 복제 · 모델러의 정리 요청.
 * 사양: 목업 system.html 160 ~ 330줄(softDelArea · reviveArea · purgeArea · reqWhy · plan) · assets/app.js 280 ~ 380줄(areaUse · areaActWhy · archiveArea · restoreArea · deleteArea ·
 * purgeExpiredAreas) · 600 ~ 660줄(moveAreaToSystem · copyAreaToSystem · relinkRefsIn · copyRefPlan) · model.html 262 · 421줄. 설계 §13.1(30일 뒤 영구 삭제) · W-6 · W-7 · D-094 2 · 4.
 * 판정 함수는 @neodb/rules area-life(areaLifeGate · areaRequestGate · areaBulkPlan), API 조각은 packages/api-client/contract/fragments/area-life.openapi.json.
 *
 * 상태 전이표(rules AREA_LIFE_NEXT):
 *   live ─off(사유 필수)→ off ─restore→ live
 *   live ─delete(이력 없음)→ deleted ─revive(예정일 전)→ live
 *                            deleted ─purge(확인 체크 · 이력 없음)→ (행 없음)
 *                            deleted ─auto_purge(예정일 지남 · 이력 없음 · 결재 중 아님, 감사 who ‘시스템’)→ (행 없음)
 *   live ─move(확정본 · 결재 문서 없음)→ live(다른 시스템) · live ─clone→ live(+ 대상 시스템에 v1 작업 중 복제본)
 * DB 칸(catalog.areas — 마이그레이션 0047): off · off_at · off_by · off_why(사용 중지 · 삭제 공통), deleted_at · deleted_by · purge_at(삭제만), copied_from(복제 원본).
 */
import type { ErrorCode } from './errors.js';
import { kstDate } from './expiry.js';

export const AREA_LIFE_STATES = ['live', 'off', 'deleted'] as const;
/** live 사용 · off 사용 중지(보관함 — 이력 있는 영역) · deleted 삭제(30일 보관 — 이력 없는 영역). 영구 삭제하면 행이 없다 */
export type AreaLifeState = (typeof AREA_LIFE_STATES)[number];

export const AREA_LIFE_ACTS = ['off', 'delete', 'restore', 'revive', 'purge', 'auto_purge', 'move', 'clone'] as const;
export type AreaLifeAct = (typeof AREA_LIFE_ACTS)[number];

/**
 * 영역의 이력(목업 app.js areaUse) — 서버가 실행 직전 다시 모은다.
 * confirmed = 확정본 있음(base ver > 0) · docs = 그 영역의 모델 확정 결재 문서 수(회수 · 반려 포함) · review = 지금 결재 중 ·
 * refBy = 이 영역을 참조하는 다른 영역 이름(사용 중지한 영역 포함 — X-05, 보관이면 이름 뒤 ‘(보관)’) · ents = 실체 엔터티 수(참조 제외)
 */
export interface AreaUse {
  confirmed: boolean;
  docs: number;
  review: boolean;
  refBy: string[];
  ents: number;
}

export const AREA_LIFE_DENY_REASONS = [
  'not_found', 'role_changed', 'no_perm', 'not_scope', 'review', 'review_request', 'is_off', 'is_deleted', 'not_off', 'not_deleted', 'has_history', 'needs_clone',
  'expired', 'not_expired', 'name_taken_restore', 'name_taken_revive', 'name_taken_move', 'name_taken_clone', 'why_required', 'why_too_long', 'name_required', 'name_too_long',
  'confirm_required', 'no_target', 'same_system', 'target_inactive', 'no_admin', 'not_modeler', 'admin_direct',
  'system_off', 'system_deleted',
] as const;
/** 막는 이유 — 오류 응답 detail.reason · 화면 흐리게 이유 */
export type AreaLifeDenyReason = (typeof AREA_LIFE_DENY_REASONS)[number];
/** 문구 자리표시 값 — name 영역 이름 · system 대상 시스템 이름 · purgeDate 예정일(YYYY-MM-DD) */
export interface AreaLifeMsgParams { name?: string; system?: string; purgeDate?: string | null; act?: AreaLifeAct }

/** F-1904 · D-196: 영역이 속한 시스템이 사용 중지 · 삭제(30일 보관)면 다시 사용 · 되살리기 이유(목업 app.js areaSysOffWhy — 동사는 영역 행위: revive = 되살릴, 그 밖 = 다시 사용할) */
const sysOffMsg = (deleted: boolean) => (p: AreaLifeMsgParams): string => {
  const can0 = p.act === 'revive' ? '되살릴' : '다시 사용할';
  return deleted
    ? `시스템 ‘${p.system ?? ''}’이(가) 삭제(30일 보관)돼 있어 이 영역을 ${can0} 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 되살리세요`
    : `시스템 ‘${p.system ?? ''}’이(가) 사용 중지돼 있어 이 영역을 ${can0} 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요`;
};

type DenyDef = { code: ErrorCode; msg: (p: AreaLifeMsgParams) => string };
const fixed = (code: ErrorCode, s: string): DenyDef => ({ code, msg: () => s });
/** 막는 이유 → 오류 코드 · 문구(목업 그대로). HTTP 상태는 domain httpStatusOf(code) */
export const AREA_LIFE_DENY: Readonly<Record<AreaLifeDenyReason, DenyDef>> = Object.freeze({
  not_found: fixed('NOT_FOUND', '업무 영역을 찾지 못했습니다 — 다른 곳에서 지웠을 수 있습니다'),
  role_changed: fixed('FORBIDDEN_STALE_PERMISSION', '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요'),
  no_perm: fixed('FORBIDDEN', '업무 영역 옮기기 · 복제 · 사용 중지 · 삭제는 Admin만 할 수 있습니다'),
  not_scope: fixed('FORBIDDEN_SCOPE', '내 담당 시스템의 영역만 정리를 요청할 수 있습니다'),
  review: fixed('LOCK_HELD', '결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요'),
  review_request: fixed('LOCK_HELD', '결재가 진행 중입니다 — 결재함에서 회수한 뒤 요청하세요'),
  is_off: fixed('CONFLICT_STATE', '사용 중지한 업무 영역입니다 — 다시 사용으로 바꾼 뒤에 하세요'),
  is_deleted: fixed('CONFLICT_STATE', '삭제(30일 보관)한 업무 영역입니다 — 되살린 뒤에 하세요'),
  not_off: fixed('CONFLICT_STATE', '사용 중지한 업무 영역이 아닙니다 — 새로고침하세요'),
  not_deleted: fixed('CONFLICT_STATE', '이미 되살렸거나 영구 삭제한 영역입니다 — 새로고침하세요'),
  has_history: fixed('CONFLICT_STATE', '확정본 · 결재 문서 · 참조 이력이 있어 삭제할 수 없습니다 — 사용 중지하세요'),
  needs_clone: fixed('CONFLICT_STATE', '확정본 · 결재 이력이 있어 옮길 수 없습니다 — 다른 시스템으로 복제하세요'),
  expired: { code: 'CONFLICT_STATE', msg: (p) => `보관 기간(30일)이 ${p.purgeDate ?? ''}에 끝나 되살릴 수 없습니다 — 자동 영구 삭제 대상입니다` },
  not_expired: fixed('CONFLICT_STATE', '보관 기간이 남아 있어 자동 영구 삭제하지 않습니다'),
  name_taken_restore: { code: 'CONFLICT_DUPLICATE', msg: (p) => `같은 이름 ‘${p.name ?? ''}’의 업무 영역이 있어 다시 쓸 수 없습니다 — 그 영역 이름을 먼저 바꾸세요` },
  name_taken_revive: { code: 'CONFLICT_DUPLICATE', msg: (p) => `같은 이름 ‘${p.name ?? ''}’의 업무 영역이 있어 되살릴 수 없습니다 — 그 영역 이름을 먼저 바꾸세요` },
  name_taken_move: { code: 'CONFLICT_DUPLICATE', msg: (p) => `${p.system ?? ''}에 같은 이름의 업무 영역이 있어 옮길 수 없습니다 — 먼저 [영역 정보 수정]으로 이름을 바꾸세요` },
  name_taken_clone: { code: 'CONFLICT_DUPLICATE', msg: (p) => `${p.system ?? ''}에 같은 이름의 업무 영역이 있습니다` },
  why_required: fixed('VALIDATION_REQUIRED_INPUT', '사유를 입력하세요'),
  why_too_long: fixed('VALIDATION_FORMAT', `사유는 ${1000}자까지 입력할 수 있습니다`),
  name_required: fixed('VALIDATION_REQUIRED_INPUT', '복제본 이름을 입력하세요'),
  name_too_long: fixed('VALIDATION_FORMAT', '복제본 이름은 100자까지 입력할 수 있습니다'),
  confirm_required: fixed('VALIDATION_REQUIRED_SELECT', '되돌릴 수 없다는 것을 확인해 주세요'),
  no_target: fixed('CONFLICT_STATE', '옮길 수 있는 시스템이 없습니다'),
  same_system: fixed('VALIDATION_FORMAT', '지금 시스템과 다른 시스템을 고르세요'),
  target_inactive: fixed('CONFLICT_STATE', '대상 시스템이 사용 중지 · 삭제되어 옮길 수 없습니다 — 다른 시스템을 고르세요'),
  no_admin: fixed('CONFLICT_STATE', '요청을 받을 Admin이 없습니다 — 기관 Admin에게 직접 알려 주세요'),
  /** 정리 요청(W-7)은 Admin이 아닌 모델러만(목업 system.html reqRole = !admin && modeler) — biz 단독은 model.edit가 있어도 못 보낸다 */
  not_modeler: fixed('FORBIDDEN', '업무 영역 정리 요청은 담당 시스템 모델러만 보낼 수 있습니다'),
  admin_direct: fixed('FORBIDDEN', 'Admin은 요청하지 않고 ⋯ 메뉴에서 직접 정리합니다'),
  system_off: { code: 'CONFLICT_STATE', msg: sysOffMsg(false) },
  system_deleted: { code: 'CONFLICT_STATE', msg: sysOffMsg(true) },
});
export const areaLifeDenyMsg = (r: AreaLifeDenyReason, p: AreaLifeMsgParams = {}): string => AREA_LIFE_DENY[r].msg(p);
/** 막힘 한 건 — 서버 오류 응답은 { code, message: msg, detail: { reason } } */
export interface AreaLifeDeny { reason: AreaLifeDenyReason; code: ErrorCode; msg: string }

/** 사유 · 이름 상한 */
export const AREA_LIFE_WHY_MAX = 1000;
export const AREA_NAME_MAX = 100;

/** 감사 act(목업 pushAudit) — 요청은 ‘업무 영역 사용 중지 요청’ · ‘업무 영역 삭제 요청’ */
export const AREA_LIFE_AUDIT: Readonly<Record<AreaLifeAct | 'request_off' | 'request_delete' | 'unassign', string>> = Object.freeze({
  off: '업무 영역 사용 중지',
  restore: '업무 영역 다시 사용',
  delete: '업무 영역 삭제(30일 보관)',
  revive: '업무 영역 되살리기',
  purge: '업무 영역 영구 삭제',
  auto_purge: '업무 영역 자동 영구 삭제',
  move: '업무 영역 시스템 이동',
  clone: '업무 영역 다른 시스템으로 복제',
  request_off: '업무 영역 사용 중지 요청',
  request_delete: '업무 영역 삭제 요청',
  unassign: '업무 담당자 할당 정리',
});
/** 자동 영구 삭제 감사의 한 사람(목업 audOf — who ‘시스템’ · whoId 'system') */
export const AREA_AUTO_PURGE_ACTOR = Object.freeze({ id: 'system', name: '시스템' });

/** 완료 알림(목업 reload 알림 · 토스트) */
export function areaLifeDone(act: AreaLifeAct, p: { name: string; system?: string; converted?: number }): string {
  const n = `‘${p.name}’`;
  switch (act) {
    case 'off': return `${n}을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다`;
    case 'restore': return `${n}을(를) 다시 씁니다`;
    case 'delete': return `${n}을(를) 삭제했습니다(30일 보관) · 보관함에서 되살릴 수 있습니다 · 감사 로그에 기록`;
    case 'revive': return `${n}을(를) 되살렸습니다 · 감사 로그에 기록`;
    case 'purge': case 'auto_purge': return `${n}을(를) 영구 삭제했습니다 · 감사 로그에 기록`;
    case 'move': return `${n}을(를) ${p.system ?? ''}(으)로 옮겼습니다${p.converted ? ` · 컬럼 타입 ${p.converted}개 변환` : ''} · 감사 로그에 기록`;
    case 'clone': return `${p.system ?? ''}에 복제본 ${n}을(를) 만들었습니다`;
  }
}

/** 모델 화면 진입(BH-model-003 · 527 — model.html 262줄) — 사용 중지 · 삭제한 영역은 조회 전용. why = 편집 도구 흐리게 이유(model.html 2605줄) */
export function areaOpenNotice(state: AreaLifeState, purgeDate: string | null): { toast: string; why: string } | null {
  if (state === 'live') return null;
  const why = '사용 중지 · 삭제한 업무 영역입니다';
  if (state === 'off') return { toast: '사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]', why };
  return { toast: `삭제한 업무 영역입니다(30일 보관${purgeDate ? ` · ${purgeDate} 영구 삭제` : ''}) — 조회 전용 · 되살리려면 시스템 홈 보관함에서 [되살리기]`, why };
}

/**
 * 저장 때 영역이 정리됨(BH-model-035 — model.html 421줄): 서버(collab)는 쓰지 않고 거절 이유 area_retired를 돌려주고,
 * 화면은 편집을 이 브라우저에 복구 사본으로 보관(키 dbm-recover:<사용자>:<영역>:v<버전>) · 상태 글 ‘영역 정리됨’. collab 거절 경로는 공동 편집(model-doc) 몫
 */
export const AREA_RETIRED_SAVE = Object.freeze({ reason: 'area_retired', toast: '이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다', state: '영역 정리됨' } as const);

/* ---------- 30일 보관 기한(설계 §13.1 · W-6 · F-903) ---------- */

/** 보관 기간 기본(목업 HOLD = 30) — 영역 · 시스템 삭제 공통 */
export const HOLD_DAYS_DEFAULT = 30;
/**
 * 시험 전용 설정 수단(F-903 · D-094 4 · D-123 ⑥과 같은 방식 — 시험용 경로가 아니라 설정값): 개발 · 시험 환경에서만 이 환경 변수로 보관 일수를 바꾼다.
 * -1 = 예정일이 어제(삭제 즉시 만료 — 자동 영구 삭제 시험), 0 = 오늘(내일 만료). 운영(NODE_ENV=production)은 늘 30일 — 보안을 낮추지 않는다.
 * 이미 삭제한 행의 예정일(purge_at)은 삭제 때 정해지고 설정을 바꿔도 그대로
 */
export const HOLD_DAYS_ENV = 'NEODB_HOLD_DAYS';
export function holdDays(raw: string | undefined, production: boolean): number {
  if (production || raw === undefined || raw.trim() === '') return HOLD_DAYS_DEFAULT;
  const n = Number(raw);
  return Number.isInteger(n) && n >= -1 && n <= HOLD_DAYS_DEFAULT ? n : HOLD_DAYS_DEFAULT;
}
const DAY_MS = 86_400_000;
/** 예정일 = 오늘(KST) + days일의 00:00 KST(purge_at에 저장 — 시스템 삭제 system-life purgeAtFromNow와 같은 식) */
export const holdPurgeAt = (now: Date, days: number): Date => new Date(Date.parse(`${kstDate(new Date(now.getTime() + days * DAY_MS))}T00:00:00+09:00`));
/** 예정일 표시(YYYY-MM-DD, KST) */
export const holdPurgeDate = (purgeAt: Date | null): string | null => (purgeAt ? kstDate(purgeAt) : null);
/** 예정일이 지났나 — 오늘(KST) > 예정일(목업 String(purgeAt) < isoToday()). 지난 날부터 되살릴 수 없고 자동 영구 삭제 대상 */
export const holdExpired = (purgeAt: Date | null, now: Date): boolean => !!purgeAt && kstDate(purgeAt) < kstDate(now);
/** 남은 일수(목업 leftDays — 0 아래는 0) */
export const holdLeftDays = (purgeAt: Date, now: Date): number =>
  Math.max(0, Math.round((Date.parse(`${kstDate(purgeAt)}T00:00:00Z`) - Date.parse(`${kstDate(now)}T00:00:00Z`)) / DAY_MS));
/** 보관함 삭제됨 행의 남은 기간 글(목업 leftTxt) */
export function holdLeftText(purgeAt: Date, now: Date): string {
  if (holdExpired(purgeAt, now)) return '보관 기간 지남 — Admin 확인 필요';
  const d = holdLeftDays(purgeAt, now);
  return d ? `${d}일 뒤 영구 삭제` : '오늘 영구 삭제';
}

/**
 * 자동 영구 삭제 정기 작업(worker 등록표에 둔다 — expiry EXPIRY_JOBS와 같은 방식). 주기는 pg-boss cron(UTC) — 매일 00:20 KST.
 * 시스템 홈을 열 때(누가 열든 — BH-system-071)도 같은 절차 한 번(API areaLifePurgeExpired). 각 영역은 자기 트랜잭션 — 하나가 막혀도 나머지는 한다
 */
export const AREA_PURGE_JOB = 'catalog.areas_purge';
export const AREA_PURGE_JOB_CRON = '20 15 * * *';

/**
 * 이력 있는 영역 · 시스템의 영구 삭제 정책 자리(F-431 — 사람 확인 항목). 지금은 block만 동작: 확정본 · 결재 문서 · 참조가 있는 영역은 영구 삭제하지 않는다(사용 중지로 남김).
 * keep_snapshots(스냅샷 · 산출물만 남기고 작업본 삭제) · anonymize(익명화)는 결정 뒤 계약을 다시 연다 — 설정값 이름만 둔다
 */
export const AREA_PURGE_HISTORY_POLICIES = ['block', 'keep_snapshots', 'anonymize'] as const;
export type AreaPurgeHistoryPolicy = (typeof AREA_PURGE_HISTORY_POLICIES)[number];
export const AREA_PURGE_HISTORY_POLICY_DEFAULT: AreaPurgeHistoryPolicy = 'block';
export const AREA_PURGE_HISTORY_POLICY_ENV = 'NEODB_PURGE_HISTORY_POLICY';

/* ---------- API 형식(조각 area-life.openapi.json과 같은 모양) ---------- */

/** 보관함 한 줄(BH-system-054 · 067 · 072) — 사용 중지 · 삭제됨 */
export interface AreaArchiveItem {
  id: string;
  name: string;
  description: string;
  systemCode: string;
  state: Exclude<AreaLifeState, 'live'>;
  /** 지금 버전 · 상태 */
  ver: number;
  verState: 'edit' | 'review' | 'confirmed';
  why: string;
  at: string;
  byName: string | null;
  /** 삭제됨만 — 예정일(YYYY-MM-DD) · 남은 기간 글 · 지남 */
  purgeDate: string | null;
  leftText: string | null;
  expired: boolean;
  rev: number;
}
/** system = 영역이 속한 시스템(F-1904 · D-196 — off · deleted면 화면이 [다시 사용] · [되살리기]를 흐리게 + 이유) */
export interface AreaArchive { off: AreaArchiveItem[]; deleted: AreaArchiveItem[]; holdDays: number; system: { name: string; state: AreaLifeState } }

/** 정리 창을 열 때의 미리보기(BH-system-045 · 046 · 050 · 067) — kind는 이력으로 정한다(rules areaCleanupKind) */
export interface AreaCleanupPreview {
  areaId: string;
  name: string;
  rev: number;
  kind: 'off' | 'delete';
  use: AreaUse;
  /** 삭제면 지금 지울 때의 예정일 */
  purgeDate: string | null;
  deny: AreaLifeDeny | null;
}
/**
 * 사용 중지 · 삭제 요청 본문 — 사용 중지는 사유 필수, 삭제는 선택. 영역 rev는 If-Match 헤더(어긋나면 409 CONFLICT_STALE_REVISION — 다른 API와 같은 방식).
 * kind는 화면이 본 정리 종류(areaCleanupKind) — 서버는 다시 모은 이력으로 판정한다: 삭제인데 그 사이 이력이 생겼으면 409 CONFLICT_STATE(has_history)
 */
export interface AreaCleanupBody { kind: 'off' | 'delete'; why: string }
/** 다시 사용 · 되살리기는 본문 없음(If-Match만) */
export interface AreaPurgeBody { confirm: boolean }
export interface AreaLifeResult { areaId: string; name: string; state: AreaLifeState | 'gone'; purgeDate: string | null; rev: number | null; message: string }

/** 옮기기 · 복제 미리보기(BH-system-033 ~ 039 · 037 영향 목록) */
export interface AreaMovePreview {
  areaId: string;
  name: string;
  rev: number;
  mode: 'move' | 'clone';
  /** 복제 이유 — 확정본 · 결재 이력 */
  cloneWhy: '확정본' | '결재 이력' | null;
  /** 대상 후보 — 지금 시스템을 뺀 사용 시스템, 가장 최근 등록 먼저(첫째가 기본 선택) */
  targets: Array<{ code: string; name: string; dbms: string }>;
  target: string | null;
  typeChanges: number;
  /**
   * 변환 불가 타입 ‘엔터티.속성 타입’ — 경고 자료일 뿐 옮기기 · 복제를 막지 않는다(TP6101-06 · BH-system-037 · 목업 system.html 214 · 221줄):
   * 화면은 ‘그대로 남습니다 — 옮긴 뒤 대상 타입을 고르거나 대용량 문자(L)로 바꾸세요’ 경고 + 대상 시스템 매핑 링크(datatypes.html?sys=대상#map)를 보이고,
   * 실행은 그 속성의 타입을 바꾸지 않은 채 옮긴다(converted에 넣지 않음)
   */
  typeBlocked: string[];
  /**
   * 옮기기만 — 시스템이 달라져 끊길 참조를 방향별로(TP6101-07 · 목업 system.html 211 · 212줄):
   * refsIn = 들어오는 참조(이 영역을 참조하는 원래 시스템 영역 이름 — 그 영역들 쪽 참조가 끊긴다),
   * refsOut = 나가는 참조 중 끊길 것(이 영역이 참조하던, 원래 시스템에 남는 영역 이름 — 대상 시스템에 그 영역의 복제본이 없음),
   * refsRelink = 나가는 참조 중 대상 시스템의 복제본(copied_from = 그 영역, 사용 중)으로 다시 이을 영역 이름(목업 moveAreaToSystem copies · Y-03 — 복제본은 확정본이 없어 ‘대기’로 이어짐).
   * 복제는 셋 다 빈 목록 — refsKeep(먼저 복제한 영역으로 다시 이을 수) · refsLost(빠질 수)를 쓴다
   */
  refsIn: string[];
  refsOut: string[];
  refsRelink: string[];
  refsKeep: number;
  refsLost: number;
  /** 대상 시스템에 모델러가 없다 */
  noModeler: boolean;
  deny: AreaLifeDeny | null;
}
/** 옮기기 · 복제 — 영역 rev는 If-Match. 복제는 Idempotency-Key로 한 번만 만든다 */
export interface AreaMoveBody { target: string }
export interface AreaCloneBody { target: string; name: string }
/**
 * 옮기기 결과(TP6101-07 · 목업 moveAreaToSystem) — converted = 바꾼 컬럼 타입 수(변환 불가는 그대로 — 넣지 않음),
 * relinked = 대상 복제본으로 다시 이은 나가는 참조 수, unassigned = 지운 업무 담당자 영역 할당(user_areas) 수(FB-7 · F7-04 — 0보다 크면 감사 unassign 한 건)
 */
export interface AreaMoveResult { areaId: string; target: string; converted: number; relinked: number; unassigned: number; message: string }
export interface AreaCloneResult { areaId: string; cloneId: string; name: string; target: string; converted: number; relinked: number; dropped: number; message: string }

/** 모두 옮기기 · 복제 계획 행(BH-system-057) */
export interface AreaBulkPlanRow {
  order: number;
  areaId: string;
  name: string;
  action: 'move' | 'clone' | 'skip';
  why: '확정본' | '결재 이력' | null;
  skipWhy: string | null;
  typeChanges: number;
  refsKeep: number;
  refsLost: number;
}
export interface AreaBulkPlan { from: string; target: string; rows: AreaBulkPlanRow[]; owners: Array<{ id: string; name: string }>; planHash: string }
/** 실행 본문 — planHash가 지금 계획과 다르면 409 CONFLICT_STALE_REVISION(다시 계산해 보여 준다). owners = 담당 시스템도 함께(BH-system-060), offOriginals = 복제 원본 사용 중지 */
export interface AreaBulkBody { target: string; planHash: string; owners: boolean; offOriginals: boolean }
/** planHash가 지금 계획과 다를 때 409 CONFLICT_STALE_REVISION 응답(detail.reason = plan_changed — 막는 이유 목록 밖, 화면은 새 계획을 다시 보여 준다) */
export const AREA_BULK_PLAN_CHANGED = Object.freeze({ code: 'CONFLICT_STALE_REVISION', reason: 'plan_changed', msg: '계획을 만든 뒤 영역이 바뀌었습니다 — 새 계획을 확인한 뒤 다시 하세요' } as const);
export interface AreaBulkResult {
  rows: Array<{ areaId: string; name: string; result: 'ok' | 'fail' | 'skip'; text: string; openId: string | null }>;
  relinked: number;
  /** 원래 시스템에 남은 사용 중 영역 수 — 0이면 시스템 사용 중지 안내(BH-system-063) */
  left: number;
}

/** 모델러 정리 요청(W-7) — 알림 · 감사만(요청 기록 표 없음) */
export interface AreaRequestBody { why: string }
export interface AreaRequestResult { kind: 'off' | 'delete'; to: number; message: string }

/** 자동 영구 삭제 결과(누가 열든 — 지운 영역 세부는 area.manage가 있을 때만, 아니면 건수만) */
export interface AreaPurgedItem { areaId: string; name: string; systemCode: string }
export interface AreaPurgeExpiredResult { purged: AreaPurgedItem[]; count: number }
