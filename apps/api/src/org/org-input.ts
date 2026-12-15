import { ALL_SYSTEMS, ROLES, type Role } from '@neodb/domain';
import { AppError, fail } from '../common/errors.js';
import { validDate } from '../iam/user-input.js';

/** org 입력 검사(T-P4-102) — 조각 org.openapi.json 매개변수 · 본문 모양. domain parse* 로 못 하는 것만 여기 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

const malformed = () => fail('VALIDATION_MALFORMED');
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** If-Match = rev(min 이상 정수). 없으면 400 VALIDATION_REQUIRED_INPUT(field If-Match), 꼴이 틀리면 400 VALIDATION_MALFORMED */
export function parseRev(v: string | undefined, min = 1): number {
  if (v === undefined || !v.trim()) throw fail('VALIDATION_REQUIRED_INPUT', { label: 'If-Match' }, { field: 'If-Match' });
  const t = v.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  if (!/^\d{1,15}$/.test(t) || Number(t) < min) throw malformed();
  return Number(t);
}

/** 목록 쪽 나눔 — limit 1 ~ 200(기본 50), cursor = 앞 응답 nextCursor(base64url 위치). 틀리면 400 VALIDATION_FORMAT */
export function parsePage(q: Record<string, unknown>): { limit: number; offset: number } {
  const bad = (f: string) => fail('VALIDATION_FORMAT', { label: f }, { field: f });
  let limit = 50;
  if (q.limit !== undefined) {
    const n = Number(q.limit);
    if (typeof q.limit !== 'string' || !/^\d{1,3}$/.test(q.limit) || n < 1 || n > 200) throw bad('limit');
    limit = n;
  }
  let offset = 0;
  if (q.cursor !== undefined) {
    if (typeof q.cursor !== 'string' || !q.cursor || q.cursor.length > 500) throw bad('cursor');
    let o: unknown;
    try { o = JSON.parse(Buffer.from(q.cursor, 'base64url').toString('utf8')); } catch { throw bad('cursor'); }
    if (!isObj(o) || !Number.isInteger(o.o) || (o.o as number) < 1) throw bad('cursor');
    offset = o.o as number;
  }
  return { limit, offset };
}
export const pageCursor = (offset: number): string => Buffer.from(JSON.stringify({ o: offset }), 'utf8').toString('base64url');

/** true · false 쿼리(없으면 기본) */
export function parseBoolQuery(v: unknown, field: string, dflt: boolean): boolean {
  if (v === undefined) return dflt;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw fail('VALIDATION_FORMAT', { label: field }, { field });
}

export function parseEnumQuery<T extends string>(v: unknown, field: string, vals: readonly T[], dflt: T): T {
  if (v === undefined) return dflt;
  if (typeof v === 'string' && (vals as readonly string[]).includes(v)) return v as T;
  throw fail('VALIDATION_FORMAT', { label: field }, { field });
}

/** 거절 사유(목업 askReason ‘거절 사유’) — 없으면 400 VALIDATION_REQUIRED_INPUT(field why), 1000자 초과 400 VALIDATION_FORMAT */
export function parseRejectBody(body: unknown): string {
  if (!isObj(body) || !Object.keys(body).every((k) => k === 'why')) throw malformed();
  if (body.why !== undefined && typeof body.why !== 'string') throw fail('VALIDATION_FORMAT', { label: '거절 사유' }, { field: 'why' });
  const why = typeof body.why === 'string' ? body.why.trim() : '';
  if (!why) throw new AppError(400, 'VALIDATION_REQUIRED_INPUT', '거절 사유을(를) 적어 주세요', 'why');
  if (why.length > 1000) throw fail('VALIDATION_FORMAT', { label: '거절 사유' }, { field: 'why' });
  return why;
}

/** 역할 변경 요청(role_change) 거절 본문(BH-settings-122 · iam-users 조각 RoleChangeRejectBody) — why 선택(없거나 빈 글이면 빈 글), 1000자 초과 400 */
export function parseRoleChangeRejectBody(body: unknown): string {
  if (body === undefined || body === null) return '';
  if (!isObj(body) || !Object.keys(body).every((k) => k === 'why')) throw malformed();
  if (body.why !== undefined && typeof body.why !== 'string') throw fail('VALIDATION_FORMAT', { label: '거절 사유' }, { field: 'why' });
  const why = typeof body.why === 'string' ? body.why.trim() : '';
  if (why.length > 1000) throw fail('VALIDATION_FORMAT', { label: '거절 사유' }, { field: 'why' });
  return why;
}

