/** 공통표준 새 판 요청 해석(T-P3-602a) — 칸 오류는 operation x-errors 안의 코드로(조회 질의 · 취소의 If-Match = VALIDATION_FORMAT, 본문 모양 = VALIDATION_MALFORMED) */
import { COMMON_CHANGES, COMMON_KINDS, COMMON_LIMITS, COMMON_VER_RE, decodeRowsCursor, type CommonChange, type CommonKind, type DictCodeValueIn, type ErrorCode } from '@neodb/domain';
import { codeValuesFrom } from '@neodb/rules';
import { fail } from '../common/errors.js';

type Obj = Record<string, unknown>;
const LABEL: Record<string, string> = { ver: '판', file: '파일', round: '제정 차수', why: '신청 사유', values: '코드값', keys: '고른 행', limit: '건수', cursor: '쪽 위치', q: '검색어', kind: '종류', change: '구분', level: '충돌', from: '앞 판', to: '뒤 판' };
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
export const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: LABEL[field] ?? field }, { field });
export const badFormat = (field: string, detail?: object) => fail('VALIDATION_FORMAT', { label: LABEL[field] ?? field }, { field, ...(detail ? { detail } : {}) });

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
function body(raw: unknown, keys: readonly string[]): Obj {
  if (!isObj(raw)) throw malformed();
  for (const k of Object.keys(raw)) if (!keys.includes(k)) throw malformed(k);
  return raw;
}
function one<T extends string>(v: unknown, list: readonly T[], field: string): T | undefined {
  if (v === undefined || v === '') return undefined;
  if (!list.includes(v as T)) throw badFormat(field);
  return v as T;
}
const bool = (v: unknown, field: string): boolean | undefined => {
  const x = one(v, ['true', 'false'] as const, field);
  return x === undefined ? undefined : x === 'true';
};
function limitOf(v: unknown, dflt: number, max: number): number {
  if (v === undefined || v === '') return dflt;
  const n = Number(v);
  if (typeof v !== 'string' || !Number.isInteger(n) || n < 1 || n > max) throw badFormat('limit');
  return n;
}
function textOf(v: unknown): string {
  if (v === undefined) return '';
  if (typeof v !== 'string' || v.length > 100) throw badFormat('q');
  return v.trim();
}

/** 쪽 위치 — 글자 배열을 base64url JSON으로 */
export const encodeCursor = (xs: readonly string[]): string => Buffer.from(JSON.stringify(xs), 'utf8').toString('base64url');
export function decodeCursor(v: unknown, n: number): string[] | null {
  if (v === undefined || v === '') return null;
  try {
    const xs: unknown = JSON.parse(Buffer.from(String(v), 'base64url').toString('utf8'));
    if (Array.isArray(xs) && xs.length === n && xs.every((x) => typeof x === 'string' && !x.includes(String.fromCharCode(0)))) return xs as string[];
  } catch { /* 아래에서 400 */ }
  throw badFormat('cursor');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string): boolean => UUID_RE.test(s);

