/**
 * 모델 화면(SC-31) 규칙 — 순수 함수. 주소 · 영역 고르기 · 버전 배지 · 편집 판정(canUser 하나 — R-17) · 실행 시점 확인 · 저장 표시 · 접속자 글 · 크기 경고 ·
 * 기본값 형식(BH-model-286 ~ 288) · 길이 칸. 문구는 목업 model.html · behaviors(model.json) 그대로, 조사는 josa 꼴(F-012).
 * 편집 역할 문구는 PERMS(model.edit = 모델러 · 업무 담당자 — FB-7a)를 따른다(목업 ‘모델러 역할만’과 다름 — 지시서대로 PERMS 우선, 보고).
 */
import type { Area, Me, ModelVersion, System } from '@neodb/api-client';
import { ROLE_NAME, areaOpenNotice, type Actor, type Role } from '@neodb/domain';
import { PERMS, canUser } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../../session/access';
import { josa, josaM } from '../system/areaRules';
import { hhmmOf, type ConnState, type LockReason, type Participant, type SaveState } from './collabPort';

/* ---------- 주소 ---------- */
export interface ModelSearch {
  area: string | null;
  focus: string | null;
  attr: number | null;
  perf: number | null;
  rels: number | null;
}
const intOf = (v: string | null): number | null => (v !== null && /^\d+$/.test(v) ? Number(v) : null);
export function parseModelSearch(search: string): ModelSearch {
  const q = new URLSearchParams(search);
  return { area: q.get('area') || null, focus: q.get('focus') || null, attr: intOf(q.get('attr')), perf: intOf(q.get('perf')), rels: intOf(q.get('rels')) };
}
/** area가 없거나 모를 때 — 편집할 수 있는 첫 영역, 없으면 첫 영역(BH-model-001) */
export const pickArea = (areas: readonly Area[], canEdit: (a: Area) => boolean): Area | null => areas.find(canEdit) ?? areas[0] ?? null;

/* ---------- 버전 배지 ---------- */
export function verBadge(v: ModelVersion): { text: string; title: string } {
  if (v.state === 'review') return { text: `v${v.ver} 검토 중`, title: `v${v.ver} 확정 신청됨 — 결재 중` };
  if (v.state === 'confirmed') return { text: `v${v.ver} 확정본`, title: `v${v.ver} 확정본` };
  return { text: `v${v.ver} 작업 중`, title: v.baseVer ? `v${v.baseVer} 확정본 기준` : '확정본 없음 — 첫 작업 버전' };
}

/* ---------- 편집 판정 ---------- */
export type DimCause = 'scope' | 'off' | 'review' | 'confirmed' | 'port';
export type EditAccess =
  | { state: 'show'; ver: number; sysName: string }
  | { state: 'hidden'; ver: number; sysName: string; head: '조회 전용'; tip: string }
  | { state: 'dim'; ver: number; sysName: string; cause: DimCause; reason: string; banner?: { text: string; href: string }; openToast?: string };

const editRoles = (): string => (PERMS.find((p) => p.id === 'model.edit')?.roles ?? []).map((r) => ROLE_NAME[r as Role] ?? r).join(' · ');
/** 편집 역할이 없을 때 — 목업 433 · #ban-view 툴팁(역할 이름은 PERMS에서) */
export const noRoleText = (): string => `모델 편집은 ${editRoles()} 역할만 할 수 있습니다`;

const DIM_REASON: Record<Exclude<DimCause, 'port'>, string> = {
  scope: '담당 시스템이 아니라 편집할 수 없습니다',
  off: '사용 중지한 업무 영역이라 편집할 수 없습니다',
  review: '검토 중이라 편집할 수 없습니다',
  confirmed: '확정본은 고칠 수 없습니다',
};
/** 모델 화면 범위 밖 403의 필요한 것(model.html 292 · BH-model-002) — DDL · 산출물의 NEED_VIEW와 다르다 */
export const NEED_MODEL = '이 시스템 조회 범위(내 담당 시스템)';
export const OFF_TOAST = '사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]';

/**
 * 삭제(30일 보관)된 영역인가(BH-model-527 — domain AreaLifeState · areaOpenNotice). 지금 areasGet · areasList는 삭제된 영역을 주지 않아(F-1836 삭제 영역 읽기 API 대기)
 * 응답에 상태 칸(lifeState = 'deleted' · purgeDate)이 실려 올 때만 판정한다 — 칸이 없으면 삭제로 짐작하지 않는다
 */
