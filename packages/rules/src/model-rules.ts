import type { CheckPolicy, CheckProblem, Dbms } from '@neodb/domain';
import { entitySuffixes, entitySuffixRe, josa, modelRuleProblems } from './dict-check.js';

/**
 * 모델 이름 규칙 · 설명 판정 · 문구 도우미(T-P2-602a) — modelCheck · stdJudge가 같이 쓴다. 목업 app.js entRuleProblems 1604 · attrRuleProblems 1602 ·
 * descJudge 1905 · typeParts · typeStr 532 · josaAlt 117줄과 같은 판정.
 */

/** 값 없음(빈칸 · '—') */
export const noPhys = (p: string | null | undefined): boolean => !p || p.trim() === '' || p === '—';

type Dbmsish = Dbms | CheckPolicy['dbms'];

/** 엔터티 이름 규칙(엔터티명 · 테이블명(물리) · 분류어 끝맺음) — 목업 entRuleProblems */
export function entityRuleProblems(e: { name: string; phys: string }, pol: CheckPolicy, dbms: Dbmsish = pol.dbms): CheckProblem[] {
  const m = pol.model;
  const out = [...modelRuleProblems('entity', 'name', m.entity?.name, e.name, pol.ver, dbms), ...modelRuleProblems('entity', 'phys', m.entity?.phys, e.phys, pol.ver, dbms)];
  const lvl = m.entitySuffixLvl;
  if (lvl !== 'off' && e.name && !entitySuffixRe(pol).test(e.name)) {
    out.push({ f: 'n', rule: 'naming.entitySuffix', k: 'entity', field: 'name', lvl, msg: `엔터티 분류어(${entitySuffixes(pol).map((x) => x.w).join(' · ')})로 끝나지 않음(검수 기준 v${pol.ver})`, ver: pol.ver });
  }
  return out;
}

/** 속성 이름 규칙(속성명 · 컬럼명(물리)) — 목업 attrRuleProblems(비대상 · 편집 중 행은 호출 쪽이 거른다) */
export function attrRuleProblems(a: { name: string; phys: string }, pol: CheckPolicy, dbms: Dbmsish = pol.dbms): CheckProblem[] {
  const m = pol.model;
  return [...modelRuleProblems('attr', 'name', m.attr?.name, a.name, pol.ver, dbms), ...modelRuleProblems('attr', 'phys', m.attr?.phys, a.phys, pol.ver, dbms)];
}

/** 첫 막음(block) 문제 */
export const firstBlock = (ps: readonly CheckProblem[]): CheckProblem | undefined => ps.find((p) => p.lvl === 'block');

/**
 * 정의 · 설명 판정(목업 descJudge — 모델 검증 · 정책 미리보기 · 신청 · 승인이 같이 쓴다):
 * 'empty' 빈칸 · 공백뿐, 'same' 이름과 같음(공백 · 대소문자 무시), 'short' minLen자 미만(앞뒤 공백 빼고 글자 수), 'ok'.
 */
export function descJudge(name: string, desc: string | null | undefined, minLen: number): 'empty' | 'same' | 'short' | 'ok' {
  const d = String(desc ?? '').trim();
  const sq = (s: string) => s.replace(/\s/g, '').toLowerCase();
  if (!d) return 'empty';
  if (sq(d) === sq(String(name ?? ''))) return 'same';
  return Array.from(d).length < minLen ? 'short' : 'ok';
}

/** 타입 세 칸(목업 typeParts — 축약 · 길이 · 소수점, 축약에 괄호가 들어 있으면 풀어 읽는다) */
export function typeParts(a: { type: string | null; len: number | null; scale: number | null }): { t: string; len: string; scale: string } {
  const s0 = String(a.type ?? '').trim();
  const m = /^([^()]+?)\s*\(\s*([^,()]*?)\s*(?:,\s*([^()]*?)\s*)?\)\s*(.*)$/.exec(s0);
  if (m) return { t: (m[1]! + (m[4] ? ` ${m[4]}` : '')).trim(), len: m[2]!, scale: m[3] ?? '' };
  return { t: s0, len: a.len == null ? '' : String(a.len), scale: a.scale == null ? '' : String(a.scale) };
}

/** 타입 글자(목업 typeStr — 예 V(20) · N(10,2) · TIMESTAMP(6) WITH TIME ZONE) */
export function typeStr(a: { type: string | null; len: number | null; scale: number | null }): string {
  const p = typeParts(a);
  if (!p.t || p.t === '—' || p.len === '') return p.t;
  const arg = `(${p.len}${p.scale !== '' ? `,${p.scale}` : ''})`;
  const m = /^(\S+)(\s+(?:WITH|WITHOUT)\b.*)$/i.exec(p.t);
  return m ? m[1]! + arg + m[2]! : p.t + arg;
}

/** 조사 — 한글로 끝나면 받침에 맞춰, 아니면 ‘은(는)’ 꼴(목업 josaAlt) */
export function josaAlt(w: string, pair: string): string {
  const s = String(w ?? '');
  const [a, b] = pair.split('/');
  return /[가-힣]$/u.test(s) ? josa(s, pair) : `${s}${a}(${b})`;
}
