/**
 * 설정 › 사용자 · 역할(SC-42) 화면 규칙 — 목업 settings.html 517줄 stBadge · 574 ~ 581줄 목록 · 584줄 fmtPhone · 586 ~ 607줄 problems ·
 * 609 ~ 635줄 양식 · 653줄 할 수 있는 일 · 665 ~ 713줄 저장. 화면(SettingsPage)은 이 함수들의 결과만 그린다.
 * T-P4-104: 사업(projectId — D-135 ①) · 확인 대기(pendingRoles) · 저장 전 영향 띠(orgGetRoleImpact) 문구 · 이름 · 부서 수정 요청 문구.
 * 계약에 없는 것(계정 삭제 · 인증 방식 저장 · 역할 변경 요청 · 시스템 사용 중지/삭제 표시)은 다루지 않는다.
 */
import type { CreateUserRequest as CreateUserBase, UpdateUserRequest as UpdateUserBase, UserItem as UserItemBase } from '@neodb/api-client';
import { ALL_SYSTEMS, ROLE_NAME, type AccountKind, type Actor, type ProfileValues, type Role } from '@neodb/domain';
import { PERMS, canUser, riskyCombo } from '@neodb/rules';
import { localToday } from '../../context';
import { rulesCtxFor } from '../../session/access';
import type { AdminRequest, RoleImpact } from './org/orgApi';

/**
 * 계정 · 등록 · 수정 본문에 T-P4-102가 더한 칸(projectId · pendingRoles · adminRequest). 생성 타입은 api-client 빌드(dist)를 따라가므로
 * 이 화면이 쓰는 칸만 여기서 더한다(org 조각과 같은 이름 · 모양 — F-1355와 같은 사정).
 */
export type UserItem = UserItemBase & { projectId?: string | null; pendingRoles?: Role[]; pendingWait?: boolean };
export type CreateUserRequest = CreateUserBase & { projectId?: string | null };
export type UpdateUserRequest = UpdateUserBase & { projectId?: string | null };
export interface PendingAdminRequest { id: string; no: string; kind: 'policy_loosen' | 'role_grant' | 'role_widen'; until: string }

/** 사용 기한까지 남은 날(기한 없으면 null) — 목업 app.js 124줄 daysLeft */
export function daysLeft(until: string | null, today: string): number | null {
  if (!until) return null;
  return Math.round((Date.parse(until) - Date.parse(today)) / 86_400_000);
}

export interface Badge {
  /** badge 꾸밈(b-danger · b-warning · b-success · '') */
  cls: string;
  text: string;
  title?: string;
}

/** 상태 배지 — 목업 517줄 stBadge: 기한 만료 > (30일 안 D-n) + 사용 중지 · 잠김 · 사용 */
export function statusBadges(u: Pick<UserItem, 'until' | 'status'>, today: string): Badge[] {
  if (u.until && u.until < today) return [{ cls: 'b-danger', text: '기한 만료' }];
  const out: Badge[] = [];
  const d = daysLeft(u.until, today);
  if (d !== null && d <= 30 && u.status !== 'stopped') out.push({ cls: 'b-warning', text: `D-${d}`, title: `사용 기한 ${u.until}` });
  out.push(u.status === 'stopped' ? { cls: '', text: '사용 중지' } : u.status === 'locked' ? { cls: 'b-warning', text: '잠김' } : { cls: 'b-success', text: '사용' });
  return out;
}

/** 상태 칩 — 목업 133줄 · 578줄 STN(‘확인 대기’ = 기관 담당자 확인을 기다리는 역할이 있는 사람 — pendingRoles) */
export const STATUS_CHIPS = [
  ['', '전체'],
  ['active', '사용'],
  ['stopped', '중지'],
  ['locked', '잠김'],
  ['soon', '7일 안 만료'],
  ['wait', '확인 대기'],
] as const;
export type StatusChip = (typeof STATUS_CHIPS)[number][0];
export const STATUS_NAME: Record<Exclude<StatusChip, ''>, string> = { active: '사용', stopped: '중지', locked: '잠김', soon: '7일 안 만료', wait: '확인 대기' };

