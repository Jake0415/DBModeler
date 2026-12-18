/**
 * 시스템 홈 업무 영역 정리(T-P6-402 · D-094) — 판정 · 문구(목업 docs/ux/mockups/system.html 167 ~ 344줄 · rules area-life · domain AREA_LIFE_DENY).
 * 화면 컴포넌트(AreaLifeDialogs.tsx)는 이 함수들만 써서 문구를 만든다 — 단위 시험(apps/web/test/system-area-life.test.ts)이 목업 문구를 본다.
 */
import type { Area, AreaBulkPlanRow, AreaBulkResult, AreaMovePreview, AreaUse } from '@neodb/api-client';
import { AREA_LIFE_DENY, AREA_LIFE_DENY_REASONS, type AreaLifeDenyReason, type ApiError } from '@neodb/domain';
import { isPwChangeOnly, type Failed } from '../../session/authError';
import { actorRefused } from '../../session/actor';

/** 정리 행위(화면) — request = 모델러의 Admin에게 요청(W-7), bulk = 모두 옮기기 · 복제 */
export type LifeAct = 'move' | 'clone' | 'off' | 'delete' | 'restore' | 'revive' | 'purge' | 'request' | 'bulk';

export const HOLD = 30;
export const REVIEW_BLOCK = AREA_LIFE_DENY.review.msg({});
export const REVIEW_REQ_BLOCK = AREA_LIFE_DENY.review_request.msg({});
export const NOT_SCOPE_REQ = AREA_LIFE_DENY.not_scope.msg({});
export const LIFE_ROLE_CHANGED = AREA_LIFE_DENY.role_changed.msg({});
export const ADMIN_ONLY = 'Admin만 할 수 있습니다';
export const WHY_REQUIRED = AREA_LIFE_DENY.why_required.msg({});
export const CONFIRM_REQUIRED = AREA_LIFE_DENY.confirm_required.msg({});
export const NO_TARGET = '옮길 수 있는 시스템이 없습니다';
/** 옮기기 · 복제 창을 열지 못함(미리보기 실패) — 목업 근거 없음, 실패 알림 형식(머리 — 다음 행동) */
export const MOVE_OPEN_FAIL = '옮기기 · 복제 창을 열지 못했습니다 — 새로고침한 뒤 다시 하세요';

/** 실행 실패 알림(목업 am-go · ao-go · ap-go · 보관함 · 요청) */
export const LIFE_FAIL: Readonly<Record<LifeAct, string>> = Object.freeze({
  move: '옮기지 못했습니다 — 이름이 겹치거나 상태가 바뀌었습니다',
  clone: '복제하지 못했습니다 — 새로고침한 뒤 다시 하세요',
  off: '사용 중지하지 못했습니다 — 상태가 바뀌었습니다',
  delete: '삭제하지 못했습니다 — 상태가 바뀌었습니다',
  restore: '다시 쓰지 못했습니다 — 상태가 바뀌었습니다',
  revive: AREA_LIFE_DENY.not_deleted.msg({}),
  purge: '영구 삭제하지 못했습니다 — 상태가 바뀌었습니다',
  request: '요청을 보내지 못했습니다 — 새로고침한 뒤 다시 하세요',
  bulk: '처리하지 못했습니다 — 새로고침한 뒤 다시 하세요',
});

/**
 * 503 area_doc_pending은 두 경우에 온다(같은 detail.reason — TP6402-04):
 * ① 실행 전 막힘(D-185 — 작업본 포트 미구성): 서버는 트랜잭션 전에 막아 아무것도 바꾸지 않았다. 문구 = apps/api area-life-plan.ts AREA_DOC_PENDING_MSG.
 * ② 결과 확인 대기(T-P6-303 TP6303-02 docUnsettled): 작업본 반영 · 되돌림 결과를 아직 모른다 — 바뀌었을 수 있다.
 * 둘을 가르는 응답 근거는 문구뿐이다. ①의 문구와 정확히 같을 때만 ‘바꾸지 않았다’고 하고, 그 밖(②의 문구 · 문구 없음 · 다른 문구)은 결과 불명으로 본다.
 */
