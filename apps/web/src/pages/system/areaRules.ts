/**
 * 시스템 홈(SC-30) 순수 규칙 — 목업 system.html pageInit(89줄 ~) · app.js workLabel(710줄).
 * - 상태 배지 · 작성 상태 칩 6개(FB-3 — T-P2-G6F12c)는 응답의 version.work · tables · reviewStep · submittedAt을 @neodb/rules workLabel · workStateOf에 넣은 결과로:
 *   작업 전 · 작업 중 · 작업 완료 · 결재 전 · 검토 중(단계) · 확정 v{n}. 검토 중이면 그 아래 문서 번호(reviewDocId — 볼 수 있는 사람에게만 실린다)
 * - 권한 판정은 @neodb/rules canUser 하나로(session/access) — 역할상 못 하면 숨김, 지금만 못 하면 흐리게 + 이유(R-17)
 * - 응답 오류 문구는 목업 그대로(013 · 029 · 032), 그 밖은 domain 문구 · §11.2 실패 문구
 */
import type { Me, WorkState } from '@neodb/api-client';
import { ERRORS, WORK_CHIP_NAME, WORK_LABEL_STS, formatMessage, type Actor, type ApiError, type ModelVersionState, type NamingTemplate, type Role, type WorkLabelSt, type WorkReviewStep } from '@neodb/domain';
import { canUser, workLabel, workStateOf } from '@neodb/rules';
import { TONE_CLS, dayOf } from '../model/workRules';
import { accessFor, meToActor, rulesCtxFor, type Access } from '../../session/access';
import { isPwChangeOnly, rawCodeOf, type Failed } from '../../session/authError';
import { failureSentence } from '../../session/failure';
import { actorRefused } from '../../session/actor';

/* ---------- 문구(목업 그대로) ---------- */
/** 실행 시점에 권한 없음 — 만들기(BH-system-013) */
export const CREATE_DENY = '이 시스템에 업무 영역을 만들 권한이 없습니다';
/** 영역 정보 수정 흐리게 · 실행 시점 거부(BH-system-024 · 032) */
export const AREA_INFO_DENY = '이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)';
/** 같은 이름(BH-system-029) */
export const AREA_DUP = '이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)';
/** 이름 비움(BH-system-028) */
export const NAME_REQUIRED = '이름을 입력하세요';
/** 바뀐 것 없음(BH-system-030) */
export const NO_CHANGE = '바뀐 내용이 없습니다';

/* ---------- 조사 ---------- */
const PAIRS = { '이/가': ['이', '가'], '을/를': ['을', '를'], '은/는': ['은', '는'] } as const;
/** 마지막 글자가 한글이면 받침으로 고르고, 아니면 ‘이(가)’ 꼴 */
export function josa(word: string, pair: keyof typeof PAIRS): string {
  const [withB, without] = PAIRS[pair];
  const c = word.charCodeAt(word.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return `${word}${withB}(${without})`;
  return word + ((c - 0xac00) % 28 ? withB : without);
}

/** 목업 josa(app.js 118줄) — 마지막 글자에 받침이 있으면 앞, 없으면(한글이 아니어도) 뒤: ‘통합ERP가’(system.html 135 · model.html 2876) */
export function josaM(word: string, pair: keyof typeof PAIRS): string {
  const [withB, without] = PAIRS[pair];
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withB : without);
}

/* ---------- 머리 · 요약 ---------- */
export interface SysHead {
  name?: string;
  dbms: string;
  dbmsVersion: string;
  schema: string;
}
/** ‘Oracle 19c · RQMS’(목업 95줄 `${s.db} · ${s.schema}`) */
export const sysBadge = (s: SysHead): string => `${`${s.dbms} ${s.dbmsVersion}`.trim()} · ${s.schema}`;
export const sysDocTitle = (name: string): string => `${name} · 시스템 홈 · NeoDB`;

/** 요약 칸 — 테이블 · 컬럼 수는 계약에 없어 ‘—’(BH-system-009) */
export function summaryOf(s: { naming: Pick<NamingTemplate, 'table'>; finalModel: boolean }, areaCount: number) {
  return { areas: String(areaCount), tc: '—', naming: s.naming.table, final: s.finalModel ? '사용' : '안 함' };
}

