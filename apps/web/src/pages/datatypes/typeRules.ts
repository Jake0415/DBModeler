/**
 * 데이터 타입 화면(SC-19)의 순수 함수 — 찾기 · 매핑 초안 · 실패 글. 검사 글과 권한 판정은 @neodb/rules(datatype · type-map)가 정하고 여기서 다시 만들지 않는다.
 */
import { TYPE_CONFLICT_MSG, type Actor, type ApiError, type Dbms, type LogicalType, type TypeConflict, type TypeMap, type TypeRule } from '@neodb/domain';
import { changeSearchNorm, typeRulesText, typeDenyCode, type RulesCtx, type TypeSystem } from '@neodb/rules';
import type { DataType } from './port';

export const PARTIAL = '열람 범위 밖은 세지 않았습니다';
/** 축약명 칸 정리(목업) — 대문자 · 영문 대문자와 숫자만 */
export const cleanAb = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const choOf = (s: string): string => s.replace(/[가-힣]/g, (c) => CHO[Math.floor((c.charCodeAt(0) - 0xac00) / 588)]!);
/** 찾기(목업 listMatch — ‘name’ 꼴): 낱말마다 어느 칸에든 포함, 1 ~ 2자는 앞 두 칸(축약명 · 이름)의 앞머리, 초성 */
export function typeMatch(q: string, t: Pick<DataType, 'ab' | 'name' | 'description' | 'phys'>): boolean {
  const words = changeSearchNorm(q).split(' ').filter(Boolean);
  if (!words.length) return true;
  const fs = [t.ab, t.name, t.description, ...Object.values(t.phys)].map((f) => changeSearchNorm(f ?? ''));
  const hit = (w: string): boolean => {
    if (/^[ㄱ-ㅎ]+$/.test(w)) return fs.some((f) => choOf(f).includes(w));
    if (words.length === 1 && w.length <= 2) return fs.slice(0, 2).some((f) => f.startsWith(w));
    return fs.some((f) => f.includes(w) || f.replace(/ /g, '').includes(w));
  };
  return (words.length > 1 && hit(words.join(''))) || words.every(hit);
}

/** 이 사람이 이 종류로 등록할 수 있는 적용 범위 — 공통 + 맡은 시스템(R-27). 표준은 공통만 */
export const scopesFor = <S extends { code: string }>(ctx: RulesCtx, u: Actor, kind: LogicalType['kind'], systems: readonly S[]): S[] =>
  kind === 'std' ? [] : systems.filter((s) => typeDenyCode(ctx, u, { kind, scope: s.code }) === null);

export const typeSystemsOf = (xs: ReadonlyArray<{ code: string; name: string; dbms: string }>): TypeSystem[] => xs.map((s) => ({ code: s.code, name: s.name, dbms: s.dbms as Dbms }));
/** ‘Oracle 19c’ — 판 칸에 DBMS 이름이 이미 있으면 그대로 */
export const dbmsText = (s: { dbms: string; dbmsVersion: string }): string => (s.dbmsVersion.startsWith(s.dbms) ? s.dbmsVersion : `${s.dbms} ${s.dbmsVersion}`.trim());

/* ---------- 시스템별 매핑 초안 ---------- */

/** saved = 서버 값 · work = 고치는 값. rev = saved를 읽은 때의 rev(저장의 If-Match) */
export interface MapDraft {
  code: string;
  rev: number;
  saved: TypeMap;
  work: TypeMap;
  /** 나와 다른 사람이 서로 다르게 바꾼 칸(축약명) — 값을 고를 때까지 저장하지 않는다 */
  both: string[];
}
const same = (a: TypeRule[] = [], b: TypeRule[] = []): boolean =>
  a.length === b.length && a.every((r, i) => r.lo === b[i]!.lo && r.hi === b[i]!.hi && r.t === b[i]!.t);