export const DOC_NOT_STARTED_MSG = '작업본 변경 준비 중 — 잠시 뒤 다시 시도하세요';
/** ① 목업 실패 알림의 머리(‘…하지 못했습니다’)는 그대로 두고, 이유만 사실대로 바꾼다(‘이름이 겹치거나’처럼 틀린 이유를 보이지 않음) */
export const docPendingText = (act: LifeAct): string => `${LIFE_FAIL[act].split(' — ')[0]} — 작업본을 바꾸는 기능이 아직 준비되지 않았습니다 · 아무것도 바꾸지 않았습니다`;
const ACT_WORD: Readonly<Record<LifeAct, string>> = Object.freeze({ move: '옮기기', clone: '복제', off: '사용 중지', delete: '삭제', restore: '다시 사용', revive: '되살리기', purge: '영구 삭제', request: '요청', bulk: '모두 처리' });
/** ② 결과 불명 — 실패라고도 성공이라고도 하지 않고 결과 확인을 안내한다 */
export const docUnsettledText = (act: LifeAct): string => `${ACT_WORD[act]} 결과를 아직 확인하지 못했습니다 — 바뀌었을 수 있으니 잠시 뒤 목록에서 결과를 확인해 주세요`;

export type LifeFailure =
  | { kind: 'session' }
  | { kind: 'actor' }
  /** 창 안 경고 배너 + 실행 버튼 비활성(결재 중 — BH-system-039 · 050) */
  | { kind: 'blocked'; text: string }
  /** 입력 칸 오류(사유 · 복제본 이름 · 확인 칸) */
  | { kind: 'field'; text: string }
  | { kind: 'toast'; text: string }
  /** 결과 불명(503 area_doc_pending — 실행 전 막힘 문구가 아님, TP6402-04): 같은 입력으로 다시 실행하게 두지 않고 결과 확인을 안내 */
  | { kind: 'unsettled'; text: string };

const reasonOf = (e: ApiError | undefined): AreaLifeDenyReason | null => {
  const v = (e?.detail as { reason?: unknown } | undefined)?.reason;
  return typeof v === 'string' && (AREA_LIFE_DENY_REASONS as readonly string[]).includes(v) ? (v as AreaLifeDenyReason) : null;
};
const rawReason = (e: ApiError | undefined): string | null => {
  const v = (e?.detail as { reason?: unknown } | undefined)?.reason;
  return typeof v === 'string' ? v : null;
};

/** 정리 응답 오류 → 화면 처리(목업 문구). 서버 문구는 domain AREA_LIFE_DENY와 같아 막는 이유가 오면 그 문구를 쓴다 */
export function lifeFail(r: Failed | undefined, act: LifeAct): LifeFailure {
  if (!r) return { kind: 'toast', text: LIFE_FAIL[act] };
  const { status, error: e } = r;
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  if (actorRefused(r)) return { kind: 'actor' };
  if (status === 503 && rawReason(e) === 'area_doc_pending') return e.message === DOC_NOT_STARTED_MSG ? { kind: 'toast', text: docPendingText(act) } : { kind: 'unsettled', text: docUnsettledText(act) };
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return { kind: 'toast', text: LIFE_ROLE_CHANGED };
  const why = reasonOf(e);
  if (why === 'review' || why === 'review_request') return { kind: 'blocked', text: e.message || AREA_LIFE_DENY[why].msg({}) };
  if (why === 'why_required' || why === 'why_too_long' || why === 'confirm_required' || why === 'name_required' || why === 'name_too_long') return { kind: 'field', text: e.message };
  if (act === 'bulk' && status === 403) return { kind: 'toast', text: ADMIN_ONLY };
  // 다른 곳에서 먼저 처리됨 — 행 rev가 바뀐 것(If-Match)도 같은 안내(목업 reviveArea · restoreArea · purgeArea)
  if (e.code === 'CONFLICT_STALE_REVISION' && (act === 'revive' || act === 'purge')) return { kind: 'toast', text: AREA_LIFE_DENY.not_deleted.msg({}) };
  if (e.code === 'CONFLICT_STALE_REVISION' && act === 'restore') return { kind: 'toast', text: AREA_LIFE_DENY.not_off.msg({}) };
  if (e.code === 'CONFLICT_STALE_REVISION' && act === 'bulk') return { kind: 'toast', text: e.message || LIFE_FAIL.bulk };
  // 옮기기 · 복제 · 삭제는 목업 실패 알림 하나(이름이 겹치거나 상태가 바뀜 — 실행 중 실패)
  if (act === 'move' || act === 'clone' || act === 'delete' || act === 'off') return { kind: 'toast', text: LIFE_FAIL[act] };
  if (why && status < 500) return { kind: 'toast', text: e.message || AREA_LIFE_DENY[why].msg({}) };
  return { kind: 'toast', text: LIFE_FAIL[act] };
}

