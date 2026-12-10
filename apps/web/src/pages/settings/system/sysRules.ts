/**
 * 설정 › 시스템(SC-41) 순수 규칙 — 목업 settings.html 시스템 탭(97 ~ 125줄) · 등록 · 정보 저장 검사(316 ~ 362줄).
 * - 화면 검사와 서버 응답(400 · 409)은 같은 문구로(BH-settings-055 ~ 063 · 065 · 068 · 070 · 075)
 * - 계약의 시스템에는 사용 중지 칸이 없다 — 같은 이름 · 코드 검사는 받은 시스템 모두로(사용 중지 · 영구 삭제 코드 예약은 W1 밖)
 */
import { DBMS_LIST, SYSTEM_CODE_RE, formatMessage, type Dbms, type NamingTemplate } from '@neodb/domain';
import { NAMING_FIELDS } from '@neodb/domain';
import { knownText } from '../../system/areaRules';
import { isPwChangeOnly, type Failed } from '../../../session/authError';
import { failureSentence } from '../../../session/failure';
import { actorRefused } from '../../../session/actor';

/* ---------- 문구 ---------- */
export const T = {
  nameReq: '시스템 이름을 입력하세요',
  nameDup: '사용 중인 시스템에 같은 이름이 있습니다',
  nameIsCode: '다른 시스템의 코드와 같은 이름은 쓸 수 없습니다',
  codeFmt: '코드는 영문 대문자로 시작하는 2~10자입니다',
  codeDup: '같은 코드의 시스템이 있습니다(사용 중지한 시스템 포함 — 코드는 다시 쓸 수 없습니다)',
  codeIsName: '다른 시스템의 이름과 같은 코드는 쓸 수 없습니다',
  schemaReq: '기본 스키마를 입력하세요',
  okReq: 'DBMS를 바꿀 수 없다는 것을 확인해 주세요',
  regRace: '다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다',
  infoRace: '다른 탭에서 같은 이름을 먼저 썼습니다 — 다시 열어 확인하세요',
  infoSaved: '시스템 정보를 저장했습니다 — 확정본과 이미 만든 DDL은 당시 값으로 남습니다 · 감사 로그에 기록',
  noChange: '바뀐 내용이 없습니다',
  ro: 'DBMS는 시스템을 등록할 때 정하고 바꿀 수 없습니다. 버전 · 스키마는 위 [시스템 정보]에서 고칩니다.',
  infoDbms: 'DBMS는 바꿀 수 없습니다 — 잘못 넣었으면 올바른 DBMS로 시스템을 새로 등록하고, 업무 영역을 시스템 홈의 [⋯ › 다른 시스템으로 옮기기 · 복제]로 옮긴 뒤 이 시스템을 사용 중지합니다.',
  reverted: '마지막 저장값으로 되돌렸습니다',
} as const;
/** 실행 순간 settings 권한 없음(BH-settings-075) */
export const ADMIN_ONLY = 'Admin만 할 수 있습니다';
export const regDoneText = (name: string): string => `시스템 ‘${name}’을(를) 등록했습니다 — 옮길 업무 영역이 있으면 원래 시스템 홈의 영역 ⋯ › [다른 시스템으로 옮기기 · 복제]`;

/* ---------- 표시 ---------- */
const DBMS_NAME: Readonly<Record<Dbms, string>> = { Oracle: 'Oracle', PostgreSQL: 'PostgreSQL', Tibero: 'Tibero', MySQL: 'MySQL / MariaDB' };
/** 목업 고르기 상자 순서(Oracle · PostgreSQL · Tibero · MySQL / MariaDB) */
export const DBMS_OPTIONS: ReadonlyArray<readonly [Dbms, string]> = (['Oracle', 'PostgreSQL', 'Tibero', 'MySQL'] as const).map((d) => [d, DBMS_NAME[d]] as const);
export const dbmsLabel = (d: string): string => (DBMS_LIST as readonly string[]).includes(d) ? DBMS_NAME[d as Dbms] : d;
/** ‘19c · RQMS’ — 버전이 없으면 스키마만 */
export const verSchema = (s: { dbmsVersion: string; schema: string }): string => [s.dbmsVersion.trim(), s.schema].filter(Boolean).join(' · ');

/** 타입 매핑 요약(BH-settings-049) — 정책 판은 시스템 매핑의 rev */
export function typeMapSummary(m: { types: ReadonlyArray<{ ab: string; kind: string }>; rules: Readonly<Record<string, readonly unknown[] | undefined>>; rev: number }) {
  const add = m.types.filter((t) => t.kind !== 'std').length;
  return { total: m.types.length, std: m.types.length - add, add, miss: m.types.filter((t) => !(m.rules[t.ab] ?? []).length).map((t) => t.ab), ver: m.rev };
}

/* ---------- 명명 템플릿 ---------- */
export const namingChanges = (a: NamingTemplate, b: NamingTemplate): number => NAMING_FIELDS.filter((k) => a[k] !== b[k]).length;
/** 미리보기 한 줄 — 첫 표본의 테이블 · PK · FK 이름(목업 105줄 ‘DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1’) */
export function previewLine(rows: ReadonlyArray<{ sample: number; kind: string; before: string; after: string }>, side: 'before' | 'after'): string {
  return rows
    .filter((r) => r.sample === 0 && r.kind !== 'index')
    .map((r) => r[side])
    .join(' · ');
}

