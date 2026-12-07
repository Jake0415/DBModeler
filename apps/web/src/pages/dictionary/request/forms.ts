/**
 * 신청 폼 입력 형식(PN-12 — 목업 dictionary.html add 581줄의 필수 · 길이 부분만) — 단어 · 도메인 · 용어 · 엔터티 용어.
 * 같은 이름 · 금칙어 · 약어 겹침 · 분해 미등록 단어 같은 규칙 검사는 rules checkItem(T-P2-201b) 몫 — 포트 check.ts(D-036)로 받는다.
 */
import { DEFAULT_LOGICAL_TYPES } from '@neodb/domain';
import { newRowKey, type BasketRow } from './basket';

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

/** 도메인 논리 타입(문자 · 숫자 · 날짜 …) — domain DEFAULT_LOGICAL_TYPES의 표준 타입 */
export const DOMAIN_TYPES = DEFAULT_LOGICAL_TYPES.filter((x) => x.kind === 'std' && x.status === '사용');

/** 도메인 이름 — 도메인분류 + 타입 축약 + 길이(,소수)(목업 dm-name). 길이가 틀리면 ‘—’ */
export function domainName(f: { cls: string; type: string; len: string; scale: string }): string {
  const ty = DOMAIN_TYPES.find((x) => x.ab === f.type);
  if (!ty) return '—';
  const len = t(f.len);
  const sc = t(f.scale);
  if (ty.arg === '') return `${t(f.cls)}${ty.ab}`;
  if (ty.arg === 'f') return isInt(len, 0) ? `${t(f.cls)}${ty.ab}${len}` : '—';
  if (!isInt(len, 1)) return '—';
  if (ty.arg === 'p,s' && sc) return isInt(sc, 0) ? `${t(f.cls)}${ty.ab}${len},${sc}` : '—';
  return `${t(f.cls)}${ty.ab}${len}`;
}

export interface DomainForm {
  group: string;
  cls: string;
  type: string;
  len: string;
  scale: string;
  allow: string;
  sec: string;
  desc: string;
}
export function domainRow(f: DomainForm): FormResult {
  if (!t(f.group)) return { error: '도메인 그룹을 입력하세요', field: 'dm-grp' };
  if (!t(f.cls)) return { error: '도메인분류를 입력하세요', field: 'dm-fw' };
  const name = domainName(f);
  if (name === '—') return { error: '도메인 규격이 올바르지 않습니다 — 길이는 1 이상 정수', field: 'dm-len' };
  return {
    row: {
      key: newRowKey(),
      kind: 'domain',
      op: 'add',
      name,
      abbr: '',
      vals: valsOf({ group: t(f.group), cls: t(f.cls), dataType: f.type, len: t(f.len), scale: t(f.scale), allow: t(f.allow), sec: f.sec === '없음' ? '' : f.sec, desc: t(f.desc) }),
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
