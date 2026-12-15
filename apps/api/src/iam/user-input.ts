import { createHash } from 'node:crypto';
import { ALL_SYSTEMS, RISKY_WHY_MAX, ROLES, USER_STOP_WHY_MAX, type AccountKind, type Role, type ViewScope } from '@neodb/domain';
import { AppError, fail } from '../common/errors.js';

/**
 * 설정 › 사용자(SC-42) 입력 해석 — 목업 docs/ux/mockups/settings.html 589 ~ 603줄 problems() · 14-user-account-auth 31 ~ 36줄.
 * 모양이 틀린 값(형식이 아닌 타입 · 모르는 칸)은 400 VALIDATION_MALFORMED, 빈 필수 칸은 VALIDATION_REQUIRED_INPUT/SELECT,
 * 형식은 VALIDATION_FORMAT — 모두 field = 칸 이름. DB가 필요한 검사(중복 · 예약 ID)는 서비스가 확정 트랜잭션 안에서 한다.
 */

/** 05 §1 목록 규칙 — limit 기본 50 · 최대 200 */
export const USER_LIST_LIMIT_DEFAULT = 50;
export const USER_LIST_LIMIT_MAX = 200;
/** 찾기 글자 수 상한(앞뒤 공백을 뺀 뒤) */
export const USER_Q_MAX = 50;
/** 목록 상태 칩 — 목업 134줄(확인 대기 `wait`는 기관 담당자 확인 표가 생기면 — Q-6) */
export const USER_STATUS_FILTERS = ['active', 'stopped', 'locked', 'soon'] as const;
export type UserStatusFilter = (typeof USER_STATUS_FILTERS)[number];
/** ‘7일 안 만료’ — 사용 기한까지 남은 날 ≤ 7(목업 576줄 daysLeft ≤ 7, 지난 기한 포함) */
export const SOON_DAYS = 7;

export const ID_RE = /^[a-z][a-z0-9._-]{3,19}$/;
export const PHONE_RE = /^(02-\d{3,4}|0\d{2}-\d{3,4})-\d{4}$/;
export const MAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
/** 시스템 코드 — 시스템 표(org)가 생기기 전까지 모양만 본다. ‘전체’는 따로 */
const SYSTEM_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,29}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_MAX = 100;
const MAIL_MAX = 254;
const WHY_MAX = 500;

export const KINDS: readonly AccountKind[] = ['in', 'out', 'aud'];
const VIEW_SCOPES: readonly ViewScope[] = ['org', 'sys'];

/** 칸 이름 → 화면 이름(문구 자리표시 label) — 목업 F 배열 · 594 ~ 603줄 */
export const FIELD_LABEL: Readonly<Record<string, string>> = {
  id: 'ID', company: '회사명', org: '부서명', name: '이름', phone: '전화번호', mail: '이메일',
  roles: '역할', systems: '담당 시스템', areas: '할당 업무 영역', until: '사용 기한', viewWhy: '조회 범위 예외 사유', why: '사유',
};

/** 사용자 한 명의 바꿀 수 있는 상태(정규화 뒤) */
export interface UserState {
  company: string;
  org: string;
  name: string;
  phone: string;
  mail: string;
  /** ROLES 순서 · 빈 배열 = 조회만 */
  roles: Role[];
  /** 글자 순 · ‘전체’가 있으면 ['전체'] 하나 */
  systems: string[];
  /** 할당 업무 영역(catalog.areas.id 소문자 · 정렬) — 업무 담당자(biz)만(FB-7 §1). 판정 입력 Actor.areas */
  areas: string[];
  kind: AccountKind;
  until: string | null;
  /** 예외만 저장 — 소속 기본값(내부 = 기관 전체, 외주 · 감리 = 담당 시스템)과 같으면 null */
  viewScope: ViewScope | null;
  viewWhy: string | null;
}
/** 계정 사업(TP4102-01 · 목업 settings.html 620 · 682줄) — PJ-nn 또는 null(연결 풂). 상태(UserState)와 따로 — 있는 · 진행 중 사업 검사는 서비스(DB) */
export const PROJECT_ID_RE = /^PJ-\d{2,}$/;
export interface CreateUserInput extends UserState { id: string; projectId?: string | null; riskyWhy?: string }
/** 수정 — 보낸 칸만. viewOnly는 roles: []를 보낼 때 [조회만] 표시 · riskyWhy = 위험 조합 사유(F-1496) */
export type UserPatch = Partial<UserState> & { viewOnly?: boolean; projectId?: string | null; riskyWhy?: string };

