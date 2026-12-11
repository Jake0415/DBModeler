/**
 * 신청 폼 입력 형식(PN-12 — 목업 dictionary.html add 581줄의 필수 · 길이 부분만) — 단어 · 도메인 · 용어 · 엔터티 용어.
 * 같은 이름 · 금칙어 · 약어 겹침 · 분해 미등록 단어 같은 규칙 검사는 rules checkItem(T-P2-201b) 몫 — 포트 check.ts(D-036)로 받는다.
 */
import { DEFAULT_LOGICAL_TYPES, PRIVACY_LIMITS, TYPE_SCOPE_COMMON, privacyTextLen, type CheckPolicy, type LogicalType } from '@neodb/domain';
import { physType, scaleSepOf } from '@neodb/rules';
import { newRowKey, type BasketRow } from './basket';
import { noPrivacy } from './change';

export type FormResult = { row: BasketRow } | { error: string; field: string };

const t = (s: string | undefined) => (s ?? '').trim();
const isInt = (s: string, min: number) => /^\d+$/.test(s) && Number(s) >= min;
const valsOf = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ''));

export interface WordForm {
  name: string;
  abbr: string;
  eng: string;
  fmt: string;
  syn: string;
  forbid: string;
  desc: string;
}
export function wordRow(f: WordForm): FormResult {
  if (!t(f.name)) return { error: '단어명을 입력하세요', field: 'wd-name' };
  if (!t(f.abbr)) return { error: '영문약어명을 입력하세요', field: 'wd-abbr' };
  return { row: { key: newRowKey(), kind: 'word', op: 'add', name: t(f.name), abbr: t(f.abbr), vals: valsOf({ eng: t(f.eng), fmt: f.fmt, syn: t(f.syn), forbid: t(f.forbid), desc: t(f.desc) }) } };
}

/** 도메인 논리 타입(문자 · 숫자 · 날짜 …) — domain DEFAULT_LOGICAL_TYPES의 사용 중 타입(표준 · 추가 · DBMS 전용 — 목업 dm-type 786줄) */
export const DOMAIN_TYPES = DEFAULT_LOGICAL_TYPES.filter((x) => x.status === '사용');
const TYPE_KIND: Readonly<Record<string, string>> = { std: '표준', add: '추가', dbms: 'DBMS 전용' };
/** 시스템 코드 → 이름(모르면 null) */
type SysName = (code: string) => string | null;
const noName: SysName = () => null;
/** 시스템 전용 타입이면 그 시스템 코드 */
export const onlySystem = (t: Pick<LogicalType, 'scope'> | undefined): string | null => (t && t.scope !== TYPE_SCOPE_COMMON ? t.scope : null);
/** 논리 타입 선택지 글자(목업 786줄: ‘{이름} · {축약명}’, 표준이 아니면 ‘ ({종류}[ · {시스템} 전용])’) */
export function typeLabel(t: LogicalType, sysName: SysName = noName): string {
  const sys = onlySystem(t);
  return `${t.name} · ${t.ab}${t.kind !== 'std' ? ` (${TYPE_KIND[t.kind] ?? t.kind}${sys ? ` · ${sysName(sys) ?? sys} 전용` : ''})` : ''}`;
}
/** 논리 타입별 길이 칸(목업 801 ~ 805줄) — 라벨 · 길이/소수점 쓸 수 있나 · 도움말 */
export function typeSpec(ab: string, types: readonly LogicalType[] = DOMAIN_TYPES, sysName: SysName = noName): { lenLabel: string; lenOn: boolean; scOn: boolean; help: string } {
  const t = types.find((x) => x.ab === ab);
  const arg = t?.arg ?? 'n';
  const sys = onlySystem(t);
  const dbms = t?.kind === 'dbms' ? String(t.dbms ?? 'Oracle').split(' ')[0] : '';
  return {
    lenLabel: arg === 'f' ? '초 아래 자릿수 (0~9)' : arg === 'p,s' ? '정밀도 *' : arg === '' ? '길이 — 쓰지 않음' : '길이 *',
    lenOn: arg !== '',
    scOn: arg === 'p,s',
    help: arg === 'f' ? '0이면 초 단위(이름에 숫자 안 붙음) · 1~9면 밀리초 등' : sys ? `${sysName(sys) ?? sys} 전용 타입 — 이 도메인도 그 시스템 전용` : dbms ? `${dbms} 전용 — 다른 DBMS 시스템에서는 변환 불가` : '',
  };
}

/**
 * 도메인 그룹 · 분류(목업 app.js GROUPS0 — 도메인 그룹 · 분류 화면이 P3 자리표시라 기본 목록).
 * 사전 문맥(check-context — G6F14)이 그룹 · 분류를 주면 그것을 쓴다(groupsOf).
 */