/* ---------- 보관함 — 시스템 사용 중지 · 삭제(F-1904 · D-196) ---------- */
/** 영역의 시스템이 사용 중지 · 삭제(30일 보관)면 [다시 사용] · [되살리기]의 이유(목업 app.js areaSysOffWhy — 서버 409 system_off · system_deleted와 같은 문구), 켜져 있으면 '' */
export function archSysWhy(sys: { name: string; state: 'live' | 'off' | 'deleted' } | undefined, act: 'restore' | 'revive'): string {
  if (!sys || sys.state === 'live') return '';
  return AREA_LIFE_DENY[sys.state === 'deleted' ? 'system_deleted' : 'system_off'].msg({ system: sys.name, act });
}
/** 서버가 시스템 상태로 막았는지(그 사이 시스템이 꺼짐 — 보관함을 다시 읽어 흐리게) */
export const isSysBlocked = (r: Failed | undefined): boolean => {
  const v = reasonOf(r?.error);
  return v === 'system_off' || v === 'system_deleted';
};

/* ---------- ⋯ 메뉴 ---------- */
/**
 * 메뉴가 열릴 때 서버 미리보기가 오기 전 이력 짐작(목업 areaHasHistory) — 확정 · 결재 중 · v2 이상 · 신청 시각이 있으면 이력 있음.
 * Admin은 정리 미리보기(areasCleanupPreview — 결재 문서 · 참조까지)가 오면 그 값으로 바꾼다
 */
export const guessHistory = (a: Pick<Area, 'version' | 'submittedAt'>): boolean => a.version.state !== 'edit' || a.version.ver > 1 || a.version.baseVer != null || !!a.submittedAt;
export const offItemText = (hist: boolean): string => (hist ? '사용 중지…' : '삭제(30일 보관)…');
export const reqItemText = (hist: boolean): string => `Admin에게 ${hist ? '사용 중지' : '삭제'} 요청…`;

/* ---------- 사용 중지 · 삭제 창 ---------- */
export const offTitle = (name: string, hist: boolean): string => (hist ? `‘${name}’ 사용 중지` : `‘${name}’ 삭제(30일 보관)`);
/** 이력 사실(목업 facts) — ‘확정본 v1 · 결재 문서 1건 · 참조하는 영역 …’ */
export function historyFacts(u: AreaUse, baseVer: number | null): string {
  return [u.confirmed ? `확정본 v${baseVer ?? 1}` : '', u.docs ? `결재 문서 ${u.docs}건` : '', u.refBy.length ? `참조하는 영역 ${u.refBy.join(', ')}` : ''].filter(Boolean).join(' · ');
}
export const offDoneText = (name: string): string => `‘${name}’을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다`;
export const deleteDoneText = (name: string, purgeDate: string | null): string => `‘${name}’을(를) 삭제했습니다 — 보관함 › 삭제된 영역에서 ${purgeDate ?? ''}까지 되살릴 수 있습니다 · 감사 로그에 기록`;
export const cloneWhyText = (sysName: string, copyName: string): string => `‘${sysName}’ 시스템으로 복제함 — 복제본 ‘${copyName}’`;