const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: FIELD_LABEL[field]! }, { field });
const requiredSelect = (field: string) => fail('VALIDATION_REQUIRED_SELECT', { label: FIELD_LABEL[field]! }, { field });
const badFormat = (field: string) => fail('VALIDATION_FORMAT', { label: FIELD_LABEL[field]! }, { field });

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 글자 칸 — 문자열이 아니거나 NUL이 있으면 MALFORMED, 앞뒤 공백 제거 */
function text(v: unknown, field: string): string {
  if (typeof v !== 'string' || v.includes('\u0000')) throw malformed(field);
  return v.trim();
}
const textOrNull = (v: unknown, field: string): string | null => (v === null ? null : text(v, field) || null);

/** 위험 조합 사유가 필요한데 없음(F-1496 · iam-users 조각 RiskyWhy) — 서비스가 판정(domain riskyWhyNeeded) 뒤 던진다 */
export const riskyWhyRequired = () => new AppError(400, 'VALIDATION_REQUIRED_INPUT', '위험한 겸임 사유를 입력하세요', 'riskyWhy');

/** 위험 조합 사유 칸(F-1496) — 앞뒤 공백 정리, 빈 글 · null은 보내지 않은 것과 같다(undefined), RISKY_WHY_MAX(200)자 넘으면 400 */
function riskyWhyOf(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const t = text(v, 'riskyWhy');
  if (!t) return undefined;
  if (t.length > RISKY_WHY_MAX) throw new AppError(400, 'VALIDATION_FORMAT', `위험한 겸임 사유는 ${RISKY_WHY_MAX}자 이내로 입력하세요`, 'riskyWhy');
  return t;
}

function strList(v: unknown, field: string): string[] {
  if (!Array.isArray(v) || v.length > 50) throw malformed(field);
  return v.map((x) => text(x, field));
}

function roleList(v: unknown): Role[] {
  const list = strList(v, 'roles');
  if (list.some((r) => !(ROLES as readonly string[]).includes(r))) throw malformed('roles');
  return ROLES.filter((r) => list.includes(r));
}

function systemList(v: unknown): string[] {
  const list = [...new Set(strList(v, 'systems').filter(Boolean))];
  if (list.includes(ALL_SYSTEMS)) return [ALL_SYSTEMS];
  if (list.some((s) => !SYSTEM_RE.test(s))) throw badFormat('systems');
  return list.sort();
}

/** 영역 id(uuid) — 대소문자를 가리지 않아 소문자로 맞춘다(@neodb/db replaceUserAreas와 같게) */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function areaList(v: unknown): string[] {
  const list = [...new Set(strList(v, 'areas').map((a) => a.toLowerCase()))];
  if (list.some((a) => !UUID_RE.test(a))) throw badFormat('areas');
  return list.sort();
}

/** 목업 settings.html 601줄 */
export const AREAS_BIZ_ONLY_MSG = '할당 업무 영역은 업무 담당자 역할에만 둡니다';
/** 목업 settings.html 602줄 — 담당 시스템 밖 영역 이름들 */
export const areasOutsideMsg = (names: readonly string[]) => `담당 시스템 밖 업무 영역은 할당할 수 없습니다 — ${names.join(', ')}`;
/** 할당 업무 영역 검사 오류(400 VALIDATION_FORMAT · field areas) — 문구는 목업 그대로 */
export const areasError = (message: string, detail?: Record<string, unknown>) => new AppError(400, 'VALIDATION_FORMAT', message, 'areas', detail);

function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, nullable: true): T | null;
function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, nullable?: false): T;
function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, nullable = false): T | null {
  if (nullable && v === null) return null;
  if (typeof v !== 'string' || !(list as readonly string[]).includes(v)) throw malformed(field);
  return v as T;
}

/** 소속 기본 조회 범위(rules viewScopeOf와 같은 규칙) */
export const defaultViewScope = (kind: AccountKind): ViewScope => (kind === 'out' || kind === 'aud' ? 'sys' : 'org');

const STATE_KEYS = ['company', 'org', 'name', 'phone', 'mail', 'roles', 'systems', 'areas', 'kind', 'until', 'viewScope', 'viewWhy'] as const;
const CREATE_KEYS: readonly string[] = ['id', ...STATE_KEYS, 'viewOnly', 'projectId', 'riskyWhy'];
const PATCH_KEYS: readonly string[] = [...STATE_KEYS, 'viewOnly', 'projectId', 'riskyWhy'];