export interface DomainGroupOpt {
  id: string;
  name: string;
}
export interface DomainClassOpt {
  name: string;
  group: string;
  fw: string;
}
export const DEFAULT_GROUPS: readonly DomainGroupOpt[] = [
  { id: 'G1', name: '날짜/시간' },
  { id: 'G2', name: '번호' },
  { id: 'G3', name: '명칭' },
  { id: 'G4', name: '코드' },
  { id: 'G5', name: '금액' },
  { id: 'G6', name: '수량' },
];
export const DEFAULT_CLASSES: readonly DomainClassOpt[] = [
  { name: '연월일', group: 'G1', fw: '일자' },
  { name: '일시', group: 'G1', fw: '일시' },
  { name: 'ID', group: 'G2', fw: 'ID' },
  { name: '번호', group: 'G2', fw: '번호' },
  { name: '일련번호', group: 'G2', fw: '순번' },
  { name: '명', group: 'G3', fw: '명' },
  { name: '내용', group: 'G3', fw: '내용' },
  { name: '코드', group: 'G4', fw: '코드' },
  { name: '여부', group: 'G4', fw: '여부' },
  { name: '구분', group: 'G4', fw: '구분' },
  { name: '금액', group: 'G5', fw: '금액' },
  { name: '수량', group: 'G6', fw: '수량' },
];
/** 문맥의 그룹 · 분류(사용 중만) — 없으면 기본 목록 */
export function groupsOf(ctx: { groups?: ReadonlyArray<{ id: string; name: string; active: boolean }>; classes?: ReadonlyArray<{ name: string; group: string; fw: string; active: boolean }> } | null): {
  groups: readonly DomainGroupOpt[];
  classes: readonly DomainClassOpt[];
} {
  if (ctx?.groups?.length) return { groups: ctx.groups.filter((g) => g.active), classes: (ctx.classes ?? []).filter((c) => c.active) };
  return { groups: DEFAULT_GROUPS, classes: DEFAULT_CLASSES };
}

/**
 * 새 도메인 바구니 줄의 물리 타입(목업 drawQueue — 도메인 줄 ‘· {물리 타입}’, domItem 797줄).
 * 사전 화면에는 ‘이 시스템’이 없어 PostgreSQL 기본 규칙으로 보인다(목업 dm-pg). 매핑이 없으면 ‘(매핑 없음)’
 */
export function domainPhys(vals: Readonly<Record<string, string>> | undefined): string {
  const ty = DOMAIN_TYPES.find((x) => x.ab === vals?.dataType);
  if (!ty) return '';
  return physType(ty, vals?.len ?? '', vals?.scale ?? '', 'PostgreSQL').type || '(매핑 없음)';
}

/** 도메인 이름 — 도메인분류 + 타입 축약 + 길이(,소수 — 기호는 검수 기준 pol의 소수점 기호)(목업 dm-name). 길이가 틀리면 ‘—’ */
export function domainName(f: { cls: string; type: string; len: string; scale: string }, pol?: Pick<CheckPolicy, 'naming'>, types: readonly LogicalType[] = DOMAIN_TYPES): string {
  const ty = types.find((x) => x.ab === f.type);
  if (!ty) return '—';
  const len = t(f.len);
  const sc = t(f.scale);
  if (ty.arg === '') return `${t(f.cls)}${ty.ab}`;
  if (ty.arg === 'f') return isInt(len, 0) ? `${t(f.cls)}${ty.ab}${len}` : '—';
  if (!isInt(len, 1)) return '—';
  if (ty.arg === 'p,s' && sc) return isInt(sc, 0) ? `${t(f.cls)}${ty.ab}${len}${scaleSepOf(pol)}${sc}` : '—';
  return `${t(f.cls)}${ty.ab}${len}`;
}