/**
 * 확인 대기 중인 높은 역할 · 담당 넓히기가 있는가 — 목록 배지 · 칩(목업 576 · 581줄 pendingRolesOf · app.js 1474줄).
 * 서버가 사용자 목록에 준 확인 대기 여부(pendingWait — D-141, 요청을 읽을 수 없는 다른 Admin에게도)가 기준이다(TP4104-04).
 * 그 칸이 없는 응답(옛 서버)에는 대기 역할(pendingRoles) · 읽은 대기 요청(reqs — 담당 넓히기 role_widen)으로 본다.
 */
export const hasPending = (u: Pick<UserItem, 'id' | 'pendingRoles' | 'pendingWait'>, reqs?: readonly Pick<AdminRequest, 'kind' | 'target' | 'status'>[]): boolean =>
  u.pendingWait === true || (u.pendingRoles?.length ?? 0) > 0 ||(reqs ?? []).some((r) => (r.kind === 'role_grant' || r.kind === 'role_widen') && r.target === u.id && r.status === 'wait');

const norm = (s: string) => s.normalize('NFC').toLowerCase();

/** 찾기 — 목업 app.js 3871줄 listMatch(‘doc’): 낱말마다(모두) 어느 칸에든 포함, 공백을 뺀 칸과도 비교, 붙여 쓴 낱말도 */
export function matchText(q: string, fields: readonly string[]): boolean {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const fs = fields.map((f) => norm(f ?? ''));
  const fsNs = fs.map((f) => f.replace(/\s+/g, ''));
  const one = (w: string) => fs.some((f, i) => f.includes(w) || fsNs[i]!.includes(w));
  if (words.length > 1 && one(words.join(''))) return true;
  return words.every(one);
}

/** 목록 거르기 — 목업 576줄. st = 상태 칩 값 */
export function filterUsers(list: readonly UserItem[], q: string, st: string, today: string, reqs?: readonly Pick<AdminRequest, 'kind' | 'target' | 'status'>[]): UserItem[] {
  return list.filter((u) => {
    if (st === 'soon') {
      const d = daysLeft(u.until, today);
      if (d === null || d > 7) return false;
    } else if (st === 'wait') {
      if (!hasPending(u, reqs)) return false;
    } else if (st && u.status !== st) return false;
    return matchText(q.trim(), [u.name, u.id, u.company, u.org, u.mail]);
  });
}

/** 전화번호 자동 하이픈 — 목업 584줄 fmtPhone(마이페이지 147줄과 같은 규칙) */
export function fmtPhone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  const a = d.startsWith('02') ? 2 : 3;
  if (d.length <= a) return d;
  if (d.length < a + 5) return `${d.slice(0, a)}-${d.slice(a)}`;
  return `${d.slice(0, a)}-${d.slice(a, d.length - 4)}-${d.slice(-4)}`;
}

/** 양식 값 — 목업 609 ~ 635줄의 칸(계약에 있는 것만) */
export interface UserForm {
  company: string;
  org: string;
  name: string;
  phone: string;
  mail: string;
  /** 등록에서만 */
  id: string;
  kind: AccountKind;
  /** YYYY-MM-DD 또는 '' */
  until: string;
  /** 조회 범위 예외 */
  scx: boolean;
  scwhy: string;
  roles: Role[];
  viewOnly: boolean;
  systems: string[];
  /** 할당 업무 영역 id — 업무 담당자만(FB-7 · 목업 632 ~ 634줄) */
  areas: string[];
  /** 계정 사업 id(PJ-nn) 또는 '' = 없음 — 목업 620줄 uf-proj · D-135 ① projectId */
  project: string;
}

/** 새 등록 양식 — 회사명 기본값 ‘한국데이터진흥원’(목업 611줄) */
export const emptyForm = (): UserForm => ({
  company: '한국데이터진흥원',
  org: '',
  name: '',
  phone: '',
  mail: '',
  id: '',
  kind: 'in',
  until: '',
  scx: false,
  scwhy: '',
  roles: [],
  viewOnly: false,
  systems: [],
  areas: [],
  project: '',
});

/** 저장된 계정 → 양식 */
export const formOf = (u: UserItem): UserForm => ({
  company: u.company,
  org: u.org,
  name: u.name,
  phone: u.phone,
  mail: u.mail,
  id: u.id,
  kind: u.kind,
  until: u.until ?? '',
  scx: !!u.viewScope,
  scwhy: u.viewWhy ?? '',
  roles: [...u.roles],
  viewOnly: u.roles.length === 0,
  systems: [...u.systems],
  areas: [...(u.areas ?? [])],
  project: u.projectId ?? '',
});