/** 칸 하나씩 모양 확인 · 정규화(검사는 checkState에서) */
function readFields(body: Record<string, unknown>, allowed: readonly string[]): UserPatch & { id?: string } {
  for (const k of Object.keys(body)) if (!allowed.includes(k)) throw malformed(k); // auth · status 등 — 받지 않는 칸
  const out: UserPatch & { id?: string } = {};
  if ('id' in body) out.id = text(body.id, 'id').toLowerCase();
  for (const k of ['company', 'org', 'name', 'phone'] as const) if (k in body) out[k] = text(body[k], k);
  if ('mail' in body) out.mail = text(body.mail, 'mail').toLowerCase();
  if ('roles' in body) out.roles = roleList(body.roles);
  if ('systems' in body) out.systems = systemList(body.systems);
  if ('areas' in body) out.areas = areaList(body.areas);
  if ('kind' in body) out.kind = oneOf(body.kind, KINDS, 'kind');
  if ('until' in body) out.until = textOrNull(body.until, 'until');
  if ('viewScope' in body) out.viewScope = oneOf(body.viewScope, VIEW_SCOPES, 'viewScope', true);
  if ('viewWhy' in body) out.viewWhy = textOrNull(body.viewWhy, 'viewWhy');
  if ('projectId' in body) {
    const v = body.projectId;
    if (v !== null && (typeof v !== 'string' || !PROJECT_ID_RE.test(v))) throw malformed('projectId');
    out.projectId = v;
  }
  if ('riskyWhy' in body) {
    const r = riskyWhyOf(body.riskyWhy);
    if (r !== undefined) out.riskyWhy = r;
  }
  if ('viewOnly' in body) {
    if (typeof body.viewOnly !== 'boolean') throw malformed('viewOnly');
    out.viewOnly = body.viewOnly;
  }
  if (out.viewOnly && out.roles?.length) throw malformed('viewOnly'); // [조회만]과 역할을 함께 — 어느 쪽인지 모른다
  return out;
}

export const validDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * 바뀐 뒤 상태 전체 검사 — 목업 problems() 순서(필수 칸 → 전화 · 이메일 형식 → 역할 → 담당 → 기한) + 조회 범위 예외 사유.
 * 조회 범위는 여기서 정규화한다(소속 기본값과 같으면 예외 아님 → null).
 */
function checkState(s: UserState): UserState {
  for (const k of ['company', 'org', 'name', 'phone', 'mail'] as const) if (!s[k]) throw required(k);
  for (const k of ['company', 'org', 'name'] as const) if (s[k].length > TEXT_MAX) throw badFormat(k);
  if (!PHONE_RE.test(s.phone)) throw badFormat('phone');
  if (s.mail.length > MAIL_MAX || !MAIL_RE.test(s.mail) || s.mail.includes('..')) throw badFormat('mail');
  if (!s.systems.length) throw requiredSelect('systems');
  if (s.areas.length && !s.roles.includes('biz')) throw areasError(AREAS_BIZ_ONLY_MSG);
  if (s.until !== null && !validDate(s.until)) throw badFormat('until');
  if (s.kind !== 'in' && !s.until) throw requiredSelect('until');
  const viewScope = s.viewScope === defaultViewScope(s.kind) ? null : s.viewScope;
  const viewWhy = viewScope ? s.viewWhy : null;
  if (viewScope && !viewWhy) throw required('viewWhy');
  if (viewWhy && viewWhy.length > WHY_MAX) throw badFormat('viewWhy');
  return { ...s, viewScope, viewWhy };
}

/** 등록 본문 — ID는 소문자로 바꿔 저장(14:33 — 로그인은 대소문자 구분 없음) */
export function parseCreateUser(body: unknown): CreateUserInput {
  if (!isObject(body)) throw malformed();
  const f = readFields(body, CREATE_KEYS);
  if (!f.id) throw required('id');
  const state: UserState = {
    company: f.company ?? '', org: f.org ?? '', name: f.name ?? '', phone: f.phone ?? '', mail: f.mail ?? '',
    roles: f.roles ?? [], systems: f.systems ?? [], areas: f.areas ?? [], kind: f.kind ?? 'in', until: f.until ?? null,
    viewScope: f.viewScope ?? null, viewWhy: f.viewWhy ?? null,
  };
  // 필수 칸(목업 F 순서) → ID 형식 → 나머지
  for (const k of ['company', 'org', 'name', 'phone', 'mail'] as const) if (!state[k]) throw required(k);
  if (!ID_RE.test(f.id)) throw badFormat('id');
  if (!state.roles.length && f.viewOnly !== true) throw requiredSelect('roles');
  return { id: f.id, ...checkState(state), ...(f.projectId !== undefined ? { projectId: f.projectId } : {}), ...(f.riskyWhy !== undefined ? { riskyWhy: f.riskyWhy } : {}) };
}