/* ---------- 옮기기 · 복제 창 ---------- */
export const moveTitle = (mode: 'move' | 'clone'): string => (mode === 'clone' ? '다른 시스템으로 복제' : '다른 시스템으로 옮기기');
export const dbmsWord = (dbms: string): string => dbms.split(' ')[0] ?? dbms;
export const typeLine = (n: number, dbms: string): string => (n ? `컬럼 타입 ${n}개를 ${dbmsWord(dbms)}에 맞게 바꿉니다(예: VARCHAR2 → VARCHAR)` : '컬럼 타입은 그대로입니다(같은 DBMS)');
export const versionLine = (mode: 'move' | 'clone'): string => `${mode === 'clone' ? '복제본은 v1 작업 중으로 시작하고 확정 결재를 다시 받습니다' : '버전 · 작업 내용은 그대로입니다'} · 감사 로그에 남습니다`;
/** 영향 목록 중 참조 줄(방향별 — TP6101-07). danger = 끊기거나 빠짐 */
export function refLines(p: Pick<AreaMovePreview, 'mode' | 'refsIn' | 'refsOut' | 'refsRelink' | 'refsKeep' | 'refsLost'>): Array<{ text: string; danger: boolean }> {
  const out: Array<{ text: string; danger: boolean }> = [];
  if (p.mode === 'move') {
    if (p.refsIn.length) out.push({ text: `이 영역을 참조하는 영역 ${p.refsIn.join(', ')} — 시스템이 달라져 참조가 끊깁니다`, danger: true });
    if (p.refsOut.length) out.push({ text: `이 영역이 참조하던 ${p.refsOut.join(', ')} — 원래 시스템에 남아 참조가 끊깁니다`, danger: true });
    if (p.refsRelink.length) out.push({ text: `이 영역이 참조하던 ${p.refsRelink.join(', ')} — 대상 시스템의 복제본으로 다시 잇습니다`, danger: false });
    return out;
  }
  if (p.refsKeep || p.refsLost) {
    const keep = p.refsKeep ? `${p.refsKeep}개는 먼저 복제한 영역으로 다시 잇고` : '';
    const lost = p.refsLost ? `${p.refsLost}개는 빠집니다 — 참조하던 영역을 먼저 복제하면 이어집니다` : '';
    out.push({ text: `참조 ${keep}${keep && lost ? ', ' : ''}${lost}`, danger: p.refsLost > 0 });
  }
  return out;
}
export const blockedTypeLine = (list: readonly string[], sysName: string): string =>
  `변환 불가 ${list.length}개 — ${list.slice(0, 3).join(', ')}${list.length > 3 ? ' 외' : ''}: ${sysName}에 없는 타입(DBMS 전용 · 시스템 전용 · 매핑 없음)이라 그대로 남습니다. 옮긴 뒤 대상 타입을 고르거나 대용량 문자(L)로 바꾸세요 — `;
export const moveDoneText = (name: string, sysName: string, converted: number): string => `‘${name}’을(를) ${sysName}(으)로 옮겼습니다${converted ? ` · 컬럼 타입 ${converted}개 변환` : ''} · 감사 로그에 기록`;
export const cloneDoneText = (sysName: string, name: string, converted: number, dropped: number): string =>
  `${sysName}에 ‘${name}’을(를) 복제했습니다 — v1 작업 중${converted ? ` · 컬럼 타입 ${converted}개 변환` : ''}${dropped ? ` · 참조 ${dropped}개 제외` : ''}`;