/* ---------- 입력 검사 ---------- */
export type RegField = 'name' | 'code' | 'schema' | 'ok';
export interface RegForm {
  name: string;
  code: string;
  description: string;
  dbms: string;
  dbmsVersion: string;
  schema: string;
  ok: boolean;
}
type Sys = { code: string; name: string };

/** 코드 입력 정리 — 영문 대문자 · 숫자만, 10자(BH-settings-055) */
export const normalizeCode = (s: string): string =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);

function nameErr(name: string, others: readonly Sys[]): string | null {
  if (!name) return T.nameReq;
  if (others.some((s) => s.name === name)) return T.nameDup;
  if (others.some((s) => s.code === name)) return T.nameIsCode;
  return null;
}

/** 등록 검사 — 칸 순서대로(첫 칸에 포커스, BH-settings-056 ~ 063) */
export function regErrors(f: RegForm, systems: readonly Sys[]): Array<[RegField, string]> {
  const out: Array<[RegField, string]> = [];
  const name = f.name.trim();
  const code = f.code.trim();
  const ne = nameErr(name, systems);
  if (ne) out.push(['name', ne]);
  if (!SYSTEM_CODE_RE.test(code)) out.push(['code', T.codeFmt]);
  else if (systems.some((s) => s.code === code)) out.push(['code', T.codeDup]);
  else if (systems.some((s) => s.name === code)) out.push(['code', T.codeIsName]);
  if (!f.schema.trim()) out.push(['schema', T.schemaReq]);
  if (!f.ok) out.push(['ok', T.okReq]);
  return out;
}

export type InfoField = 'name' | 'schema';
/** 정보 검사 — 자기 시스템은 빼고(BH-settings-068) */
export function infoErrors(f: { name: string; schema: string }, selfCode: string, systems: readonly Sys[]): Array<[InfoField, string]> {
  const out: Array<[InfoField, string]> = [];
  const ne = nameErr(f.name.trim(), systems.filter((s) => s.code !== selfCode));
  if (ne) out.push(['name', ne]);
  if (!f.schema.trim()) out.push(['schema', T.schemaReq]);
  return out;
}

export interface InfoForm {
  name: string;
  description: string;
  dbmsVersion: string;
  schema: string;
}
/** 바뀐 칸만(DBMS는 보내지 않는다 — 계약 SystemUpdate), 없으면 null(BH-settings-069) */
export function infoPatch(s: InfoForm, f: InfoForm): Partial<InfoForm> | null {
  const p: Partial<InfoForm> = {};
  const nv: InfoForm = { name: f.name.trim(), description: f.description.trim(), dbmsVersion: f.dbmsVersion.trim(), schema: f.schema.trim() };
  for (const k of ['name', 'description', 'dbmsVersion', 'schema'] as const) if (nv[k] !== s[k]) p[k] = nv[k];
  return Object.keys(p).length ? p : null;
}

/* ---------- 오류 갈래 ---------- */
/**
 * 저장 성공 알림(목업 settings.html 499줄 saveAll toast) — changes = 결재 정책 변경 문장(있으면 ‘다음 신청부터 적용 · 감사 로그’),
 * 없으면 바뀐 탭 이름. 저장 바 ‘저장됨 · 시각’(429줄 showSaved)과 함께 띄운다
 */
export function savedToastText(changes: readonly string[], tabs: readonly string[]): string {
  if (changes.length) return `저장했습니다 — ${changes.join(' · ')}. 다음 신청부터 적용되고 감사 로그에 남았습니다`;
  return tabs.length ? `저장했습니다 — ${tabs.join(', ')}` : '바뀐 설정이 없습니다';
}
/** 시스템 탭 저장 — 모델 확정 최종 승인을 바꿨으면 결재선 문장(목업 495줄 ‘결재선: … 모델 최종 승인’), 명명 템플릿만이면 탭 이름 */
export function sysSavedToast(sent: { finalModel?: boolean }): string {
  return savedToastText(sent.finalModel === undefined ? [] : [`결재선: 모델 확정 최종 승인 ${sent.finalModel ? '켬' : '끔'}`], ['시스템']);
}

export type SysAction = 'reg' | 'info' | 'save';
/** actor = 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02) */
export type SysFailure = { kind: 'session' } | { kind: 'actor' } | { kind: 'field'; field: RegField; text: string } | { kind: 'toast'; text: string };
const HEAD: Record<SysAction, string> = { reg: '등록하지 않았습니다', info: '저장하지 않았습니다', save: '저장하지 않았습니다' };
const FIELD_TEXT: Readonly<Record<string, string>> = { name: T.nameReq, schema: T.schemaReq, code: T.codeFmt };

export function sysFailure(r: Failed | undefined, action: SysAction): SysFailure {
  if (!r) return { kind: 'toast', text: failureSentence(HEAD[action]) };
  const { status, error: e } = r;
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  if (actorRefused(r)) return { kind: 'actor' };
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return { kind: 'toast', text: formatMessage('error.permission.changed') };
  if (status === 403) return { kind: 'toast', text: ADMIN_ONLY };
  if (e.code === 'CONFLICT_DUPLICATE') return action === 'reg' ? { kind: 'field', field: 'code', text: T.regRace } : { kind: 'toast', text: T.infoRace };
  if (e.code === 'CONFLICT_STALE_REVISION') return { kind: 'toast', text: formatMessage('error.conflict.staleRevision') };
  if (status === 400 && e.field && e.field in FIELD_TEXT && action !== 'save') return { kind: 'field', field: e.field as RegField, text: FIELD_TEXT[e.field]! };
  return { kind: 'toast', text: failureSentence(HEAD[action], status >= 500 ? undefined : knownText(e)) };
}
