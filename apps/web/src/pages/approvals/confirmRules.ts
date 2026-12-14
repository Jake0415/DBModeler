/**
 * 결재함 › 확인 요청 탭(T-P4-106) — 관리 변경 확인 요청(org.admin_requests)의 화면 판정 · 문구.
 * 기준: 목업 approvals.html 205 ~ 248줄(canARbox · drawAR · decide · drawBoxes) · 행 BH-approvals-004 · 143 ~ 156.
 * - 확인 가능 · 확인할 수 없는 이유는 서버가 행마다 준 canConfirm · deny만 읽는다(rules canConfirmAdminRequest — 화면에서 다시 판정하지 않음).
 * - 자동 취소는 서버 상태값(expired)만 읽는다. 남은 일 수는 서버가 준 until(자동 취소 시각)까지 — 기한 7일을 화면에서 세지 않는다.
 */
import type { Me } from '@neodb/api-client';
import { ADMIN_REQUEST_DENY_TEXT, ADMIN_REQUEST_FIELD_LABEL, ROLE_NAME, adminRequestStatusLabel, type ApiError, type Role } from '@neodb/domain';
import { canNow } from '../../session/access';
import { failureSentence } from '../../session/failure';
import type { AdminRequest } from '../settings/org/orgApi';

/** 목록 위 안내(목업 227줄) */
export const AR_NOTE = '관리 변경은 결재 문서와 따로 셉니다 — 결재 기한 · 준수율 집계에 들어가지 않습니다. 신청자와 역할을 받는 사람은 확인할 수 없습니다.';
/** 볼 요청이 없을 때(목업 228줄) */
export const AR_EMPTY = '확인할 관리 변경이 없습니다 — 새 요청이 오면 홈과 알림에 보입니다';

/** 확인 요청 목록을 부를 수 있는 권한(계약 orgListAdminRequests perm) — 없으면 /me/admin-requests(나를 신청자 · 받는 사람으로 한 것)만 */
export const arListPerm = (me: Me, today: string): boolean => canNow(me, 'admin.confirm', today) || canNow(me, 'users', today) || canNow(me, 'settings', today);
/** 박스 버튼(목업 canARbox 218줄) — 권한이 있거나 나를 받는 사람으로 한 요청이 있으면 */
export const canArBox = (me: Me, today: string, mine: readonly Pick<AdminRequest, 'target'>[] | undefined): boolean =>
  arListPerm(me, today) || !!mine?.some((r) => r.target === me.id);

/** 박스 숫자 — 내가 확인할 수 있는 대기 수(0이면 숫자 없음). 목록 권한이 있으면 서버 waitMine */
export function arBoxCount(items: readonly Pick<AdminRequest, 'status' | 'canConfirm'>[] | undefined, waitMine?: number): string {
  const n = waitMine ?? (items ?? []).filter((r) => r.status === 'wait' && r.canConfirm).length;
  return n > 0 ? String(n) : '';
}

/** 대기가 먼저(서버도 대기 먼저 · 최근 순 — 받은 차례를 그 안에서 지킨다) */
export const arSorted = <T extends Pick<AdminRequest, 'status'>>(items: readonly T[]): T[] =>
  items.map((r, i) => [r, i] as const).sort((a, b) => Number(b[0].status === 'wait') - Number(a[0].status === 'wait') || a[1] - b[1]).map((x) => x[0]);

/**
 * 링크 대상(주소 ar=)의 확인 상태 — 목록 조회 상태(성공 · 오류 · 다시 읽기 · 다음 쪽 실패)와 떼어 본다(TP4106-R02).
 * - none: ar= 없음 · found: 읽은 목록 또는 상세 API에서 찾음 · notFound: 없음 · 볼 수 없음이 확정(→ 첫 요청, 목업 223줄)
 * - pending: 아직 모름(목록 첫 쪽을 읽기 전 · 상세 API 응답 전) · error: 상세 API 실패(→ 오류 + 다시 시도)
 * pending · error 동안에는 첫 요청을 대신 보이지 않는다 — 그 사이 [확인]이 첫 요청을 처리하지 않게(BH-approvals-145).
 */