export const cloneDupText = (sysName: string): string => `${sysName}에 같은 이름의 업무 영역이 있습니다`;
/** 대상 후보 — 서버는 최근 등록 먼저, 목록은 목업처럼 등록 순(맨 끝이 가장 최근 = 기본 선택 — X-08) */
export const targetsInOrder = <T>(newestFirst: readonly T[]): T[] => [...newestFirst].reverse();

/* ---------- 보관함 ---------- */
export const archSummary = (n: number): string => `보관함 ${n} — 사용 중지 · 삭제한 업무 영역`;
export const ARCH_EMPTY: Readonly<Record<'all' | 'off' | 'del', [string, string]>> = Object.freeze({
  all: ['보관함이 비어 있습니다', '사용 중지한 영역은 여기서 다시 쓰고, 삭제한 영역은 30일 동안 여기서 되살립니다.'],
  off: ['사용 중지한 업무 영역이 없습니다', '확정본 · 결재 이력이 있는 영역을 사용 중지하면 여기에 이력과 함께 남습니다.'],
  del: ['삭제된 업무 영역이 없습니다', `이력 없는 영역을 삭제하면 여기에 ${HOLD}일 동안 남고, 그 뒤 자동으로 영구 삭제됩니다.`],
});
export const archNext = (manage: boolean, modeler: boolean): string =>
  manage ? '영역 정리는 업무 영역 행 끝 ⋯에서 합니다.' : modeler ? '정리가 필요한 영역은 행 끝 ⋯ › [Admin에게 요청]으로 부탁합니다.' : '';
