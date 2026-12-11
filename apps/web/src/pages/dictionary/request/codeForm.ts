/**
 * 코드 · 코드값 신청 폼(T-P3-903 · MD-30 ~ 33 — 목업 dictionary.html 120 ~ 135 · 628 ~ 636) 순수 함수.
 * 판정은 rules dict-code 한 곳(codeValueProblems · parseCodeLines · codeValuesDiff) — 화면은 폼 값 ↔ 바구니 행만 바꾼다.
 * 규격은 도메인 또는 자체 규격(타입 · 길이). 둘 다 없으면 담지도 신청하지도 못한다(F-1184).
 */
import type { DictItemDetail } from '@neodb/api-client';
import { CODE_LIMITS, isCodeOwnType, type CheckDictEntry, type CodeOwnType, type DictCodeValueIn } from '@neodb/domain';
import { codeSpecOf, codeValueProblems, codeValuesDiff, codeValueText, formatCodeLines, parseCodeLines, type CodeSpec } from '@neodb/rules';
import { newRowKey, type BasketRow } from './basket';
import type { FormResult } from './forms';

/** 도메인 고르기의 ‘도메인 없이 자체 규격’ 값 */
export const OWN_SPEC = '@own';
/** 바구니 · 변경 폼 칸 이름 */
export const VALS_LABEL = '코드값';
export const DOM_LABEL = '도메인';
export const SPEC_WHY = '도메인을 고르거나 자체 규격(타입 · 길이)을 정하세요';

export interface CodeForm {
  name: string;
  abbr: string;
  /** 도메인 이름 · OWN_SPEC · ''(안 고름) */
  dom: string;
  ownType: string;
  ownLen: string;
  scope: 'common' | 'system';
  sys: string;
  ctype: string;
  vals: string;
}
export const C0: CodeForm = { name: '', abbr: '', dom: '', ownType: 'CHAR', ownLen: '', scope: 'system', sys: '', ctype: '자체', vals: '' };

type DomEntry = Pick<CheckDictEntry, 'kind' | 'name' | 'status' | 'ver'> & Partial<Pick<CheckDictEntry, 'dataType' | 'length' | 'allowed'>>;
type CodeVal = NonNullable<BasketRow['codeVals']>[number];
const t = (s: string | undefined) => (s ?? '').trim();
/** 코드값 한 줄의 빈 칸을 채운다(엑셀 일괄은 값 · 이름 · 순서만 싣는다) */
const full = (v: CodeVal): DictCodeValueIn => ({ parentValue: null, status: 'active', ...v });

/* ---------- 규격 ---------- */

export const specText = (type: string, len: number | string) => `자체 규격 ${type}(${len})`;
export function specOf(s: string): { ownType: CodeOwnType; ownLength: number } | null {
  const m = /^자체 규격 ([A-Z]+)\((\d+)\)$/.exec(s.trim());
  return m && isCodeOwnType(m[1]) ? { ownType: m[1], ownLength: Number(m[2]) } : null;
}
export const lenOk = (s: string) => /^[1-9]\d*$/.test(s.trim()) && Number(s) <= CODE_LIMITS.ownLength;
/** 규격이 없거나 모자란 이유 — 다 있으면 null */
export function codeSpecWhy(f: Pick<CodeForm, 'dom' | 'ownType' | 'ownLen'>): string | null {
  if (f.dom !== OWN_SPEC) return t(f.dom) ? null : SPEC_WHY;
  if (!isCodeOwnType(f.ownType)) return SPEC_WHY;
  return lenOk(f.ownLen) ? null : `자체 규격의 길이를 1 ~ ${CODE_LIMITS.ownLength.toLocaleString('en-US')} 정수로 쓰세요`;
}
const CLASSES = ['코드', '여부', '구분'];
const rank = (n: string) => CLASSES.findIndex((c) => n.startsWith(c));
/** 코드에 고를 수 있는 도메인 — 코드 · 여부 · 구분(목업), 사전의 사용 중 + 바구니의 새 도메인 */
export function codeDomains(dict: readonly DomEntry[], basket: readonly BasketRow[]): string[] {
  const names = [...dict.filter((x) => x.kind === 'domain' && x.status === 'active' && x.ver > 0), ...basket.filter((x) => x.kind === 'domain' && x.op === 'add')].map((x) => x.name);
  return [...new Set(names)].filter((n) => rank(n) >= 0).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ko', { numeric: true }));
}
/** 도메인 칸 글(이름 또는 ‘자체 규격 …’) → 코드값이 지킬 규격 */
function specBy(dom: string, dict: readonly DomEntry[]): CodeSpec | null {
  const own = specOf(dom);
  if (own) return codeSpecOf(own);
  const d = dict.find((x) => x.kind === 'domain' && x.name === dom && x.status === 'active');
  return codeSpecOf({ dom, domain: d ?? null });
}
const domText = (f: Pick<CodeForm, 'dom' | 'ownType' | 'ownLen'>) => (f.dom === OWN_SPEC ? specText(f.ownType, t(f.ownLen)) : t(f.dom));