/* ---------- 상태 배지 · 작업 버전 ---------- */
export interface VersionLike {
  state: ModelVersionState;
  ver: number;
  baseVer: number | null;
}
export const verText = (v: Pick<VersionLike, 'ver' | 'baseVer'>): { main: string; sub: string } => ({
  main: `v${v.ver}`,
  sub: v.baseVer ? `(v${v.baseVer} 확정 기준)` : '(확정본 없음)',
});

/** 영역 행의 작성 상태 입력 — 응답 Area의 version(state · ver · work) · tables · reviewStep · submittedAt */
export interface AreaWorkIn {
  version: Pick<VersionLike, 'state' | 'ver'> & { work: WorkState | null };
  tables: number;
  reviewStep: WorkReviewStep | null;
  submittedAt: string | null;
}
/**
 * 상태 열(system.html 148 ~ 149) — @neodb/rules workLabel 한 배지(작업 전 · 작업 중 · 작업 완료 · 결재 전 · 검토 중(단계) · 확정 v{n})와
 * 그 아래 ‘시작 MM-DD · 완료 MM-DD’(workStateOf — 결재 중 · 확정은 완료일 = 신청일). ws = 상태 칩 · data-ws 값
 */
export function areaWork(a: AreaWorkIn): { ws: WorkLabelSt; t: string; cls: string; sub: string } {
  const lock = { state: a.version.state, ver: a.version.ver, step: a.reviewStep, docDay: a.submittedAt };
  const L = workLabel(a.version.work, lock, a.tables);
  const w = workStateOf(a.version.work, lock, a.tables);
  const sub = [w.startAt ? `시작 ${dayOf(w.startAt).slice(5)}` : '', w.doneAt ? `완료 ${dayOf(w.doneAt).slice(5)}` : ''].filter(Boolean).join(' · ');
  return { ws: L.st, t: L.text, cls: TONE_CLS[L.tone], sub };
}
/** 수정 열 = 결재 문서 신청일(system.html 150 L.doc.date), 없으면 ‘—’ */
export const areaDay = (submittedAt: string | null): string => dayOf(submittedAt) || '—';

/* ---------- 작성 상태 칩 · 주소 ---------- */
export type Ws = '' | WorkLabelSt;
/** system.html 39 — 전체 + 다섯 상태(이름은 domain WORK_CHIP_NAME) */
export const WS_CHIPS: ReadonlyArray<readonly [Ws, string]> = [['', '전체'], ...WORK_LABEL_STS.map((k) => [k, WORK_CHIP_NAME[k]] as const)];

export function readWs(search: string): Ws {
  const v = new URLSearchParams(search).get('ws') ?? '';
  return WS_CHIPS.some(([k]) => k === v) ? (v as Ws) : '';
}
/** 칩을 바꾼 주소의 검색 — 다른 값은 그대로 */
export function withWs(search: string, ws: Ws): string {
  const p = new URLSearchParams(search);
  if (ws) p.set('ws', ws);
  else p.delete('ws');
  const s = p.toString();
  return s ? `?${s}` : '';
}
export const filterByWs = <T extends AreaWorkIn>(areas: readonly T[], ws: Ws): T[] => areas.filter((a) => !ws || areaWork(a).ws === ws);

/** ?area=<id>&act=edit(모델 트리 영역 메뉴에서 옴 — BH-system-052). move · off는 W1 밖 */
export function readAct(search: string): { area: string; act: 'edit' | 'move' | 'off' } | null {
  const p = new URLSearchParams(search);
  const area = p.get('area');
  const act = p.get('act');
  // move · off(T-P6-402 — 모델 트리 영역 메뉴 · 복제 뒤 원본 정리 · 정리 요청 알림 링크, 목업 system.html 345줄)
  return area && (act === 'edit' || act === 'move' || act === 'off') ? { area, act } : null;
}

