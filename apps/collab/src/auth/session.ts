// 세션 쿠키 → 사용자(§5.3 · §13.6). collab은 **읽기만** 한다 — 중지 · 기한 지남 사용자의 회수 쓰기 · last_seen 갱신은 api 몫, collab은 거부만.
// 판정은 api apps/api/src/auth/session.service.ts resolve(109 ~ 160줄)와 같은 답이다(같은 순서):
//   쿠키 없음 → session-invalid(AUTH_REQUIRED) · 행 없음 → session-expired · 중지 → session-revoked · 사용 기한 지남 → account-expired(T-P4-305 · F-1239) ·
//   절대 · 유휴 만료 → session-expired · 회수 rev → session-revoked · 변경 전용 세션 → session-invalid(api는 변경 API만 허용).
//   (api는 중지 · 기한 지남을 같은 401로 답한다 — 닫는 이유만 나눴고 거부 여부 · 순서는 같다)
// 세션 · 사용자 · 역할 · 담당 시스템을 한 문장(같은 스냅샷)으로 읽는다 — api와 같은 이유(역할 부여 + 회수가 사이에 끼면 옛 세션에 새 권한).
// 중복: 이 SQL · 쿠키 이름 · 채널 이름은 api에도 있다(collab은 api 코드를 가져오지 않는다) — 공용 패키지로 옮기기를 보고에 제안.
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { Actor, Role } from '@neodb/domain';
import type { DenyReason } from '@neodb/model-doc';

export const SESSION_COOKIE = 'neodb_sid';

export const sha256Hex = (t: string): string => createHash('sha256').update(t).digest('hex');

/** 쿠키 머리에서 이름의 값(URL 디코딩). 없거나 빈 값이면 undefined */
export function parseCookie(header: string | null | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0 || part.slice(0, i).trim() !== name) continue;
    const raw = part.slice(i + 1).trim();
    if (!raw) return undefined;
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return undefined;
}

export interface UserRow {
  id: string; name: string; sessRev: number; status: 'active' | 'stopped' | 'locked'; kind: 'in' | 'out' | 'aud';
  until: string | null; viewScope: 'org' | 'sys' | null; pwTemp: boolean; roles: Role[]; systems: string[];
}
export interface SessionRow {
  sessionId: string; userId: string; rev: number; pwChangeOnly: boolean; lastSeen: Date; expiresAt: Date;
  user: UserRow;
}
export type SessionVerdict = { actor: Actor; rev: number; expiresAt: number } | { reason: Extract<DenyReason, 'session-invalid' | 'session-expired' | 'session-revoked' | 'account-expired'> };

export const toActor = (u: UserRow): Actor => ({
  id: u.id, name: u.name, roles: u.roles, systems: u.systems, status: u.status, kind: u.kind,
  until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp,
});

/** 사람 단위 무효(중지 · 사용 기한 지남) — api stateRevoked와 같은 식 */
export const userRevoked = (u: Pick<UserRow, 'status' | 'until'>, today: string): boolean => userDenyReason(u, today) !== null;

/**
 * 사람 단위 무효의 닫는 이유(T-P4-305 · F-1239) — 중지 = session-revoked(관리자 조치가 먼저), 사용 기한 지남 = account-expired, 아니면 null.
 * 기한 당일(until = today)은 아직 쓸 수 있다(api stateRevoked와 같은 식).
 */
export const userDenyReason = (u: Pick<UserRow, 'status' | 'until'>, today: string): 'session-revoked' | 'account-expired' | null =>
  u.status === 'stopped' ? 'session-revoked' : u.until && u.until < today ? 'account-expired' : null;

export function judgeSession(token: string | undefined, row: SessionRow | null, now: number, today: string, idleMin: number): SessionVerdict {
  if (!token) return { reason: 'session-invalid' };
  if (!row) return { reason: 'session-expired' };
  const gone = userDenyReason(row.user, today);
  if (gone) return { reason: gone };
  if (row.expiresAt.getTime() < now || now - row.lastSeen.getTime() > idleMin * 60_000) return { reason: 'session-expired' };
  if (row.rev !== row.user.sessRev) return { reason: 'session-revoked' };
  if (row.pwChangeOnly) return { reason: 'session-invalid' };
  return { actor: toActor(row.user), rev: row.rev, expiresAt: row.expiresAt.getTime() };
}

/** 사용자 칸 + 역할 · 담당 시스템(같은 문장의 하위 질의) — session.ts · revocation.ts가 같이 쓴다 */
export const USER_COLUMNS = `u.id, u.name, u.sess_rev, u.status, u.kind, to_char(u.until, 'YYYY-MM-DD') as until, u.view_scope, u.pw_temp,
  coalesce((select array_agg(r.role order by r.role) from iam.user_roles r where r.user_id = u.id), '{}') as roles,
  coalesce((select array_agg(y.system_code order by y.system_code) from iam.user_systems y where y.user_id = u.id), '{}') as systems`;

export function userFromRow(r: Record<string, unknown>): UserRow {
  return {
    id: String(r.id), name: String(r.name), sessRev: Number(r.sess_rev), status: r.status as UserRow['status'], kind: r.kind as UserRow['kind'],
    until: (r.until as string | null) ?? null, viewScope: (r.view_scope as UserRow['viewScope']) ?? null, pwTemp: r.pw_temp === true,
    roles: (r.roles as Role[]) ?? [], systems: (r.systems as string[]) ?? [],
  };
}

/** 세션 행 하나(토큰 원문 → sha256 → sessions ⨝ users) — 없으면 null. 읽기만 */
export async function loadSession(pool: Pool, token: string): Promise<SessionRow | null> {
  return loadSessionById(pool, sha256Hex(token));
}

/**
 * 세션 id(sha256)로 세션 행 ⨝ 사용자(역할 · 담당) — 없으면 null. 조회 오류는 던진다(fail closed).
 * 한 문장 = 한 스냅샷(수정 3 TP2403-R1-02): 세션 유효성과 사용자 권한(회수 rev · 중지 · 기한 · 역할 · 담당)을 같은 시점으로 본다 —
 * 두 조회로 나누면 그 사이에 끝난 로그아웃(세션 행 삭제 · rev 그대로)을 놓친다.
 */
export async function loadSessionById(pool: Pick<Pool, 'query'>, sessionId: string): Promise<SessionRow | null> {
  const r = await pool.query(
    `select s.id as session_id, s.user_id, s.rev, s.pw_change_only, s.last_seen, s.expires_at, ${USER_COLUMNS}
       from iam.sessions s join iam.users u on u.id = s.user_id where s.id = $1`,
    [sessionId],
  );
  const row = r.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    sessionId: String(row.session_id), userId: String(row.user_id), rev: Number(row.rev), pwChangeOnly: row.pw_change_only === true,
    lastSeen: row.last_seen as Date, expiresAt: row.expires_at as Date, user: userFromRow(row),
  };
}

/** 기관 기준 오늘(YYYY-MM-DD) — 서버 시간대(api todayStr과 같음, 기관 시간대 설정은 F-058) */
export const todayStr = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