export const ARCH_DEL_NOTE = `삭제된 영역은 ${HOLD}일 동안 보관한 뒤 자동으로 영구 삭제됩니다. 이름은 영구 삭제될 때까지 이 시스템에서 다시 쓸 수 없습니다.`;
/** 처리 시각 ‘12/18 14:03’(KST — 목업 stamp) */
export function archStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const k = new Date(d.getTime() + 9 * 3_600_000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
}
export const restoreDoneText = (name: string): string => `‘${name}’을(를) 다시 씁니다`;
export const reviveDoneText = (name: string): string => `‘${name}’을(를) 되살렸습니다 — 삭제하기 전 그대로입니다 · 감사 로그에 기록`;
export const purgeDoneText = (name: string): string => `‘${name}’을(를) 영구 삭제했습니다 · 감사 로그에 기록`;
/** 영구 삭제 창 본문(목업 ap-body) — ents를 모르면 수를 지어내지 않는다 */
export function purgeBody(ents: number | null, purgeDate: string | null, leftDays: number | null): { head: string; rest: string } {
  const when = purgeDate ? ` 기다리면 ${purgeDate}(${leftDays ? `${leftDays}일 뒤` : '오늘'})에 자동으로 영구 삭제됩니다.` : '';
  return { head: '지금 영구 삭제하면 되돌릴 수 없습니다.', rest: ` ${ents == null ? '엔터티와' : `엔터티 ${ents}개와`} 작업 내용이 모두 지워집니다.${when} 감사 로그에는 남습니다.` };
}
/** 남은 날(KST 날짜끼리) */
export function daysUntil(purgeDate: string | null, today: string): number | null {
  if (!purgeDate) return null;
  const a = Date.parse(`${purgeDate}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.max(0, Math.round((a - b) / 86_400_000));
}
export const autoPurgedText = (names: readonly string[]): string => `보관 기간(30일)이 지난 삭제 영역 ${names.length}개를 자동으로 영구 삭제했습니다 — ${names.join(', ')} · 감사 로그에 기록`;

/* ---------- 정리 요청(W-7) ---------- */
export const reqTitle = (name: string, hist: boolean): string => `‘${name}’ ${hist ? '사용 중지' : '삭제'} 요청`;
export const reqBody = (hist: boolean): string => {
  const what = hist ? '사용 중지' : '삭제';
  return `업무 영역 ${what}는 Admin만 할 수 있습니다. 요청을 보내면 Admin에게 알림이 가고, Admin이 이 화면에서 확인한 뒤 처리합니다.${hist ? '' : ' 삭제한 영역은 30일 동안 보관함에 남아 되살릴 수 있습니다.'}`;
};
export const reqDoneText = (name: string, kind: 'off' | 'delete'): string => `Admin에게 ‘${name}’ ${kind === 'off' ? '사용 중지' : '삭제'} 요청을 보냈습니다 · 감사 로그에 기록`;

/* ---------- 모두 옮기기 · 복제 ---------- */
export function bulkActionText(r: Pick<AreaBulkPlanRow, 'action' | 'skipWhy' | 'why'>): { text: string; sub?: string; danger?: boolean } {
  if (r.action === 'skip') return { text: `건너뜀 — ${r.skipWhy ?? ''}`, danger: true };
  if (r.action === 'clone') return { text: '복제', sub: `— ${r.why ?? '확정본'} 있음 · 확정 결재 다시 받음` };
  return { text: '옮기기' };
}
export const bulkRefText = (keep: number, lost: number): string => (keep || lost ? `이음 ${keep}${lost ? ` · 빠짐 ${lost}` : ''}` : '—');
export function bulkWarn(rows: readonly Pick<AreaBulkPlanRow, 'action'>[], sysName: string): { n: number; text: string } {
  const todo = rows.filter((r) => r.action !== 'skip');
  const clones = todo.filter((r) => r.action === 'clone').length;
  return { n: todo.length, text: `한 번 더 누르면 ${todo.length}개 영역을 ${sysName}(으)로 처리합니다${clones ? ` — 복제한 ${clones}개는 확정 결재를 다시 받습니다` : ''}.` };
}
export function bulkHead(res: AreaBulkResult): string {
  const n = (k: 'ok' | 'fail' | 'skip') => res.rows.filter((r) => r.result === k).length;
  return `처리 결과 — 완료 ${n('ok')} · 실패 ${n('fail')} · 건너뜀 ${n('skip')}`;
}
export const bulkOwnersText = (names: readonly string[]): string => `담당 시스템도 함께 옮기기 — ${names.join(', ')}에게 대상 시스템 담당을 더합니다`;
export const bulkLeftText = (fromName: string, left: number): string => `${fromName}에 남은 업무 영역 ${left}개 — 행 끝 ⋯에서 하나씩 정리한 뒤 시스템을 정리합니다.`;
export const bulkRenameText = (fromName: string, toName: string): string => `원래 이름 ‘${fromName}’을 새 시스템에 쓰려면: 이 시스템을 사용 중지한 뒤 [시스템 정보]에서 ‘${toName}’의 이름을 바꿉니다(코드는 바꾸지 않습니다).`;

/* ---------- 삭제 · 사용 중지한 시스템(BH-system-073) ---------- */
export function sysGoneNote(state: 'deleted' | 'stopped'): string {
  return state === 'deleted' ? '삭제된 시스템(30일 보관)입니다 — 업무 영역을 열거나 만들 수 없습니다.' : '사용 중지한 시스템입니다 — 업무 영역을 열거나 만들 수 없습니다.';
}
/** 설정 권한 없는 역할이 삭제 · 사용 중지한 시스템 주소로 왔을 때 — 이름을 모르면 이름 부분만 뺀다(조정자 답 — F-1839) */
export function sysRedirectText(fromName: string | null, state: 'deleted' | 'stopped', toName: string): string {
  const what = state === 'deleted' ? '삭제됨(30일 보관)' : '사용 중지됨';
  return `요청한 시스템${fromName ? ` ‘${fromName}’은(는)` : '은'} ${what} — 지금은 ‘${toName}’을(를) 엽니다`;
}