export function deletedAreaOf(a: Area): { purgeDate: string | null } | null {
  const x = a as Area & { lifeState?: unknown; purgeDate?: unknown };
  if (x.lifeState !== 'deleted') return null;
  return { purgeDate: typeof x.purgeDate === 'string' ? x.purgeDate : null };
}

export interface AccessInput {
  me: Me;
  today: string;
  system: System;
  area: Area;
  /** 포트가 정한 조회 전용 이유 */
  readOnly: string | null;
  lock: { reason: LockReason; ver?: number } | null;
  /** 시스템 코드 → 이름(담당 밖 띠 ‘내 담당 시스템(통합ERP)’ — model.html 2876 sysNames). 모르는 코드는 코드 그대로 */
  sysNames?: ReadonlyMap<string, string>;
}

/**
 * 편집 = model.edit(담당 시스템) 그리고 버전이 작업 중 그리고 포트 readOnly 아님.
 * 역할이 아예 없으면 숨김(같은 사람의 담당 시스템을 이 시스템으로 바꿔 물어도 못 하면), 지금만 못 하면 흐리게 + 이유(R-17).
 */
export function editAccessOf(i: AccessInput): EditAccess {
  const actor = meToActor(i.me);
  const ctx = rulesCtxFor(actor, i.today);
  const t = { system: i.system.code };
  const base = { ver: i.area.version.ver, sysName: i.system.name };
  if (!canUser(ctx, actor, 'model.edit', t)) {
    const inThis: Actor = { ...actor, systems: [i.system.code] };
    if (!canUser(rulesCtxFor(inThis, i.today), inThis, 'model.edit', t)) {
      const roles = i.me.roleNames.length ? i.me.roleNames.join(' · ') : '없음';
      return { ...base, state: 'hidden', head: '조회 전용', tip: `조회 전용 — ${noRoleText()} · 지금 역할: ${roles}` };
    }
    const mine = i.me.systems.length ? i.me.systems.map((c) => i.sysNames?.get(c) ?? c).join(', ') : '없음';
    return {
      ...base,
      state: 'dim',
      cause: 'scope',
      reason: DIM_REASON.scope,
      banner: { text: `조회 전용 — 내 담당 시스템(${mine})에 ${josaM(i.system.name, '이/가')} 없습니다.`, href: `/mypage?req=sys&sys=${encodeURIComponent(i.system.code)}` },
    };
  }
  const gone = deletedAreaOf(i.area);
  if (gone) {
    const n = areaOpenNotice('deleted', gone.purgeDate);
    return { ...base, state: 'dim', cause: 'off', reason: n?.why ?? DIM_REASON.off, openToast: n?.toast };
  }
  if (i.area.off) return { ...base, state: 'dim', cause: 'off', reason: DIM_REASON.off, openToast: OFF_TOAST };
  if (i.area.version.state === 'review') return { ...base, state: 'dim', cause: 'review', reason: DIM_REASON.review };
  if (i.area.version.state === 'confirmed') return { ...base, state: 'dim', cause: 'confirmed', reason: DIM_REASON.confirmed };
  if (i.readOnly) return { ...base, state: 'dim', cause: 'port', reason: i.readOnly };
  return { ...base, state: 'show' };
}

/** 도구 툴팁 — 흐리면 끝에 ‘— <이유>’(BH-model-095) */
export const toolTip = (title: string, a: EditAccess): string => (a.state === 'dim' ? `${title} — ${a.reason}` : title);

