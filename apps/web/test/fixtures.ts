// 시험용 Me — packages/domain TEST_ACCOUNTS(시드와 같은 목록)에서 만든다. 서버(authGetMe)가 주는 모양 그대로.
import type { AuditListItem, Me, UserItem } from '@neodb/api-client';
import { AUTH_POLICY_DEFAULTS, ROLE_NAME, TEST_ACCOUNTS } from '@neodb/domain';
import { PERMS } from '@neodb/rules';

export const TODAY = '2026-12-03';

/**
 * 권한 안내(조회 전용 · 403) 기대 문구 — 구현 함수가 아니라 PERMS 행 · ROLE_NAME에서 따로 만든다(F-705).
 * 허용 역할이 더해지거나 빠지면 전체 비교가 깨진다.
 */
export function denyTextOf(permId: string): string {
  const p = PERMS.find((x) => x.id === permId);
  if (!p) throw new Error(`PERMS에 ${permId}가 없습니다`);
  return `‘${p.n}’ 권한이 없습니다 — ${p.roles.map((r) => (r === '*' ? r : ROLE_NAME[r])).join(' · ')}만 할 수 있습니다`;
}

const addDays = (ymd: string, days: number): string => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const ROLE_KO: Record<string, string> = { modeler: '모델러', biz: '업무 담당자', da: 'DA', owner: '기관 담당자', admin: 'Admin', auditor: '감리' };

/** 시험 계정 id → 서버가 돌려줄 Me */
export function meOf(id: string, today = TODAY): Me {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정이 없습니다: ${id}`);
  return {
    id: a.id,
    name: a.name,
    roles: [...a.roles],
    roleNames: a.roles.map((r) => ROLE_KO[r] ?? r),
    systems: [...a.systems],
    kind: a.kind ?? 'in',
    until: a.untilDays === undefined ? null : addDays(today, a.untilDays),
    pwChangeRequired: !!a.pwTemp,
    can: [],
    // T-P4-302 MeAuthFields — 서버 getMe가 시드 계정에 주는 값: local 인증(시드에 SSO 계정 없음) · 바꾼 때(pw_at) 없음 → 기한 null ·
    // 이유는 rules pwChangeReason(임시 비밀번호면 temp) · 기한 일수 기본 90(AUTH_POLICY_DEFAULTS) · 세션 유휴 30분 · 경고 5분 · 절대 만료 12시간
    auth: 'local',
    pwAgeDays: null,
    pwChangeReason: a.pwTemp ? 'temp' : null,
    pwDays: AUTH_POLICY_DEFAULTS.pwDays,
    session: { idleMin: AUTH_POLICY_DEFAULTS.idleMin, warnMin: AUTH_POLICY_DEFAULTS.warnMin, absoluteExpiresAt: `${today}T12:00:00.000Z` },
  };
}

/** 시험용 사용자 목록 행(UserItem) — 서버(iamListUsers)가 주는 모양 그대로 */
export const userItem = (o: Partial<UserItem> & { id: string }): UserItem => ({
  name: `이름${o.id}`,
  company: '한국데이터진흥원',
  org: '데이터정책팀',
  phone: '010-1234-5678',
  mail: `${o.id}@kda.or.kr`,
  roles: ['modeler'],
  systems: ['ERP'],
  areas: [],
  auth: 'local',
  status: 'active',
  stopWhy: null,
  stoppedAt: null,
  stoppedBy: null,
  kind: 'in',
  until: null,
  viewScope: null,
  viewWhy: null,
  pwTemp: false,
  pwAt: '2026-11-01T00:00:00.000Z',
  fails: 0,
  lockUntil: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  lastLogin: null,
  ...o,
});

/** 감사 목록 항목 하나 — 서버(auditLogListEvents)가 주는 모양 */
export const auditItem = (over: Partial<AuditListItem> = {}): AuditListItem => ({
  id: 'a1',
  at: '2026-12-03T01:02:03.123456Z',
  actor: { id: 'tda', name: '시험 DA' },
  act: '로그인',
  target: 'tda',
  why: '',
  kind: 'role',
  category: 'work',
  result: 'ok',
  for: null,
  sysCode: null,
  ip: '127.0.0.1',
  changed: [],
  // T-P4-APL(F-1450) 계약 AuditListItem 필수 칸 — 결재 문서 · 영구 삭제가 아닌 기록의 기본값(kinds = kind 하나)
  kinds: ['role'],
  doc: null,
  docCompletes: false,
  purge: null,
  // T-P6-102(F-1698) 계약 AuditListItem 필수 칸 sec — 보안 속성 직접 지정 행이 아니면 null(서버가 늘 싣는 값)
  sec: null,
  ...over,
});