export function parseList(q: Obj) {
  const c = decodeCursor(q.cursor, 2);
  if (c && (Number.isNaN(Date.parse(c[0]!)) || !isUuid(c[1]!))) throw badFormat('cursor');
  return { cursor: c ? { at: c[0]!, id: c[1]! } : null, limit: limitOf(q.limit, 50, 200) };
}
export interface RowsQuery { change?: CommonChange; kind?: CommonKind; level?: 'block' | 'warn'; picked?: boolean; q: string; after: number; limit: number }
export function parseRows(q: Obj): RowsQuery {
  const after = q.cursor === undefined || q.cursor === '' ? 0 : decodeRowsCursor(String(q.cursor));
  if (after === null) throw badFormat('cursor');
  return {
    change: one(q.change, COMMON_CHANGES, 'change'), kind: one(q.kind, COMMON_KINDS, 'kind'), level: one(q.level, ['block', 'warn'] as const, 'level'), picked: bool(q.picked, 'picked'),
    q: textOf(q.q), after, limit: limitOf(q.limit, COMMON_LIMITS.rowsPage.default, COMMON_LIMITS.rowsPage.max),
  };
}
const verOf = (v: unknown, field: string): string => {
  if (typeof v !== 'string' || !COMMON_VER_RE.test(v)) throw badFormat(field);
  return v;
};
export function parseEditionItems(ver: string, q: Obj) {
  const kind = one(q.kind, COMMON_KINDS, 'kind');
  if (!kind) throw badFormat('kind');
  return { ver: verOf(ver, 'ver'), kind, q: textOf(q.q), enacted: bool(q.enacted, 'enacted') ?? false, retired: bool(q.retired, 'retired') ?? false, cursor: decodeCursor(q.cursor, 2), limit: limitOf(q.limit, 50, 200) };
}
export function parseCompare(q: Obj) {
  const c = decodeCursor(q.cursor, 1);
  if (c && !/^\d{1,9}$/.test(c[0]!)) throw badFormat('cursor');
  return { from: verOf(q.from, 'from'), to: verOf(q.to, 'to'), kind: one(q.kind, COMMON_KINDS, 'kind'), change: one(q.change, COMMON_CHANGES, 'change'), at: c ? Number(c[0]) : 0, limit: limitOf(q.limit, 50, 200) };
}

export type PickInput = { picked: boolean; keys: string[] } | { picked: boolean; all: { change?: CommonChange; kind?: CommonKind } };
export function parsePick(raw: unknown): PickInput {
  const b = body(raw, ['picked', 'keys', 'all']);
  if (typeof b.picked !== 'boolean') throw badFormat('picked');
  if ((b.keys === undefined) === (b.all === undefined)) throw malformed('keys');
  if (b.keys !== undefined) {
    if (!Array.isArray(b.keys) || !b.keys.length || b.keys.length > COMMON_LIMITS.pickKeys || !b.keys.every((k) => typeof k === 'string' && k.length <= 500)) throw badFormat('keys');
    return { picked: b.picked, keys: b.keys as string[] };
  }
  const a = body(b.all, ['change', 'kind']);
  return { picked: b.picked, all: { change: one(a.change, COMMON_CHANGES, 'change'), kind: one(a.kind, COMMON_KINDS, 'kind') } };
}

const VALUE_KEYS = ['value', 'meaning', 'sort', 'parentValue', 'status'];
export function parseSupplement(raw: unknown): DictCodeValueIn[] {
  const { values } = body(raw, ['values']);
  if (!Array.isArray(values) || values.length > COMMON_LIMITS.supplementValues) throw badFormat('values');
  for (const [i, v] of values.entries()) {
    const o = body(v, VALUE_KEYS);
    const size = (x: unknown, max: number) => typeof x === 'string' && x.trim().length >= 1 && x.length <= max;
    if (!size(o.value, 100) || !size(o.meaning, 1000) || (typeof o.parentValue === 'string' && o.parentValue.length > 100) || (typeof o.sort === 'number' && o.sort < 0)) throw badFormat('values', { index: i });
  }
  const r = codeValuesFrom(values);
  if (!r.ok) throw badFormat('values', { index: r.index });
  return r.values;
}

export function parseSubmit(raw: unknown): { round: number; why: string } {
  const b = body(raw, ['round', 'why']);
  if (b.round === undefined || b.round === null) throw required('round');
  if (!Number.isInteger(b.round) || (b.round as number) < 1 || (b.round as number) > 9999) throw badFormat('round');
  if (typeof b.why !== 'string' || !b.why.trim()) throw required('why');
  if (b.why.trim().length > COMMON_LIMITS.why) throw badFormat('why');
  return { round: b.round as number, why: b.why.trim() };
}

/** If-Match = 묶음 rev(따옴표 허용) */
export function ifMatchRev(v: string | undefined, code: ErrorCode): number {
  const s = (v ?? '').trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  if (!/^\d+$/.test(s)) throw fail(code, code === 'VALIDATION_FORMAT' ? { label: 'If-Match' } : undefined, { field: 'If-Match' });
  return Number(s);
}
