/**
 * 엑셀 일괄 요청 해석(T-P3-103) — 계약 조각 dict-batch.openapi.json의 요청 모양 그대로. 본문 칸 오류는 operation x-errors 안의 코드로:
 * 고치기 · 매핑 · 신청 · 편집용 내려받기 = 400 VALIDATION_FORMAT / 필수 = VALIDATION_REQUIRED_INPUT, 그 밖(조회 질의 · 바구니 · 다시 검증) = VALIDATION_MALFORMED.
 */
import {
  DICT_BATCH_DESC_APPEND, DICT_BATCH_HEADER_SPECS, DICT_BATCH_KINDS, DICT_BATCH_ROWS_LIMIT, DICT_ROW_CHOICES, DICT_ROW_FIELDS, DICT_ROW_STATES, decodeRowsCursor,
  type DictBatchKind, type DictRowChoice, type DictRowState, type DictRowValues,
} from '@neodb/domain';
import { fail } from '../common/errors.js';

const LABEL: Record<string, string> = {
  edits: '고칠 행', source: '고친 방법', overrides: '열 매핑', token: '검증 토큰', why: '신청 사유', ackWarn: '경고 확인', cc: '참조', kind: '종류', scope: '범위', q: '검색어',
  unuseWhy: '사용 중지 사유', n: '건수', filters: '필터', mode: '방식', baselineId: '기준본 ID', file: '파일',
};
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
export const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: LABEL[field] ?? field }, { field });
export const badFormat = (field: string, reason?: string) => fail('VALIDATION_FORMAT', { label: LABEL[field] ?? field }, { field, ...(reason ? { detail: { reason } } : {}) });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (o: Obj, keys: readonly string[], bad: (f: string) => Error) => { for (const k of Object.keys(o)) if (!keys.includes(k)) throw bad(k); };

/* ---------- 고치기(POST …/fixes) ---------- */

export const FIX_SOURCES = ['cell', 'suggest', 'auto', 'replace', 'pick', 'choice', 'undo'] as const;
export type FixSource = (typeof FIX_SOURCES)[number];
/** itemId(T-P4-101 · F-1324): null = 항목 ID를 지우고 새 항목으로(BH-excel-import-087), 문자열 = 그 사전 항목 변경으로(088 — 행의 dupOf만), 없으면 그대로 */
export interface FixEdit { n: number; values?: DictRowValues; pick?: number | null; choice?: DictRowChoice | null; unuseWhy?: string; itemId?: string | null }
export interface FixesInput { source: FixSource; preview: boolean; edits: FixEdit[] }

export function parseFixes(raw: unknown): FixesInput {
  if (!isObj(raw)) throw badFormat('edits');
  only(raw, ['source', 'preview', 'edits'], (k) => badFormat(k));
  if (!FIX_SOURCES.includes(raw.source as FixSource)) throw badFormat('source');
  if (raw.preview !== undefined && typeof raw.preview !== 'boolean') throw badFormat('preview');
  if (!Array.isArray(raw.edits) || raw.edits.length < 1 || raw.edits.length > 1000) throw badFormat('edits');
  const seen = new Set<number>();
  const edits = raw.edits.map((e, i): FixEdit => {
    const f = `edits[${i}]`;
    if (!isObj(e)) throw badFormat(f);
    only(e, ['n', 'values', 'pick', 'choice', 'unuseWhy', 'itemId'], (k) => badFormat(`${f}.${k}`));
    if (!Number.isInteger(e.n) || (e.n as number) < 1) throw badFormat(`${f}.n`);
    if (seen.has(e.n as number)) throw badFormat(`${f}.n`, '같은 행을 두 번 고쳤습니다');
    seen.add(e.n as number);
    const out: FixEdit = { n: e.n as number };
    if (e.values !== undefined) {
      if (!isObj(e.values)) throw badFormat(`${f}.values`);
      const v: DictRowValues = {};
      for (const [k, x] of Object.entries(e.values)) {
        if (!(DICT_ROW_FIELDS as readonly string[]).includes(k) || typeof x !== 'string' || x.length > 1000) throw badFormat(`${f}.values.${k}`);
        v[k as keyof DictRowValues] = x;
      }
      out.values = v;
    }
    if (e.pick !== undefined) {
      if (e.pick !== null && (!Number.isInteger(e.pick) || (e.pick as number) < 0)) throw badFormat(`${f}.pick`);
      out.pick = e.pick as number | null;
    }
    if (e.choice !== undefined) {
      if (e.choice !== null && !DICT_ROW_CHOICES.includes(e.choice as DictRowChoice)) throw badFormat(`${f}.choice`);
      out.choice = e.choice as DictRowChoice | null;
    }
    if (e.unuseWhy !== undefined) {
      if (typeof e.unuseWhy !== 'string' || e.unuseWhy.length > 1000) throw badFormat(`${f}.unuseWhy`);
      out.unuseWhy = e.unuseWhy;
    }
    if (e.itemId !== undefined) {
      if (e.itemId !== null && (typeof e.itemId !== 'string' || e.itemId.length < 1 || e.itemId.length > 64)) throw badFormat('itemId');
      out.itemId = e.itemId as string | null;
    }
    return out;
  });
  return { source: raw.source as FixSource, preview: raw.preview === true, edits };
}