/* ---------- 새 코드 ---------- */

const problemsOf = (vals: readonly DictCodeValueIn[], spec: CodeSpec | null) => codeValueProblems(vals.map((x) => ({ v: x.value, nm: x.meaning, parent: x.parentValue })), spec);

/** 코드값 칸 아래 도움말(목업 chkCode) */
export function codeHelp(f: CodeForm, dict: readonly DomEntry[] = []): { tone: '' | 'ok' | 'bad'; text: string } {
  if (!t(f.vals)) return { tone: '', text: '값을 입력하면 길이 · 중복을 바로 확인합니다 · 앞자리 0은 그대로 보존' };
  const vals = parseCodeLines(f.vals).values;
  const p = problemsOf(vals, specBy(domText(f), dict));
  return p.length ? { tone: 'bad', text: p.join(' · ') } : { tone: 'ok', text: `코드값 ${vals.length}개 · 길이 · 중복 정상` };
}

export function codeRow(f: CodeForm, systems: ReadonlyArray<{ code: string; name: string }>, dict: readonly DomEntry[] = []): FormResult {
  if (!t(f.name)) return { error: '코드명을 입력하세요', field: 'cd-name' };
  if (!t(f.abbr)) return { error: '영문 코드명을 입력하세요', field: 'cd-abbr' };
  const why = codeSpecWhy(f);
  if (why) return { error: why, field: f.dom === OWN_SPEC ? 'cd-len' : 'cd-dom' };
  if (f.scope === 'system' && !t(f.sys)) return { error: '대상 시스템을 고르세요', field: 'cd-sys' };
  const codeVals = parseCodeLines(f.vals).values;
  if (!codeVals.length) return { error: '코드값을 한 줄에 하나씩 입력하세요', field: 'cd-vals' };
  const bad = problemsOf(codeVals, specBy(domText(f), dict))[0];
  if (bad) return { error: bad, field: 'cd-vals' };
  const own = f.dom === OWN_SPEC;
  return {
    row: {
      key: newRowKey(),
      kind: 'code',
      op: 'add',
      name: t(f.name),
      abbr: t(f.abbr).toUpperCase(),
      ...(own ? {} : { dom: t(f.dom) }),
      vals: { ctype: f.ctype, ...(own ? { ownType: f.ownType, ownLen: t(f.ownLen) } : {}) },
      codeVals,
      ...(f.scope === 'system' ? { scope: { code: f.sys, name: systems.find((s) => s.code === f.sys)?.name ?? f.sys } } : {}),
    },
  };
}

/** 바구니 행의 코드값을 줄 글로 */
export const codeValueLines = (r: Pick<BasketRow, 'codeVals'>): string => formatCodeLines((r.codeVals ?? []).map(full));

/** 바구니 행 → 폼(목업 677) */
export function codeFormOf(r: BasketRow): CodeForm {
  const v = r.vals ?? {};
  return {
    ...C0,
    name: r.name,
    abbr: r.abbr ?? '',
    dom: v.ownType ? OWN_SPEC : (r.dom ?? ''),
    ...(v.ownType ? { ownType: v.ownType, ownLen: v.ownLen ?? '' } : {}),
    scope: r.scope ? 'system' : 'common',
    sys: r.scope?.code ?? '',
    ctype: v.ctype ?? C0.ctype,
    vals: codeValueLines(r),
  };
}