export interface DomainForm {
  group: string;
  /** 도메인 그룹 id(사전 문맥 그룹 — 신청 after.groupId, F-398). 모르면 비움 */
  gid?: string;
  cls: string;
  type: string;
  len: string;
  scale: string;
  allow: string;
  sec: string;
  /** 법정 근거 메모(T-P3-803) */
  basis?: string;
  desc: string;
}
/** 법정 근거가 너무 길다 — null = 괜찮음 */
export const basisError = (v: string): string | null => (privacyTextLen(v) > PRIVACY_LIMITS.basis ? `법정 근거는 ${PRIVACY_LIMITS.basis}자까지입니다` : null);
/** 담을 수 없는 타입 — 규격(길이)보다 먼저 본다. 사용 중지 글은 규칙(dict-check)의 글과 같다. fits = 지금 시스템에서 고를 수 있는 타입 */
function typeError(ab: string, types: readonly LogicalType[], fits: readonly LogicalType[]): string | null {
  const ty = types.find((x) => x.ab === ab);
  if (!ty) return '논리 타입을 고르세요';
  if (ty.status === '중지') return `축약명 ${ty.ab}(${ty.name})는 사용 중지된 타입입니다`;
  return fits.some((x) => x.ab === ab) ? null : `${ty.ab} ${ty.name}: 지금 시스템에서 쓸 수 없는 타입입니다 — 논리 타입을 다시 고르세요`;
}
/** types · sysName = 이름 · 규격을 풀 타입 목록 — 시스템 전용 타입이면 도메인도 그 시스템 전용이 된다(목업 799줄) */
export function domainRow(f: DomainForm, pol?: Pick<CheckPolicy, 'naming'>, types: readonly LogicalType[] = DOMAIN_TYPES, sysName: SysName = noName, fits: readonly LogicalType[] = types): FormResult {
  if (!t(f.group)) return { error: '도메인 그룹을 입력하세요', field: 'dm-grp' };
  if (!t(f.cls)) return { error: '도메인분류를 입력하세요', field: 'dm-fw' };
  const bad = typeError(f.type, types, fits);
  if (bad) return { error: bad, field: 'dm-type' };
  const name = domainName(f, pol, types);
  if (name === '—') return { error: '도메인 규격이 올바르지 않습니다 — 길이는 1 이상 정수', field: 'dm-len' };
  const basis = noPrivacy(f.sec) ? '' : t(f.basis);
  const long = basisError(basis);
  if (long) return { error: long, field: 'dm-basis' };
  const sys = onlySystem(types.find((x) => x.ab === f.type));
  return {
    row: {
      ...(sys ? { scope: { code: sys, name: sysName(sys) ?? sys } } : {}),
      key: newRowKey(),
      kind: 'domain',
      op: 'add',
      name,
      abbr: '',
      vals: valsOf({ group: t(f.group), gid: t(f.gid ?? ''), cls: t(f.cls), dataType: f.type, len: t(f.len), scale: t(f.scale), allow: t(f.allow), sec: f.sec === '없음' ? '' : f.sec, basis, desc: t(f.desc) }),
    },
  };
}

export interface TermForm {
  name: string;
  abbr: string;
  dom: string;
  desc: string;
  /** 분석 결과의 구성 단어(포트가 분해했을 때) */
  parts?: string[];
  from?: string;
}
export function termRow(f: TermForm): FormResult {
  if (!t(f.name)) return { error: '용어명을 입력하세요', field: 'tm-name' };
  if (!t(f.abbr)) return { error: '영문약어명을 입력하세요', field: 'tm-abbr' };
  if (!t(f.dom)) return { error: '도메인을 고르세요', field: 'tm-dom' };
  const row: BasketRow = { key: newRowKey(), kind: 'term', op: 'add', name: t(f.name), abbr: t(f.abbr), dom: t(f.dom), vals: valsOf({ desc: t(f.desc) }) };
  if (f.parts?.length) row.parts = f.parts;
  if (f.from) row.from = f.from;
  return { row };
}

export interface EntityForm {
  name: string;
  abbr: string;
  desc: string;
  parts?: string[];
}
export function entityRow(f: EntityForm): FormResult {
  if (!t(f.name)) return { error: '엔터티명을 입력하세요', field: 'en-name' };
  if (!t(f.abbr)) return { error: '영문약어명을 입력하세요', field: 'en-abbr' };
  const row: BasketRow = { key: newRowKey(), kind: 'entity-term', op: 'add', name: t(f.name), abbr: t(f.abbr), vals: valsOf({ desc: t(f.desc) }) };
  if (f.parts?.length) row.parts = f.parts;
  return { row };
}

/** 용어 폼 도메인 목록(목업 tm-dom 옵션) */
export const TERM_DOMAINS = ['연월일C8', '명V100', 'ID V10', '코드C2', '내용V1000', '금액N15', '일련번호N10', '여부C1'] as const;

/** 분류어 도메인 추천(ST-R05 · 목업 domGuess) — 용어명 끝의 분류어(마지막 형식단어)로 도메인을 먼저 고른다 */
export function domGuess(name: string): string {
  const n = name.trim();
  const M: ReadonlyArray<[string, string]> = [
    ['일자', '연월일C8'],
    ['명', '명V100'],
    ['ID', 'ID V10'],
    ['코드', '코드C2'],
    ['내용', '내용V1000'],
    ['금액', '금액N15'],
    ['순번', '일련번호N10'],
    ['여부', '여부C1'],
  ];
  return M.find(([s]) => n.endsWith(s))?.[1] ?? '명V100';
}