/** 수정 본문 — 보낸 칸만(ID는 바꿀 수 없다 — 14:33) */
export function parseUpdateUser(body: unknown): UserPatch {
  if (!isObject(body)) throw malformed();
  return readFields(body, PATCH_KEYS);
}

/**
 * 지금 상태 + 수정 → 합친 상태(검사 없이 — 조회 범위만 정규화). 자기 보호 판정은 이 값으로 입력 검사보다 먼저 한다
 * (필수 칸이 빈 시드 계정이 자기 역할을 바꾸려 해도 400이 아니라 403).
 */
export function mergeUserPatch(cur: UserState, p: UserPatch): UserState {
  const next: UserState = { ...cur };
  for (const k of STATE_KEYS) if (p[k] !== undefined) (next as unknown as Record<string, unknown>)[k] = p[k];
  // 업무 담당자 역할을 빼면 할당도 비운다(areas를 함께 보내지 않았을 때 — 보냈으면 checkState가 400)
  if (!next.roles.includes('biz') && p.areas === undefined) next.areas = [];
  const viewScope = next.viewScope === defaultViewScope(next.kind) ? null : next.viewScope;
  return { ...next, viewScope, viewWhy: viewScope ? next.viewWhy : null };
}

/** 지금 상태 + 수정 → 바뀐 뒤 상태(검사 · 정규화 포함) */
export function applyUserPatch(cur: UserState, p: UserPatch): UserState {
  if (p.roles !== undefined && !p.roles.length && p.viewOnly !== true) throw requiredSelect('roles');
  return checkState(mergeUserPatch(cur, p));
}

/** 사용 중지 사유 — 필수(14:49 · 목업 724줄) · 앞뒤 공백 정리 · 1 ~ USER_STOP_WHY_MAX(200)자(F-1507 — iam.users.stop_why에 저장) */
export function parseStopWhy(body: unknown): string {
  const v = isObject(body) ? body.why : undefined;
  if (v === undefined || v === null) throw required('why');
  const why = text(v, 'why');
  if (!why) throw required('why');
  if (why.length > USER_STOP_WHY_MAX) throw badFormat('why');
  return why;
}

// ---- 목록 질의

export interface UserCursor { id: string; f: string }
export interface UserListQuery { q: string; status: UserStatusFilter | null; cursor: UserCursor | null; limit: number }

const CURSOR_MAX = 200;
const CURSOR_F = /^[A-Za-z0-9_-]{16}$/;

/** 찾기 조건 지문 — 다른 조건에서 얻은 커서를 거른다(감사 목록과 같은 방식) */
export const userFilterFingerprint = (q: Pick<UserListQuery, 'q' | 'status'>) =>
  createHash('sha256').update(JSON.stringify([q.q.toLowerCase(), q.status ?? ''])).digest('base64url').slice(0, 16);

export const encodeUserCursor = (c: UserCursor) => Buffer.from(JSON.stringify({ id: c.id, f: c.f })).toString('base64url');

export function decodeUserCursor(s: string): UserCursor | null {
  if (!s || s.length > CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  let v: unknown;
  try {
    v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  const { id, f, ...rest } = v;
  if (Object.keys(rest).length || typeof id !== 'string' || typeof f !== 'string') return null;
  if (!id || id.length > 64 || id.includes('\u0000') || !CURSOR_F.test(f)) return null;
  const c = { id, f };
  return encodeUserCursor(c) === s ? c : null;
}

function one(raw: Record<string, unknown>, k: string): string | undefined {
  const v = raw[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw malformed(k);
  return v;
}

/** 질의 → 목록 조건. 틀린 값은 400 VALIDATION_MALFORMED(field = 질의 이름) */
export function parseUserListQuery(raw: Record<string, unknown>): UserListQuery {
  const q = (one(raw, 'q') ?? '').trim();
  if (q.includes('\u0000') || q.length > USER_Q_MAX) throw malformed('q');
  const st = one(raw, 'status') ?? '';
  if (st !== '' && !(USER_STATUS_FILTERS as readonly string[]).includes(st)) throw malformed('status');
  const status = st === '' ? null : (st as UserStatusFilter);
  const ls = one(raw, 'limit');
  let limit = USER_LIST_LIMIT_DEFAULT;
  if (ls !== undefined) {
    if (!/^[1-9]\d{0,2}$/.test(ls) || Number(ls) > USER_LIST_LIMIT_MAX) throw malformed('limit');
    limit = Number(ls);
  }
  const cs = one(raw, 'cursor') ?? '';
  const cursor = cs === '' ? null : decodeUserCursor(cs);
  if (cs !== '' && (!cursor || cursor.f !== userFilterFingerprint({ q, status }))) throw malformed('cursor');
  return { q, status, cursor, limit };
}