/** 상세의 자체 규격 — 계약(T-P3-901) 칸이 아직 생성 타입에 없어 있을 때만 읽는다 */
const ownOf = (d: DictItemDetail) => {
  const c = d.code as { ownType?: string | null; ownLength?: number | null } | null | undefined;
  return c?.ownType && c.ownLength ? { type: c.ownType, len: c.ownLength } : null;
};
/** 상세의 도메인 칸 글 — 도메인 이름 또는 ‘자체 규격 …’ */
export function domTextOfItem(d: DictItemDetail): string {
  const own = ownOf(d);
  return d.relations.domain?.name ?? (own ? specText(own.type, own.len) : '');
}
export const valueLinesOfItem = (d: DictItemDetail): string => formatCodeLines(d.code?.values ?? []);

/** 복사해서 신규(목업 copyNew) */
export function codeFormOfItem(d: DictItemDetail): CodeForm {
  const own = ownOf(d);
  const sys = d.scope === 'system' ? (d.targetSystem ?? '') : '';
  const useOwn = !d.relations.domain && own;
  return {
    ...C0,
    name: d.name,
    abbr: d.abbr,
    dom: useOwn ? OWN_SPEC : (d.relations.domain?.name ?? ''),
    ...(useOwn ? { ownType: own.type, ownLen: String(own.len) } : {}),
    scope: sys ? 'system' : 'common',
    sys,
    ctype: d.code?.codeType || C0.ctype,
    vals: valueLinesOfItem(d),
  };
}

/* ---------- 코드 변경 ---------- */

/**
 * 바꾼 칸(칸 이름 → 새 값)의 코드값 검사 — 고치기 전 목록을 넘겨 줄에 없는 상위 값 · 유효기간을 지킨다.
 * rowVals = 이미 바구니에 담긴 그 행의 코드값(사전에 아직 없는 값의 칸). 코드값 · 도메인을 바꾸지 않았으면 보지 않는다
 */
export function codeChange(d: DictItemDetail, chg: Readonly<Record<string, string>>, dict: readonly DomEntry[] = [], rowVals: readonly CodeVal[] = []): { problems: string[]; codeVals?: DictCodeValueIn[] } {
  const dom = chg[DOM_LABEL] ?? domTextOfItem(d);
  if (chg[DOM_LABEL] !== undefined && !dom.trim()) return { problems: [SPEC_WHY] };
  const lines = chg[VALS_LABEL];
  if (lines === undefined && chg[DOM_LABEL] === undefined) return { problems: [] };
  const old = d.code?.values ?? [];
  const codeVals = lines === undefined ? undefined : parseCodeLines(lines, ' ', [...rowVals.map(full), ...old]).values;
  const problems = problemsOf(codeVals ?? old.filter((x) => x.status === 'active'), specBy(dom, dict));
  return codeVals ? { problems, codeVals } : { problems };
}

/** 코드값 전후(줄 글 둘) → 바뀐 줄 — 더함 · 고침 · 사용 중지. 순서만 바뀌면 ‘순서 변경’ 하나 */
export function codeDiffLines(before: string, after: string): Array<{ kind: 'add' | 'edit' | 'stop'; text: string }> {
  const a = parseCodeLines(before).values, b = parseCodeLines(after).values;
  const out = codeValuesDiff(a, b).flatMap((x): Array<{ kind: 'add' | 'edit' | 'stop'; text: string }> => {
    if (x.kind === 'add') return [{ kind: 'add', text: codeValueText(x.after!) }];
    if (x.kind === 'stop') return [{ kind: 'stop', text: codeValueText(x.before!) }];
    if (x.kind === 'same' || codeValueText(x.before!) === codeValueText(x.after!)) return [];
    return [{ kind: 'edit', text: `${codeValueText(x.before!)} → ${codeValueText(x.after!)}` }];
  });
  const common = (L: readonly DictCodeValueIn[], M: readonly DictCodeValueIn[]) => L.map((x) => x.value).filter((v) => M.some((y) => y.value === v)).join('\n');
  return common(a, b) === common(b, a) ? out : [...out, { kind: 'edit', text: '순서 변경' }];
}