/** 외주 · 감리에게 담당 ‘전체’ — 한 번 알리고, 다시 저장하면 그대로(목업 606줄) */
export const ALL_NOTE = '외주 · 감리에게 담당 ‘전체’를 주면 앞으로 등록되는 시스템도 포함됩니다 — 다시 [저장]을 누르면 그대로 저장합니다';

/** 오류 요약의 칸 이름 — 목업 671줄 LBL */
export const FIELD_LABEL: Record<string, string> = {
  company: '회사명',
  org: '부서명',
  name: '이름',
  phone: '전화번호',
  mail: '이메일',
  id: 'ID',
  roles: '역할',
  systems: '담당 시스템',
  until: '사용 기한',
  scwhy: '조회 범위 예외 사유',
  kind: '소속',
  areas: '할당 업무 영역',
  project: '사업',
};

/** 할당 업무 영역 선택지 — 업무 영역(catalog areasList, 사용 중지 제외) */
export interface AreaOption {
  id: string;
  name: string;
  systemCode: string;
  /** 시스템 이름(목업 633줄 ‘시스템 › 영역’) */
  systemName: string;
}
/** 목업 settings.html 601 · 602줄 */
export const AREAS_BIZ_ONLY = '할당 업무 영역은 업무 담당자 역할에만 둡니다';
export const areasOutside = (names: readonly string[]) => `담당 시스템 밖 업무 영역은 할당할 수 없습니다 — ${names.join(', ')}`;
/** 할당 업무 영역 칸 설명(목업 632줄) — 업무 담당자가 아니면 흐리게 하는 이유로도 쓴다 */
export const AREAS_HINT = '업무 담당자만 — 업무 검토 결재를 하는 영역(수정은 담당 시스템 안 모든 영역)';

const REQUIRED: ReadonlyArray<[keyof UserForm, string]> = [
  ['company', '회사명을'],
  ['org', '부서명을'],
  ['name', '이름을'],
  ['phone', '전화번호를'],
  ['mail', '이메일을'],
];

export interface ProblemOptions {
  isNew: boolean;
  /** 받은 사용자 목록 — 이메일 · ID 중복을 화면에서 먼저 본다(최종 판정은 서버 409) */
  users: readonly Pick<UserItem, 'id' | 'mail'>[];
  /** 고치는 계정(자기 이메일은 중복이 아님) */
  editingId: string | null;
  /** ALL_NOTE를 이미 알렸나 */
  allAck: boolean;
  /** 할당 업무 영역 선택지(담당 시스템 밖 검사 — 목업 602줄). 없으면 그 검사는 서버(400)에 맡긴다 */
  areaOptions?: readonly AreaOption[];
}

/** 양식 검증 — 목업 586 ~ 607줄 problems. 칸 → 문구(칸 순서) */
export function formProblems(f: UserForm, o: ProblemOptions): Record<string, string> {
  const P: Record<string, string> = {};
  for (const [k, label] of REQUIRED) if (!String(f[k]).trim()) P[k] = `${label} 입력하세요`;
  if (f.phone && !/^(02-\d{3,4}|0\d{2}-\d{3,4})-\d{4}$/.test(f.phone)) P.phone = '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)';
  const ml = f.mail.trim().toLowerCase();
  if ((ml && !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(ml)) || /\.\./.test(ml)) P.mail = '이메일 형식이 맞지 않습니다';
  if (ml && o.users.some((u) => u.mail.toLowerCase() === ml && u.id !== (o.isNew ? '' : o.editingId))) P.mail = '이미 등록된 이메일입니다';
  if (o.isNew) {
    const id = f.id.trim();
    if (!id) P.id = 'ID를 입력하세요';
    else if (!/^[a-z][a-z0-9._-]{3,19}$/.test(id)) P.id = '영문 소문자로 시작 · 소문자 · 숫자 · . _ - · 4~20자';
    else if (o.users.some((u) => u.id.toLowerCase() === id.toLowerCase())) P.id = '이미 쓰는 ID입니다';
  }
  if (!f.roles.length && !f.viewOnly) P.roles = '역할을 하나 이상 고르거나 [조회만]을 고르세요';
  if (!f.systems.length) P.systems = '담당 시스템을 하나 이상 고르세요';
  if (f.areas.length && (f.viewOnly || !f.roles.includes('biz'))) P.areas = AREAS_BIZ_ONLY;
  else if (f.areas.length && o.areaOptions && !f.systems.includes(ALL_SYSTEMS)) {
    const out = f.areas.map((a) => o.areaOptions!.find((x) => x.id === a)).filter((x): x is AreaOption => !!x && !f.systems.includes(x.systemCode));
    if (out.length) P.areas = areasOutside(out.map((x) => x.name));
  }
  if (f.kind !== 'in' && !f.until) P.until = '외주 · 감리 계정은 사용 기한이 필요합니다';
  if (f.scx && !f.scwhy.trim()) P.scwhy = '조회 범위 예외의 사유를 적으세요';
  if (!P.systems && f.kind !== 'in' && f.systems.includes(ALL_SYSTEMS) && !o.allAck) P.systems = ALL_NOTE;
  return P;
}