/** 관리 요청 목록 target(받는 사람 ID 정확 일치 · 20자까지 — iam-users 조각 AdminRequestTarget). 없으면 null */
export function parseTargetQuery(v: unknown): string | null {
  if (v === undefined) return null;
  if (typeof v !== 'string' || v.length > 20) throw fail('VALIDATION_FORMAT', { label: 'target' }, { field: 'target' });
  return v;
}

/** 사업 기간 변경 — 본문 { to } */
export function parseProjectUpdate(body: unknown): { to: string } {
  if (!isObj(body) || !Object.keys(body).every((k) => k === 'to')) throw malformed();
  if (body.to === undefined) throw fail('VALIDATION_REQUIRED_INPUT', { label: '종료일' }, { field: 'to' });
  if (typeof body.to !== 'string' || !isDate(body.to)) throw fail('VALIDATION_FORMAT', { label: '종료일' }, { field: 'to' });
  return { to: body.to };
}

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const isDate = (v: string): boolean => DATE_RE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/** 사업 종료 — 본문 { pick, heir, why } */
export function parseProjectClose(body: unknown): { pick: string[]; heir: string | null; why: string } {
  if (!isObj(body) || !Object.keys(body).every((k) => ['pick', 'heir', 'why'].includes(k))) throw malformed();
  const { pick, heir } = body;
  if (!Array.isArray(pick) || pick.length > 500 || pick.some((x) => typeof x !== 'string' || !x || x.length > 128) || new Set(pick).size !== pick.length) {
    throw fail('VALIDATION_FORMAT', { label: '중지할 계정' }, { field: 'pick' });
  }
  if (heir !== undefined && heir !== null && (typeof heir !== 'string' || !heir || heir.length > 128)) throw fail('VALIDATION_FORMAT', { label: '인수자' }, { field: 'heir' });
  if (body.why !== undefined && typeof body.why !== 'string') throw fail('VALIDATION_FORMAT', { label: '종료 사유' }, { field: 'why' });
  const why = typeof body.why === 'string' ? body.why.trim() : '';
  if (!why) throw fail('VALIDATION_REQUIRED_INPUT', { label: '종료 사유' }, { field: 'why' });
  if (why.length > 1000) throw fail('VALIDATION_FORMAT', { label: '종료 사유' }, { field: 'why' });
  return { pick: pick as string[], heir: typeof heir === 'string' ? heir : null, why };
}

/** 영향 보기 — 본문 RoleImpactRequest { userId, roles, systems(1개 이상), areas?, until? }. until = 저장할 사용 기한(D-137 — 없으면 지금 기한) */
export function parseRoleImpact(body: unknown): { userId: string | null; roles: Role[]; systems: string[]; areas: string[] | undefined; until?: string | null } {
  if (!isObj(body) || !Object.keys(body).every((k) => ['userId', 'roles', 'systems', 'areas', 'until'].includes(k))) throw malformed();
  const fmt = (f: string) => fail('VALIDATION_FORMAT', { label: f }, { field: f });
  const { userId, roles, systems, areas, until } = body;
  if (userId !== null && (typeof userId !== 'string' || !userId || userId.length > 128)) throw fmt('userId');
  if (!Array.isArray(roles) || roles.some((r) => !(ROLES as readonly unknown[]).includes(r)) || new Set(roles).size !== roles.length) throw fmt('roles');
  if (!Array.isArray(systems) || !systems.length || systems.some((s) => typeof s !== 'string' || !s) || new Set(systems).size !== systems.length) throw fmt('systems');
  if (systems.includes(ALL_SYSTEMS) && systems.length > 1) throw fmt('systems');
  if (areas !== undefined && (!Array.isArray(areas) || areas.length > 50 || areas.some((a) => !isUuid(a)))) throw fmt('areas');
  if (until !== undefined && until !== null && (typeof until !== 'string' || !validDate(until))) throw fmt('until');
  return {
    userId: userId as string | null,
    roles: roles as Role[],
    systems: systems as string[],
    areas: areas === undefined ? undefined : (areas as string[]).map((a) => a.toLowerCase()),
    ...(until !== undefined ? { until: until as string | null } : {}),
  };
}