/* ---------- 열 매핑(PUT …/mapping) ---------- */

export function parseMapping(raw: unknown, kind: DictBatchKind): Record<string, string | null> {
  if (!isObj(raw)) throw badFormat('overrides');
  only(raw, ['overrides'], (k) => badFormat(k));
  if (!isObj(raw.overrides)) throw badFormat('overrides');
  const keys = DICT_BATCH_HEADER_SPECS[kind].keys as readonly string[];
  const out: Record<string, string | null> = {};
  for (const [col, key] of Object.entries(raw.overrides)) {
    if (!/^\d{1,4}$/.test(col)) throw badFormat('overrides', `열 번호가 아닙니다 — ${col}`);
    // 설명에 덧붙이기(@desc+ — F-1315 · BH-excel-import-033): 설명 칸이 있는 양식만(코드값은 400)
    if (key === DICT_BATCH_DESC_APPEND) {
      if (!keys.includes('desc')) throw badFormat('overrides', '설명 칸이 없는 양식에는 설명에 덧붙이기를 쓸 수 없습니다');
    } else if (key !== null && (typeof key !== 'string' || !keys.includes(key))) throw badFormat('overrides', `이 종류에 없는 칸입니다 — ${String(key)}`);
    out[String(Number(col))] = key as string | null;
  }
  return out;
}

/* ---------- 신청(POST …/submit) ---------- */

export interface SubmitInput { token: string; why: string; cc: string[]; ackWarn: boolean }
export function parseSubmit(raw: unknown): SubmitInput {
  if (!isObj(raw)) throw badFormat('token');
  only(raw, ['token', 'why', 'cc', 'ackWarn'], (k) => badFormat(k));
  if (raw.token === undefined) throw required('token');
  if (typeof raw.token !== 'string' || !/^[0-9a-f]{64}$/.test(raw.token)) throw badFormat('token');
  if (raw.why === undefined || (typeof raw.why === 'string' && !raw.why.trim())) throw required('why');
  if (typeof raw.why !== 'string' || raw.why.length > 1000) throw badFormat('why');
  if (raw.ackWarn === undefined) throw required('ackWarn');
  if (typeof raw.ackWarn !== 'boolean') throw badFormat('ackWarn');
  if (raw.cc !== undefined && (!Array.isArray(raw.cc) || !raw.cc.every((x) => typeof x === 'string' && x.length <= 128))) throw badFormat('cc');
  return { token: raw.token, why: raw.why.trim(), cc: [...new Set((raw.cc as string[] | undefined) ?? [])], ackWarn: raw.ackWarn };
}

/* ---------- 바구니 · 다시 검증 ---------- */

export function parseBasket(raw: unknown): number {
  if (!isObj(raw) || !Number.isInteger(raw.n) || (raw.n as number) < 0 || Object.keys(raw).some((k) => k !== 'n')) throw malformed('n');
  return raw.n as number;
}
export function parseRevalidate(raw: unknown): { holds: boolean } {
  if (raw === undefined || raw === null) return { holds: false };
  if (!isObj(raw) || Object.keys(raw).some((k) => k !== 'holds') || (raw.holds !== undefined && typeof raw.holds !== 'boolean')) throw malformed('holds');
  return { holds: raw.holds === true };
}