export type ArLinkState = 'none' | 'pending' | 'found' | 'notFound' | 'error';
export function arLinkState(o: {
  ar: string | null;
  /** 읽은 목록에 그 요청이 있다 */
  inList: boolean;
  /** 목록 첫 쪽을 한 번이라도 읽었다(목록 캐시가 있다 — 그 뒤 다시 읽기 · 다음 쪽이 실패해도 그대로) */
  listRead: boolean;
  /** 목록 권한 — 읽은 쪽 밖이면 상세 API로 확인한다. 없으면 내 신청 목록이 전부라 목록에 없으면 없음 */
  perm: boolean;
  /** 상세 API 결과 — undefined = 아직 응답 없음, null = 없음 · 볼 수 없음(404) */
  one: AdminRequest | null | undefined;
  oneFailed: boolean;
}): ArLinkState {
  if (!o.ar) return 'none';
  if (o.inList) return 'found';
  if (!o.listRead) return 'pending';
  if (!o.perm) return 'notFound';
  if (o.one !== undefined) return o.one ? 'found' : 'notFound';
  return o.oneFailed ? 'error' : 'pending';
}

/** 주소 ar= → 고를 요청(없거나 볼 수 없으면 첫 요청 — 목업 223줄) */
export function arPick<T extends Pick<AdminRequest, 'id' | 'no'>>(items: readonly T[], ar: string | null): T | null {
  if (ar) {
    const hit = items.find((r) => r.id === ar || r.no === ar);
    if (hit) return hit;
  }
  return items[0] ?? null;
}

/** 상태 배지 이름 */
export const arStatusText = (s: AdminRequest['status']): string => adminRequestStatusLabel(s);

/** 자동 취소까지 남은 일(목업 232줄 — 올림, 0 아래로 가지 않음) */
export function arDaysLeft(until: string, nowMs: number): number {
  const t = Date.parse(until);
  return Number.isNaN(t) ? 0 : Math.max(0, Math.ceil((t - nowMs) / 86_400_000));
}

/** 대기 중인데 확인 버튼 대신 보일 문구 — 서버 deny(없으면 신청자 · 받는 사람 · 그 밖 순으로 목업 233줄) */
export function arDenyText(r: Pick<AdminRequest, 'status' | 'canConfirm' | 'deny' | 'requester' | 'target'>, meId: string): string | null {
  if (r.status !== 'wait' || r.canConfirm) return null;
  if (r.deny && r.deny in ADMIN_REQUEST_DENY_TEXT) return ADMIN_REQUEST_DENY_TEXT[r.deny as keyof typeof ADMIN_REQUEST_DENY_TEXT];
  return ADMIN_REQUEST_DENY_TEXT[r.requester === meId ? 'self_request' : r.target === meId ? 'self_target' : 'no_perm'];
}

/** 시스템 코드 → 표시 이름(못 찾으면 undefined — 코드를 그대로 보인다) */
export type SysNameOf = (code: string) => string | undefined;
/** 상세 표 한 칸의 값 글(목업 val 226줄 — 담당 시스템은 sysNames(‘, ’), 모델 확정 최종 승인 대상도 이름을 찾으면 이름) */
export function arValText(k: string, v: unknown, sysName: SysNameOf = () => undefined): string {
  const list = Array.isArray(v) ? (v as unknown[]).map(String) : [];
  const sys = (c: string) => sysName(c) ?? c;
  switch (k) {
    case 'roles':
      return list.map((x) => ROLE_NAME[x as Role] ?? x).join(' · ') || '조회만';
    case 'systems':
      return list.map(sys).join(', ') || '—';
    case 'areas':
      return list.join(' · ') || '—';
    case 'finalDict':
      return v ? '사전 최종 승인 켬' : '사전 최종 승인 끔';
    case 'selfAppr':
      return v ? '자기 승인 허용' : '자기 승인 비허용';
    case 'finalModel':
      return Object.entries((v ?? {}) as Record<string, boolean>)
        .map(([a, x]) => `${sys(a)} ${x === false ? '끔' : '켬'}`)
        .join(' · ');
    default:
      return v === undefined || v === null ? '—' : String(v);
  }
}
const FIELD_ORDER = Object.keys(ADMIN_REQUEST_FIELD_LABEL);
const emptyList = (v: unknown) => !Array.isArray(v) || v.length === 0;
/**
 * 항목 · 지금 · 바뀐 뒤 표의 줄 — after에 있는 칸을 목업 표 차례(역할 · 담당 시스템 · … — domain ADMIN_REQUEST_FIELD_LABEL)로.
 * 서버 저장(jsonb)은 칸 차례를 지키지 않는다. 할당 업무 영역은 목업 표에 없는 칸이라 전후 모두 비었으면 줄을 두지 않는다.
 */