/** 조회 범위 예외 — 소속 기본(내부 = 기관 전체, 외주 · 감리 = 담당 시스템만)의 반대 */
const scopeOf = (f: UserForm): 'org' | 'sys' | null => (f.scx ? (f.kind === 'in' ? 'sys' : 'org') : null);

/** 등록 본문 — 이메일 소문자, ID 소문자, 앞뒤 공백 제거 */
export function createBody(f: UserForm): CreateUserRequest {
  const viewScope = scopeOf(f);
  return {
    id: f.id.trim().toLowerCase(),
    company: f.company.trim(),
    org: f.org.trim(),
    name: f.name.trim(),
    phone: f.phone.trim(),
    mail: f.mail.trim().toLowerCase(),
    kind: f.kind,
    roles: f.viewOnly ? [] : [...f.roles],
    viewOnly: f.viewOnly && f.roles.length === 0,
    systems: [...f.systems],
    ...(f.areas.length ? { areas: [...f.areas] } : {}),
    ...(f.project ? { projectId: f.project } : {}),
    until: f.until || null,
    viewScope,
    viewWhy: viewScope ? f.scwhy.trim() : null,
  };
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');

/**
 * 수정 요청 — 바뀐 칸만(빈 객체 = 바뀐 것 없음). 자기 계정은 이름 · 회사 · 부서 · 연락처만(목업 648줄 · UpdateUserRequest 설명).
 * F-183(서버 PATCH가 보내지 않은 기존 필수 칸까지 검사)과 상관없이 화면은 바뀐 칸만 보낸다.
 */
export function patchOf(prev: UserItem, f: UserForm, self: boolean): UpdateUserRequest {
  const out: UpdateUserRequest = {};
  for (const k of ['company', 'org', 'name', 'phone'] as const) if (f[k].trim() !== prev[k]) out[k] = f[k].trim();
  const mail = f.mail.trim().toLowerCase();
  if (mail !== prev.mail.toLowerCase()) out.mail = mail;
  if (self) return out;
  if (f.kind !== prev.kind) out.kind = f.kind;
  if ((f.until || null) !== prev.until) out.until = f.until || null;
  const scope = scopeOf(f);
  const why = scope ? f.scwhy.trim() : null;
  if (scope !== prev.viewScope || why !== (prev.viewWhy ?? null)) {
    out.viewScope = scope;
    out.viewWhy = why;
  }
  const roles = f.viewOnly ? [] : f.roles;
  if (!sameSet(roles, prev.roles)) {
    out.roles = [...roles];
    if (!roles.length) out.viewOnly = true;
  }
  if (!sameSet(f.systems, prev.systems)) out.systems = [...f.systems];
  if (!sameSet(f.areas, prev.areas ?? [])) out.areas = [...f.areas];
  if ((f.project || null) !== (prev.projectId ?? null)) out.projectId = f.project || null;
  return out;
}

/** 칸 묶음 — 양식 값(비교용 글) → 수정 요청의 키 */
const sorted = (a: readonly string[]) => [...a].sort().join(' ');
const GROUPS: ReadonlyArray<readonly [(f: UserForm) => string, readonly (keyof UpdateUserRequest)[]]> = [
  [(f) => f.company.trim(), ['company']],
  [(f) => f.org.trim(), ['org']],
  [(f) => f.name.trim(), ['name']],
  [(f) => f.phone.trim(), ['phone']],
  [(f) => f.mail.trim().toLowerCase(), ['mail']],
  [(f) => f.until, ['until']],
  // 소속 ↔ 조회 범위 · 예외 · 사유 — 서버가 조회 범위를 소속 기본값과 비교해 해석하므로 한 묶음(한 칸만 바뀌어도 묶음으로 충돌 판정, TP109-07)
  [(f) => `${f.kind}|${scopeOf(f) ?? ''}|${scopeOf(f) ? f.scwhy.trim() : ''}`, ['kind', 'viewScope', 'viewWhy']],
  [(f) => sorted(f.viewOnly ? [] : f.roles), ['roles', 'viewOnly']],
  [(f) => sorted(f.systems), ['systems']],
  [(f) => sorted(f.areas), ['areas']],
  [(f) => f.project, ['projectId']],
];

/**
 * 편집 저장 — 편집을 시작할 때의 양식(base)과 지금 양식을 비교해 **사용자가 바꾼 칸만** 보낸다(TP109-01).
 * 그사이 목록이 다시 읽혀 서버 값(latest)이 바뀌었어도 손대지 않은 칸은 싣지 않는다(남이 바꾼 값을 되돌리지 않음).
 * 사용자가 바꾼 칸을 서버에서도 다른 값으로 바꿨으면 conflict — 덮어쓰지 않는다.
 */
export function editPatch(base: UserForm, form: UserForm, latest: UserItem, self: boolean): { patch: UpdateUserRequest; conflict: boolean } {
  const now = formOf(latest);
  const full = patchOf(latest, form, self);
  const patch: UpdateUserRequest = {};
  for (const [val, keys] of GROUPS) {
    const mine = val(form);
    if (mine === val(base)) continue;
    const server = val(now);
    if (server !== val(base)) {
      if (server !== mine) return { patch: {}, conflict: true };
      continue;
    }
    for (const k of keys) if (k in full) Object.assign(patch, { [k]: full[k] });
  }
  return { patch, conflict: false };
}

/** 담당 시스템 선택지 — ‘전체’ + 받은 사용자들의 시스템 코드 합집합(시스템 목록 API는 F-198 뒤 교체) */
export function systemOptions(users: readonly Pick<UserItem, 'systems'>[]): string[] {
  const codes = new Set<string>();
  for (const u of users) for (const s of u.systems) if (s !== ALL_SYSTEMS) codes.add(s);
  return [ALL_SYSTEMS, ...[...codes].sort()];
}

/** 시스템 이름(목업 app.js 247 sysNames = sysNameOf) — nameOf = 시스템 목록의 코드 → 이름(목록에 없으면 코드 그대로). 없으면 코드 그대로 */
export const sysNames = (systems: readonly string[], nameOf: (code: string) => string = (c) => c): string => systems.map(nameOf).join(', ');

/** 계정 → 권한 판정용 Actor(저장된 역할 · 담당 · 상태 · 기한) */
export function actorOfUser(u: UserItem): Actor {
  const a: Actor = { id: u.id, name: u.name, roles: [...u.roles], systems: [...u.systems], status: u.status, kind: u.kind };
  if (u.until) a.until = u.until;
  if (u.pwTemp) a.pwTemp = true;
  return a;
}

/** 할 수 있는 일 — 목업 653줄: 그 계정이 할 수 있는 권한(모두에게 열린 것 빼고) + 담당 범위 꼬리 */
export function permLines(u: UserItem, today: string, nameOf?: (code: string) => string): string[] {
  const actor = actorOfUser(u);
  const ctx = rulesCtxFor(actor, today);
  const all = u.systems.includes(ALL_SYSTEMS);
  const where = all ? '모든 시스템' : sysNames(u.systems, nameOf);
  const lines = PERMS.filter((p) => !p.roles.includes('*') && canUser(ctx, actor, p.id)).map((p) => {
    if (p.id.startsWith('appr.') && p.scope === 'sys') return `${p.n} — 사전 신청은 기관 전체 · 모델 확정은 ${where}`;
    if (p.scope === 'sys' && !(p.adminAll && u.roles.includes('admin'))) return `${p.n} — ${where}`;
    return p.n;
  });
  return lines.length ? lines : ['보기만 (모델 · 사전 · DDL · 산출물)'];
}

/** 서버 시각(ISO) → 이 브라우저 시간대의 날짜(YYYY-MM-DD), 없거나 못 읽으면 ‘—’ — UTC 날짜를 자르면 자정 근처에서 하루 어긋난다 */
export function localDay(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : localToday(d);
}

/** 설정 진입 가드(F-190)의 오류 화면 글 — 목업 settings.html 204줄 `need=Admin&what=설정` 그대로(PERMS settings 역할과 같은지는 시험으로 묶는다) */
export const SETTINGS_NEED = 'Admin';
export const SETTINGS_WHAT = '설정';

/** 선택 결정의 입력 — 화면(설정 › 사용자)이 렌더마다 한 번 부른다 */
export interface SelectionInput {
  list: readonly UserItem[] | undefined;
  pick: string | null;
  mode: 'view' | 'new';
  meId: string;
  /** 발급(등록 · 초기화) 응답 대기 중 */
  pending: boolean;
  /** 아직 창으로 보이지 않은 발급 결과의 대상(없으면 null) */
  unseenFor: string | null;
  /** 창이 보이는 중인 발급 결과의 대상(없으면 null) */
  openFor: string | null;
  /** 지난 렌더 뒤 새 목록이 왔는가 */
  listChanged: boolean;
}

/**
 * 선택 계정 · 패널 모드를 한 곳에서 정한다(TP109-17) — 같은 렌더에 무엇이 함께 와도 아래 순서로만 판단한다.
 * 1. 보이지 않은 발급 결과가 있으면 그 대상(보기 모드) — 목록 자동 선택보다 우선(대상이 빠진 새 목록이 같이 와도)
 * 2. 발급 대기 중이면 그대로(대상 고정, TP109-08)
 * 3. 목록이 없거나 선택이 목록에 있으면 그대로(한 번 정하면 고정, TP109-08)
 * 4. 창이 보이는 중이면 같은 목록에서는 그대로, 새 목록이 오면 다시 고른다(창은 화면이 ‘선택 바뀜 → 지움’으로 닫는다)
 * 5. 그 밖(발급 실패 · 창 닫힘 뒤 포함)은 최신 목록에서 나 아닌 첫 계정(없으면 첫 계정)
 */
export function decideSelection(i: SelectionInput): { pick: string | null; mode: 'view' | 'new' } {
  const keep = { pick: i.pick, mode: i.mode };
  if (i.unseenFor) return { pick: i.unseenFor, mode: 'view' };
  if (i.pending || !i.list) return keep;
  if (i.pick && i.list.some((u) => u.id === i.pick)) return keep;
  if (i.openFor && i.openFor === i.pick && !i.listChanged) return keep;
  const fallback = (i.list.find((u) => u.id !== i.meId) ?? i.list[0])?.id ?? null;
  return { pick: fallback, mode: i.mode };
}

/* ---------- T-P4-104 — 사업 · 저장 전 영향 · 확인 대기 · 이름 · 부서 수정 요청 ---------- */

/** 계정 양식이 쓰는 사업 값(orgListProjects Project의 일부) */
export interface ProjectPick {
  id: string;
  name: string;
  to: string;
  kind: 'out' | 'aud';
  systems: readonly string[];
  endedAt: string | null;
}

/** 사업 선택지 — 끝나지 않은 사업 + 이 계정에 지금 연결된 사업(끝났어도 그대로 둘 수 있다 — 목업 620줄) */
export const projectChoices = <P extends ProjectPick>(all: readonly P[], current: string): P[] => all.filter((p) => !p.endedAt || p.id === current);

/**
 * 사업 고르기 — 목업 670줄 projSel.onchange(N-06 · R-09): 사용 기한 = 사업 종료일, 담당 시스템 = 사업 대상 시스템,
 * 새 계정이 내부로 돼 있으면 소속 = 사업 구분(외주/감리). 이미 저장된 계정의 소속은 그대로(내부 직원이 외주 사업을 맡는 경우).
 * ‘— 없음’(null)을 고르면 사업 연결만 푼다(기한 · 담당은 그대로 — 목업은 아무것도 바꾸지 않는다).
 */
export function applyProject(f: UserForm, p: ProjectPick | null, isNew: boolean): UserForm {
  if (!p) return { ...f, project: '' };
  return { ...f, project: p.id, until: p.to, systems: [...p.systems], kind: isNew && f.kind === 'in' ? p.kind : f.kind };
}

/** 역할 · 담당 시스템 · 할당 영역 값(조회만이면 역할 없음) */
const grantOf = (f: UserForm) => ({ roles: f.viewOnly ? [] : [...f.roles], systems: [...f.systems], areas: f.viewOnly || !f.roles.includes('biz') ? [] : [...f.areas] });

/**
 * 저장 전에 영향(orgGetRoleImpact)을 물어야 하는가 — 목업 692줄 previewHtml의 조건.
 * 등록: 높은 역할 · 위험한 겸임이 있을 수 있으므로 역할이 있으면 묻는다. 수정: 역할 · 담당 시스템 · 할당 영역이 바뀌었거나 위험한 겸임일 때.
 * 자기 계정은 역할 · 담당을 바꿀 수 없어 묻지 않는다.
 */
export function needsImpact(prev: UserItem | null, f: UserForm, self: boolean): boolean {
  if (self) return false;
  const g = grantOf(f);
  if (!prev) return g.roles.length > 0;
  return !sameSet(g.roles, prev.roles) || !sameSet(g.systems, prev.systems) || !sameSet(g.areas, prev.areas ?? []) || !!riskyCombo(g.roles);
}

/**
 * 영향 보기 요청 본문 — 담당에 ‘전체’가 있으면 [‘전체’]만.
 * until = 저장할 기한(D-137) — 저장과 같은 ‘변경 후’ 기한으로 첫 기관 담당자를 판단하게.
 * 수정은 **저장 본문(editPatch가 정한 patch)과 같은 값** — patch에 until이 있을 때만 그 값을 보낸다(TP4104-R01: 편집 중 다른 Admin이 기한을 연장해도
 * 사용자가 기한을 건드리지 않았으면 보내지 않아 서버가 저장과 같은 현재 기한으로 판단). 등록은 기한이 있으면.
 */
export function impactBody(prev: UserItem | null, f: UserForm, patch?: UpdateUserRequest) {
  const g = grantOf(f);
  const until = prev ? (patch && 'until' in patch ? { until: patch.until ?? null } : {}) : f.until ? { until: f.until } : {};
  // ‘전체’는 다른 코드와 함께 보낼 수 없다(영향 보기 400) — 뜻이 같으므로 ‘전체’ 하나로
  return { userId: prev ? prev.id : null, ...g, systems: g.systems.includes(ALL_SYSTEMS) ? [ALL_SYSTEMS] : g.systems, ...until };
}

/** 영향 띠를 보일까 — 수정은 역할 · 담당이 바뀌었거나 겸임 · 확인 대기 · 첫 지정, 등록은 겸임 · 확인 대기 · 첫 지정(목업 694 · 695줄) */
export function showImpact(prev: UserItem | null, f: UserForm, imp: RoleImpact): boolean {
  if (imp.risky || imp.gate !== 'ok') return true;
  if (!prev) return false;
  const g = grantOf(f);
  return !sameSet(g.roles, prev.roles) || !sameSet(g.systems, prev.systems);
}

/** 확인할 기관 담당자가 없음 — 목업 684줄(서버 409 no_confirmer와 같은 문구) */
export const NO_CONFIRMER_HEAD = '확인할 기관 담당자가 없습니다';
export const NO_CONFIRMER_BODY =
  'DA · 기관 담당자 · Admin · 감리를 주려면 신청자(나)와 받는 사람이 아닌 기관 담당자가 확인한 뒤 적용됩니다. 기관 담당자가 아무도 없을 때만 Admin이 첫 1명을 바로 지정할 수 있습니다.';
export const BOOT_LINE = '기관 담당자가 아무도 없어 첫 1명은 바로 지정합니다(감사 로그 · 알림).';

export interface ImpactLine {
  text: string;
  /** 앞에 굵게 붙는 머리(예: ‘기관 담당자 확인 대기’) */
  head?: string;
  warn?: boolean;
  /** 뒤에 굵게 붙는 말 */
  tail?: string;
}

const permName = (id: string) => PERMS.find((p) => p.id === id)?.n ?? id;
const roleNames = (rs: readonly Role[]) => rs.map((r) => ROLE_NAME[r]).join(' · ');

/** 영향 띠 줄 — 목업 694 ~ 699줄. areaName = 영역 id → 이름 */
export function impactLines(imp: RoleImpact, areaName: (id: string) => string = (x) => x): ImpactLine[] {
  const out: ImpactLine[] = [];
  if (imp.plus.length) out.push({ text: `늘어나는 일: ${imp.plus.map(permName).join(' · ')}` });
  if (imp.minus.length) out.push({ text: `줄어드는 일: ${imp.minus.map(permName).join(' · ')}` });
  if (imp.systems && !sameSet(imp.systems.before, imp.systems.after)) out.push({ text: `담당 시스템: ${sysNames(imp.systems.before) || '—'} → ${sysNames(imp.systems.after) || '—'}` });
  if (imp.lostDocs.length)
    out.push({
      text: `처리하던 결재 ${imp.lostDocs.length}건에서 빠집니다 — ${imp.lostDocs.join(', ')}`,
      warn: true,
      ...(imp.orphanDocs.length ? { tail: '그중 다른 처리자가 없는 문서가 있습니다' } : {}),
    });
  if (imp.gate === 'confirm' && imp.confirm) {
    const c = imp.confirm;
    const what = [roleNames(c.roles), c.systems.length ? `담당 시스템 넓히기(${sysNames(c.systems)})` : '', c.areas.length ? `할당 업무 영역 넓히기(${c.areas.map(areaName).join(', ')})` : '']
      .filter(Boolean)
      .join(' · ');
    out.push({ head: '기관 담당자 확인 대기', text: `: ${what} — 확인 전에는 나머지 역할로 일합니다` });
  }
  if (imp.gate === 'boot') out.push({ text: BOOT_LINE });
  if (imp.risky) out.push({ head: '위험한 겸임', text: ` — ${imp.risky}`, warn: true });
  return out;
}

/** 사유가 필요한가 · 칸 이름 — 겸임이면 ‘겸임 · 부여 사유’, 확인 대기 · 첫 지정이면 ‘부여 사유’(목업 699줄) */
export function impactWhy(imp: RoleImpact): string | null {
  if (imp.risky) return '겸임 · 부여 사유';
  if (imp.gate !== 'ok') return '부여 사유';
  return null;
}

/** 저장 결과가 확인 요청이면 알림 — 목업 553줄 ‘(이름): (역할)는 기관 담당자 확인 뒤 적용됩니다’ */
export function pendingToast(name: string, roles: readonly Role[], widened: { systems: boolean; areas: boolean }): string {
  const what = [roleNames(roles), widened.systems ? '담당 시스템 넓히기' : '', widened.areas ? '할당 업무 영역 넓히기' : ''].filter(Boolean).join(' · ');
  return `${name}: ${what}는 기관 담당자 확인 뒤 적용됩니다`;
}

/** 계정 패널의 확인 대기 띠 — 목업 623줄 ‘역할 확인 대기 — (요청 제목) · 기관 담당자가 확인하면 적용됩니다’. 요청을 못 읽었으면 대기 역할 이름으로 */
export function pendingBanner(u: Pick<UserItem, 'id' | 'name' | 'pendingRoles'>, reqs: readonly Pick<AdminRequest, 'kind' | 'target' | 'status' | 'title'>[] | undefined): string | null {
  const mine = (reqs ?? []).filter((r) => (r.kind === 'role_grant' || r.kind === 'role_widen') && r.target === u.id && r.status === 'wait');
  if (mine.length) return mine.map((r) => r.title).join(' · ');
  if (u.pendingRoles?.length) return `역할 부여 — ${u.name}: ${roleNames(u.pendingRoles)}`;
  return null;
}

/** 이름 · 부서 수정 요청 문구 — 목업 app.js 696줄 profReqText */
export function profileText(before: ProfileValues, after: ProfileValues): string {
  return [after.name !== before.name ? `이름 ${before.name || '—'} → ${after.name}` : '', after.org !== before.org ? `부서 ${before.org || '—'} → ${after.org}` : ''].filter(Boolean).join(' · ');
}
const isProfile = (v: unknown): v is ProfileValues => !!v && typeof v === 'object' && typeof (v as ProfileValues).name === 'string' && typeof (v as ProfileValues).org === 'string';
/** 이 계정의 대기 중인 이름 · 부서 수정 요청(가장 최근 하나) */
export function profileRequestOf<R extends Pick<AdminRequest, 'kind' | 'target' | 'status' | 'before' | 'after' | 'createdAt'>>(reqs: readonly R[] | undefined, userId: string): (R & { text: string }) | null {
  const r = (reqs ?? []).filter((x) => x.kind === 'profile' && x.target === userId && x.status === 'wait').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!r || !isProfile(r.before) || !isProfile(r.after)) return null;
  return { ...r, text: profileText(r.before, r.after) };
}