const copy = (m: TypeMap): TypeMap => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.map((r) => ({ ...r }))]));
export const newDraft = (m: { code: string; rev: number; rules: TypeMap }): MapDraft => ({ code: m.code, rev: m.rev, saved: copy(m.rules), work: copy(m.rules), both: [] });
/** 결과를 모르는 채 고정한 매핑 본문(rules = 바꾼 칸만)으로 다시 세운 초안 — 화면을 떠났다 와도 같은 본문으로 다시 보낸다(TP6403-02) */
export const sentDraft = (m: { code: string; rev: number; rules: TypeMap }, rules: TypeMap): MapDraft => {
  const d = newDraft(m);
  for (const [ab, rs] of Object.entries(rules)) d.work[ab] = rs.map((r) => ({ ...r }));
  return d;
};
/** 보낸 본문(rules = 바꾼 칸만)이 서버 값에 그대로 들어 있나 — 결과를 모르는 저장의 반영 확인(TP6403-RR1-02) */
export const mapApplied = (server: TypeMap, rules: TypeMap): boolean => Object.entries(rules).every(([ab, rs]) => same(server[ab], rs));
export const changedAbs = (d: MapDraft): string[] => [...new Set([...Object.keys(d.saved), ...Object.keys(d.work)])].filter((ab) => !same(d.saved[ab], d.work[ab]));
/** 서버 값이 바뀌었을 때 — 내가 고친 칸만 남기고 나머지는 새 값으로(안 고친 칸까지 옛 값으로 덮어쓰지 않게) */
export function rebase(d: MapDraft, m: { code: string; rev: number; rules: TypeMap }): MapDraft {
  const next = newDraft(m);
  for (const ab of changedAbs(d)) {
    next.work[ab] = (d.work[ab] ?? []).map((r) => ({ ...r }));
    if (!same(next.work[ab], next.saved[ab]) && (d.both.includes(ab) || !same(d.saved[ab], next.saved[ab]))) next.both.push(ab);
  }
  return next;
}
/** 양쪽이 바꾼 칸 — 저장된 값(mine = false) 또는 내 값을 쓴다 */
export const choose = (d: MapDraft, ab: string, mine: boolean): MapDraft => ({ ...d, work: mine ? d.work : { ...d.work, [ab]: d.saved[ab] ?? [] }, both: d.both.filter((x) => x !== ab) });
export const setRules = (d: MapDraft, ab: string, rules: TypeRule[]): MapDraft => ({ ...d, work: { ...d.work, [ab]: rules } });
/** 칸 하나 — 물리 타입 글 · 시작(비우면 NaN — 검사에 걸린다) · 끝(비우면 끝없음) */
export function editRule(rules: readonly TypeRule[], i: number, k: keyof TypeRule, v: string): TypeRule[] {
  const s = v.trim();
  return rules.map((r, j) => (j !== i ? { ...r } : k === 't' ? { ...r, t: v } : { ...r, [k]: s === '' ? (k === 'hi' ? null : NaN) : Number(s) }));
}
/** [범위 추가] · [물리 타입 넣기](목업) — 앞 범위 다음 구간부터 */
export function addRule(rules: readonly TypeRule[], arg: LogicalType['arg']): TypeRule[] {
  const out = rules.map((r) => ({ ...r }));
  if (arg === '') return [...out, { lo: null, hi: null, t: '' }];
  const last = out[out.length - 1];
  if (last && last.hi == null) last.hi = (last.lo ?? 0) + 1;
  return [...out, { lo: last ? (last.hi ?? 0) + 1 : arg === 'f' ? 0 : 1, hi: null, t: '' }];
}
/** 저장 본문 — 바뀐 칸만. 사유 = 감사에 남길 ‘전 → 후’(목업 audit 글, 500자까지) */
export function mapBody(d: MapDraft, types: readonly LogicalType[]): { rules: TypeMap; reason: string } {
  const abs = changedAbs(d).filter((ab) => types.some((t) => t.ab === ab));
  const why = abs.map((ab) => {
    const t = types.find((x) => x.ab === ab)!;
    return `${ab} ${typeRulesText(t, d.saved[ab] ?? [])} → ${typeRulesText(t, (d.work[ab] ?? []).map((r) => ({ ...r, t: r.t.trim() })))}`;
  });
  return { rules: Object.fromEntries(abs.map((ab) => [ab, (d.work[ab] ?? []).map((r) => ({ ...r, t: r.t.trim() }))])), reason: why.join(' · ').slice(0, 500) };
}

/* ---------- 실패 글 ---------- */

export const reasonOf = (e: ApiError): string | null => {
  const r = (e.detail as { reason?: unknown } | null | undefined)?.reason;
  return typeof r === 'string' ? r : null;
};
/** 409 상태 충돌 글 — 규칙의 글, 모르는 이유면 서버 글 */
export const conflictText = (e: ApiError): string => {
  const r = reasonOf(e);
  return r && Object.hasOwn(TYPE_CONFLICT_MSG, r) ? TYPE_CONFLICT_MSG[r as TypeConflict] : e.message;
};