/** 편집을 시작할 때마다 다시 보는 실행 시점 확인 — 막으면 토스트 이유, 되면 null(BH-model-426 ~ 433) */
/** 편집 역할은 남은 채 역할 · 담당이 바뀜(BH-model-427) */
/** 사용 기한이 지난 계정(T-P4-305 · F-1239) — 로그인 화면 문구(login.html 89줄 · SSO_ACCOUNT_EXPIRED)와 같은 안내 */
const ACCOUNT_EXPIRED = '사용 기한이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요';
const ROLE_CHANGED ='다른 탭에서 계정 · 역할이 바뀌었습니다';
export function runtimeBlock(a: EditAccess, lock: AccessInput['lock']): string | null {
  if (lock) {
    switch (lock.reason) {
      case 'stale-tab':
        return '다른 탭에서 이 버전을 먼저 저장했습니다 — 덮어쓰지 않도록 편집을 막았습니다. 새로고침하세요';
      case 'revoked':
        return '편집 권한이 바뀌었습니다(다른 탭에서 역할 · 담당 시스템이 회수됨) — 새로고침하면 조회 전용으로 열립니다';
      case 'expired':
        return ACCOUNT_EXPIRED;
      case 'role-changed':
        return `${ROLE_CHANGED} — 새로고침한 뒤 다시 하세요`; // 목업 app.js 2501 liveRoleChanged
      case 'area-gone':
        return '이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되었습니다 — 최신 상태로 다시 여세요';
      case 'review':
        return `이 업무 영역의 상태가 바뀌었습니다(v${a.ver} 확정 신청됨) — 최신 상태로 다시 여세요`;
      case 'confirmed':
        return `이 업무 영역의 상태가 바뀌었습니다(v${a.ver}은 확정됨) — 최신 상태로 다시 여세요`;
      case 'next':
        return `이 업무 영역의 상태가 바뀌었습니다(v${a.ver}은 확정됨 · 지금 v${lock.ver ?? a.ver + 1} 작업 중) — 최신 상태로 다시 여세요`;
    }
  }
  if (a.state === 'show') return null;
  if (a.state === 'hidden') return noRoleText();
  switch (a.cause) {
    case 'scope':
      return `담당 시스템에 ${josa(a.sysName, '이/가')} 없어 조회만 할 수 있습니다`;
    case 'confirmed':
      return `확정본은 고칠 수 없습니다 — [v${a.ver + 1} 작업 시작]으로 다음 작업 버전을 여세요`;
    case 'review':
      return '검토 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 다음 작업 버전에서 편집하세요';
    default:
      return a.reason;
  }
}

/** 저장 · 잠김 사유별 토스트(BH-model-032 ~ 035) — kept면 ‘보관했습니다’, 아니면 화면에만 있음 */
export function lockToast(lock: { reason: LockReason; ver?: number }, ver: number, kept: boolean): string {
  const keep = kept ? '이 브라우저에 복구 사본으로 보관했습니다(마이페이지 › 복구 사본)' : '이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다';
  switch (lock.reason) {
    case 'stale-tab':
      return kept
        ? '다른 탭에서 이 버전을 먼저 저장했습니다 — 이 탭의 편집은 서버에 저장하지 않고 이 브라우저에 보관했습니다. 새로고침하면 [비교]로 골라 적용할 수 있습니다'
        : `다른 탭에서 이 버전을 먼저 저장했습니다 — 이 탭의 편집은 서버에 저장하지 않았습니다 — ${keep}`;
    case 'review':
      return `v${ver}은 다른 탭에서 확정 신청됐습니다 — 이 탭의 편집은 저장하지 않았습니다`;
    case 'confirmed':
      return `v${ver}은 다른 탭에서 확정됐습니다 — 이 탭의 편집은 저장하지 않았습니다`;
    case 'next':
      return `v${ver}은 다른 탭에서 확정되고 v${lock.ver ?? ver + 1} 작업이 시작됐습니다 — 이 탭의 편집은 저장하지 않았습니다`;
    case 'revoked':
      return `편집 권한이 회수되어 이 탭의 편집은 서버에 저장하지 않았습니다 — ${keep}`;
    case 'expired':
      return `사용 기한이 지난 계정이라 이 탭의 편집은 서버에 저장하지 않았습니다 — ${keep}. 사업 담당자나 관리자에게 기한 연장을 요청하세요`;
    case 'role-changed':
      return `${ROLE_CHANGED} — 이 탭의 편집은 서버에 저장하지 않았습니다. ${keep} — 새로고침한 뒤 다시 하세요`;
    case 'area-gone':
      return kept ? '이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다 — 편집은 이 브라우저에 보관했습니다' : `이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다 — ${keep}`;
  }
}