export function arFieldRows(r: Pick<AdminRequest, 'before' | 'after'>, sysName?: SysNameOf): Array<{ k: string; label: string; before: string; after: string }> {
  const b = (r.before ?? {}) as Record<string, unknown>;
  const a = (r.after ?? {}) as Record<string, unknown>;
  const rank = (k: string) => (FIELD_ORDER.includes(k) ? FIELD_ORDER.indexOf(k) : FIELD_ORDER.length);
  return Object.keys(a)
    .filter((k) => !(k === 'areas' && emptyList(a[k]) && emptyList(b[k])))
    .sort((x, y) => rank(x) - rank(y))
    .map((k) => ({ k, label: (ADMIN_REQUEST_FIELD_LABEL as Record<string, string>)[k] ?? k, before: arValText(k, b[k], sysName), after: arValText(k, a[k], sysName) }));
}

export type ArKind = 'ok' | 'no' | 'wd';
/** 끝낸 뒤 알림(목업 243줄) */
export function arDoneText(kind: ArKind, no: string): string {
  return kind === 'ok' ? `${no}를 확인하고 적용했습니다 · 감사 로그에 남았습니다` : kind === 'no' ? `${no}를 거절했습니다` : `${no} 확인 요청을 취소했습니다`;
}
export const AR_ALREADY = '이미 처리된 요청입니다';
export const AR_RACE = '그 사이 처리된 요청입니다';
export const AR_NO_PERM = '지금 계정으로는 확인할 수 없습니다';
export const AR_NOT_REQ = '신청한 사람만 요청을 취소할 수 있습니다';
export const AR_STALE = '신청 뒤 값이 바뀌어 적용하지 않았습니다 — 신청자에게 다시 신청하도록 알렸습니다';

/** 처리 전 다시 확인(목업 decide 235 ~ 236줄) — 다시 읽은 요청으로. 막히면 문구 · 색 */
export function arPrecheck(kind: ArKind, x: Pick<AdminRequest, 'status' | 'canConfirm' | 'requester'> | undefined, meId: string): { text: string; tone: 'info' | 'danger' } | null {
  if (!x || x.status !== 'wait') return { text: AR_ALREADY, tone: 'info' };
  if (kind !== 'wd' && !x.canConfirm) return { text: AR_NO_PERM, tone: 'danger' };
  if (kind === 'wd' && x.requester !== meId) return { text: AR_NOT_REQ, tone: 'danger' };
  return null;
}

/**
 * 처리 응답 실패 → 문구 · 색 · 목록 다시 읽기. 409 already_decided · 낡은 판(CONFLICT_STALE_REVISION) = 이미 처리됨(거절은 사유를 쓰는 사이 — ‘그 사이’),
 * 409 stale = 값이 바뀌어 적용 안 함(서버가 상태를 저장함), 403 · 404(볼 수 없음 — 존재 숨김) = 권한 문구.
 * 내 이름 · 부서 요청 취소(profile — orgWithdrawMyProfileRequest): 404(지금 대기 요청 없음) · 409 request_changed(다른 요청) = 이미 처리됨.
 */
export function arFailOf(
  kind: ArKind,
  status: number,
  e: Pick<ApiError, 'code' | 'message'> & { detail?: unknown },
  o: { profile?: boolean } = {},
): { text: string; tone: 'info' | 'danger'; reload: boolean } {
  const reason = (e.detail as { reason?: string } | undefined)?.reason;
  if (status === 409 && e.code === 'CONFLICT_STATE' && reason === 'stale') return { text: AR_STALE, tone: 'danger', reload: true };
  if (status === 409 && (e.code === 'CONFLICT_STALE_REVISION' || (e.code === 'CONFLICT_STATE' && (reason === 'already_decided' || reason === 'request_changed'))))
    return { text: kind === 'no' ? AR_RACE : AR_ALREADY, tone: 'info', reload: true };
  if (o.profile && kind === 'wd' && status === 404) return { text: AR_ALREADY, tone: 'info', reload: true };
  if (status === 403 || status === 404) return { text: kind === 'wd' ? AR_NOT_REQ : AR_NO_PERM, tone: 'danger', reload: true };
  return { text: failureSentence('처리하지 않았습니다', e), tone: 'danger', reload: false };
}