/* ---------- 조회 질의 ---------- */

const one = (v: unknown): string | undefined => (Array.isArray(v) ? (v.length ? String(v[v.length - 1]) : undefined) : v === undefined ? undefined : String(v));
const intIn = (v: unknown, lo: number, hi: number, def: number, field: string): number => {
  const s = one(v);
  if (s === undefined || s === '') return def;
  if (!/^\d+$/.test(s) || Number(s) < lo || Number(s) > hi) throw malformed(field);
  return Number(s);
};

export interface RowsQuery { st: DictRowState[]; q: string | null; after: number; limit: number }
export function parseRowsQuery(raw: Record<string, unknown>): RowsQuery {
  const stRaw = raw.st === undefined ? [] : (Array.isArray(raw.st) ? raw.st : String(raw.st).split(',')).map(String).filter(Boolean);
  if (stRaw.some((s) => !(DICT_ROW_STATES as readonly string[]).includes(s))) throw malformed('st');
  const q = one(raw.q)?.trim() ?? '';
  if (q.length > 100) throw malformed('q');
  const c = one(raw.cursor);
  const after = c === undefined || c === '' ? 0 : decodeRowsCursor(c);
  if (after === null) throw malformed('cursor');
  return { st: [...new Set(stRaw)] as DictRowState[], q: q || null, after, limit: intIn(raw.limit, 1, DICT_BATCH_ROWS_LIMIT.max, DICT_BATCH_ROWS_LIMIT.default, 'limit') };
}

export interface ListQuery { who: 'me' | 'all'; kind: DictBatchKind | null; cursor: { at: string; id: string } | null; limit: number }
export function parseListQuery(raw: Record<string, unknown>): ListQuery {
  const who = one(raw.who) ?? 'me';
  if (who !== 'me' && who !== 'all') throw malformed('who');
  const kind = one(raw.kind);
  if (kind !== undefined && !(DICT_BATCH_KINDS as readonly string[]).includes(kind)) throw malformed('kind');
  const c = one(raw.cursor);
  let cursor: ListQuery['cursor'] = null;
  if (c) {
    const s = Buffer.from(c, 'base64url').toString('utf8');
    const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([0-9a-f-]{36})$/.exec(s);
    if (!m) throw malformed('cursor');
    cursor = { at: m[1]!, id: m[2]! };
  }
  return { who, kind: (kind as DictBatchKind | undefined) ?? null, cursor, limit: intIn(raw.limit, 1, 200, 50, 'limit') };
}
export const encodeListCursor = (at: string, id: string): string => Buffer.from(`${at}|${id}`, 'utf8').toString('base64url');

/* ---------- 편집용 내려받기(POST /dict-exports) ---------- */

export interface ExportInput { kind: DictBatchKind; scope: 'filter' | 'org' | 'blank'; q: string | null; filters: Record<string, unknown> }
export function parseExport(raw: unknown): ExportInput {
  if (!isObj(raw)) throw badFormat('kind');
  only(raw, ['kind', 'scope', 'q', 'filters'], (k) => badFormat(k));
  if (!(DICT_BATCH_KINDS as readonly string[]).includes(raw.kind as string)) throw badFormat('kind');
  if (!['filter', 'org', 'blank'].includes(raw.scope as string)) throw badFormat('scope');
  if (raw.q !== undefined && (typeof raw.q !== 'string' || raw.q.length > 100)) throw badFormat('q');
  if (raw.filters !== undefined && !isObj(raw.filters)) throw badFormat('filters');
  return { kind: raw.kind as DictBatchKind, scope: raw.scope as ExportInput['scope'], q: typeof raw.q === 'string' && raw.q.trim() ? raw.q.trim() : null, filters: (raw.filters as Obj | undefined) ?? {} };
}

export const DOWNLOAD_VARIANTS = ['original', 'fixed', 'guide', 'applied'] as const;
export type DownloadVariant = (typeof DOWNLOAD_VARIANTS)[number];