/* ---------- 새 업무 영역 ---------- */
export const canCreateName = (v: string): boolean => v.trim().length > 0;
export function excelHref(name: string): string {
  const n = name.trim();
  return n ? `/import-excel?${new URLSearchParams({ name: n }).toString()}` : '/import-excel';
}
export const createdText = (name: string): string => `업무 영역 ‘${name}’을(를) 만들었습니다 — v1 작업 버전`;

/* ---------- 권한 ---------- */
/** [+ 업무 영역] — 할 수 있음 보임 · 역할 없음 숨김 · 담당 시스템 밖 · 기한 등 흐리게 + 이유(BH-system-005 ~ 007) */
export function addAreaAccess(me: Me, sys: { code: string; name: string }, today: string): Access {
  const now = meToActor(me);
  const ctx = rulesCtxFor(now, today);
  if (canUser(ctx, now, 'area.create', { system: sys.code })) return { state: 'show' };
  const base = accessFor(me, 'area.create', today);
  if (base.state !== 'show') return base;
  return { state: 'dim', reason: `내 담당 시스템에 ${josaM(sys.name, '이/가')} 없어 업무 영역을 만들 수 없습니다` };
}

/** ⋯ ‘영역 정보 수정’ — area.info 역할 없으면 숨김(⋯ 자체가 없음, W1 메뉴는 이 항목뿐), 담당 시스템 밖 흐리게 + 이유(BH-system-023 · 024) */
export function areaInfoAccess(me: Me, area: { systemCode: string }, today: string): Access {
  const now = meToActor(me);
  const ctx = rulesCtxFor(now, today);
  if (canUser(ctx, now, 'area.info', { system: area.systemCode })) return { state: 'show' };
  const base = accessFor(me, 'area.info', today);
  if (base.state !== 'show') return base;
  return { state: 'dim', reason: AREA_INFO_DENY };
}

/* ---------- 영역 정보 수정 ---------- */
/** 담당 표시 — 계약은 사용자 id만 준다(이름 칸 없음). 나는 이름으로 */
export const ownerLabel = (owner: string, me: Pick<Me, 'id' | 'name'>): string => (owner === me.id ? `${me.name} (나)` : owner);

/** 편집자 판정에 쓰는 사용자 — iamListUsers(UserItem) 또는 cc 후보(CcCandidate — 담당 시스템 · 상태 칸 없음, 이미 그 시스템 범위로 거른 목록) */
export interface EditorUser {
  id: string;
  name: string;
  org?: string;
  roles: Role[];
  systems?: string[];
  status?: string;
  kind?: Actor['kind'];
  until?: string | null;
}
/**
 * 이 시스템을 편집할 수 있는 사용자(목업 system.html 197 · 141 — status !== 'stopped' && canUser(model.edit, { system })).
 * 담당 시스템 칸이 없는 후보는 이미 그 시스템 범위로 거른 목록이라 그 시스템 담당으로 본다(조정자 답 — T-P2-G6F07 A안).
 */
export function editorsOf<U extends EditorUser>(users: readonly U[], code: string, today: string): U[] {
  return users.filter((u) => {
    if (u.status === 'stopped') return false;
    const a: Actor = { id: u.id, name: u.name, roles: [...u.roles], systems: u.systems ? [...u.systems] : [code], status: u.status === 'locked' ? 'locked' : 'active' };
    if (u.kind) a.kind = u.kind;
    if (u.until) a.until = u.until;
    return canUser(rulesCtxFor(a, today), a, 'model.edit', { system: code });
  });
}

/** 무담당 경고(BH-system-014 · system.html 141) */
export const noEditorText = (sysName: string): string => `${josa(sysName, '을/를')} 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다`;

/**
 * 담당 모델러 후보 — ‘(정하지 않음)’ + 그 시스템을 편집할 수 있는 사용자 전체(목업 system.html 197 — ‘이름 · 소속’).
 * editors = 편집자 목록(모르면 null — 읽을 권한이 없거나 실패: 지금 담당 + 나만, F-312). 지금 담당이 목록 밖이면 값을 지키려 덧붙인다.
 */