/* ---------- 저장 표시 · 접속자 ---------- */
export interface ReadOnlyHead {
  ver: number;
  state: ModelVersion['state'];
  /** 편집 권한이 없어서일 때의 이유 툴팁 */
  tip: string | null;
}
export function saveLabel(s: SaveState, ro: ReadOnlyHead | null): { text: string; dot: 'ok' | 'run' | 'kept' | 'err' | 'none'; title: string; retry: boolean } {
  if (ro) {
    const text = ro.state === 'confirmed' ? `v${ro.ver} 확정본 · 조회 전용` : ro.state === 'review' ? '검토 중 · 조회 전용' : '조회 전용';
    return { text, dot: 'none', title: ro.tip ?? text, retry: false };
  }
  if (s.perf) return { text: '속도 측정 · 저장 안 함', dot: 'run', title: '속도 측정 · 저장 안 함', retry: false };
  const text =
    s.kind === 'ok' ? `저장됨(서버)${s.at ? ` · ${hhmmOf(s.at)}` : ''}` : s.kind === 'run' ? '저장 중' : s.kind === 'kept' ? `브라우저에 보관됨 · ${s.why ?? '서버 미저장'}` : s.kind === 'err' ? `저장 안 됨 · ${s.why ?? '서버 미저장'}` : '';
  return { text, dot: s.kind === 'idle' ? 'none' : s.kind, title: text, retry: s.retry };
}

export function presenceLabel(others: readonly Participant[], myMode: 'edit' | 'view', conn: ConnState, locked: boolean): string {
  if (conn === 'offline') return '연결 끊김 · 로컬 보관 중';
  const n = others.length + 1;
  if (locked) return `${n}명 접속 · 모두 조회 전용`;
  const m = others.filter((o) => o.mode === 'edit').length + (myMode === 'edit' ? 1 : 0);
  return `${n}명 접속 · ${m}명 편집`;
}

/* ---------- 크기 경고 ---------- */
export const BIG_LIMIT = 300;
export const bigBanner = (n: number): string | null =>
  n > BIG_LIMIT ? `엔터티 ${n}개 — 업무 영역 권장 상한 ${BIG_LIMIT}개를 넘었습니다. 계속 편집할 수 있지만 화면이 느려질 수 있습니다. 영역을 나누는 것을 검토하세요.` : null;

/* ---------- 칸 형식 ---------- */
const NUM_T = new Set(['N', 'I', 'F', 'DEC', 'NUM']);
const DATE_T = new Set(['D', 'DT', 'TS']);
const CHAR_T = new Set(['V', 'C', 'CH', 'VC', 'T', 'NV', 'NC']);
const FN = /^(NULL|SYSDATE|SYSTIMESTAMP|CURRENT_DATE|CURRENT_TIMESTAMP|USER)$|^[A-Z_][A-Z0-9_]*\(.*\)$/i;

export type DefaultResult = { ok: true; value: string; toast: string | null } | { ok: false; toast: string };
/** 기본값 형식 — 문자 = 따옴표 붙임(함수 그대로) · 숫자 = 숫자만 · 날짜 = 함수만(BH-model-286 ~ 288) */
export function normalizeDefault(raw: string, type: string | null): DefaultResult {
  const v = raw.trim();
  if (!v || !type) return { ok: true, value: v, toast: null };
  const t = type.toUpperCase();
  const fn = FN.test(v);
  if (NUM_T.has(t)) return fn || /^-?\d+(\.\d+)?$/.test(v) ? { ok: true, value: v, toast: null } : { ok: false, toast: `숫자 타입(${type})에는 숫자만 넣을 수 있습니다 — 예: 0` };
  if (DATE_T.has(t)) return fn ? { ok: true, value: v, toast: null } : { ok: false, toast: `날짜 타입(${type})은 SYSDATE나 TO_DATE('2026-01-01','YYYY-MM-DD')로 넣습니다` };
  if (CHAR_T.has(t) && !fn && !/^'.*'$/s.test(v)) {
    const q = `'${v.replace(/'/g, "''")}'`;
    return { ok: true, value: q, toast: `문자 타입이라 따옴표를 붙여 ${q}(으)로 저장했습니다` };
  }
  return { ok: true, value: v, toast: null };
}

/** 길이 · 소수점 칸 — 비우면 null, 숫자가 아니면 반영하지 않음(BH-model-280) */
export function parseLength(raw: string): { ok: true; value: number | null } | { ok: false; toast: string } {
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  return /^\d+$/.test(v) ? { ok: true, value: Number(v) } : { ok: false, toast: '길이는 숫자로 입력하세요' };
}