export function ownerOptions(
  owner: string | null,
  me: Pick<Me, 'id' | 'name'>,
  meCanEdit: boolean,
  editors: ReadonlyArray<{ id: string; name: string; org?: string }> | null = null,
): Array<{ value: string; label: string }> {
  const out = [{ value: '', label: '(정하지 않음)' }];
  if (!editors) {
    if (owner) out.push({ value: owner, label: ownerLabel(owner, me) });
    if (meCanEdit && owner !== me.id) out.push({ value: me.id, label: ownerLabel(me.id, me) });
    return out;
  }
  for (const u of editors) out.push({ value: u.id, label: u.id === me.id ? ownerLabel(me.id, me) : u.org ? `${u.name} · ${u.org}` : u.name });
  if (meCanEdit && !out.some((o) => o.value === me.id)) out.push({ value: me.id, label: ownerLabel(me.id, me) });
  if (owner && !out.some((o) => o.value === owner)) out.push({ value: owner, label: ownerLabel(owner, me) });
  return out;
}

export interface AreaInfoForm {
  name: string;
  description: string;
  /** '' = 정하지 않음 */
  owner: string;
}
export type AreaInfoPatch = Partial<{ name: string; description: string; owner: string | null }>;
/** 바뀐 칸만 — 없으면 null(BH-system-030) */
export function infoPatch(a: { name: string; description: string; owner: string | null }, f: AreaInfoForm): AreaInfoPatch | null {
  const p: AreaInfoPatch = {};
  const name = f.name.trim();
  if (name !== a.name) p.name = name;
  if (f.description !== a.description) p.description = f.description;
  const owner = f.owner || null;
  if (owner !== a.owner) p.owner = owner;
  return Object.keys(p).length ? p : null;
}

/* ---------- 오류 갈래 ---------- */
export type AreaAction = 'create' | 'save';
/** actor = 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02) */
export type AreaFailure = { kind: 'session' } | { kind: 'actor' } | { kind: 'field'; text: string } | { kind: 'toast'; text: string };
const HEAD: Record<AreaAction, string> = { create: '만들지 않았습니다', save: '저장하지 않았습니다' };

/** domain code의 문구(자리 값 없이 쓸 수 있을 때만) — 소문자 · 모르는 code는 undefined(일시적 오류 문구로) */
export function knownText(e?: ApiError): { message: string } | undefined {
  if (!e || rawCodeOf(e) !== null || !ERRORS[e.code]) return undefined;
  try {
    return { message: formatMessage(ERRORS[e.code].key) };
  } catch {
    return undefined;
  }
}

export function areaFailure(r: Failed | undefined, action: AreaAction): AreaFailure {
  const fail = (e?: ApiError): AreaFailure => {
    return { kind: 'toast', text: failureSentence(HEAD[action], knownText(e)) };
  };
  if (!r) return fail();
  const { status, error: e } = r;
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  if (actorRefused(r)) return { kind: 'actor' };
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return { kind: 'toast', text: formatMessage('error.permission.changed') };
  if (status === 403) return { kind: 'toast', text: action === 'create' ? CREATE_DENY : AREA_INFO_DENY };
  if (e.code === 'CONFLICT_DUPLICATE') return { kind: 'field', text: AREA_DUP };
  if (e.code === 'CONFLICT_STALE_REVISION') return { kind: 'toast', text: formatMessage('error.conflict.staleRevision') };
  if (status === 400 && e.field === 'name' && e.code === 'VALIDATION_REQUIRED_INPUT') return { kind: 'field', text: NAME_REQUIRED };
  if (status === 400 && e.field === 'name') return { kind: 'field', text: e.message };
  // 담당 자격(서버가 실제 기한 · 역할로 다시 판정 — TPG6F07-03): 창은 그대로, 서버 이유를 알림으로
  if (status === 400 && e.field === 'owner') {
    const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
    return { kind: 'toast', text: typeof reason === 'string' && reason ? `${HEAD[action]} — ${reason}` : failureSentence(HEAD[action], knownText(e)) };
  }
  return fail(status >= 500 ? undefined : e);
}
