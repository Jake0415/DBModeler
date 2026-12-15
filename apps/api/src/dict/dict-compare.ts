import {
  DICT_COMPARE_CSV_HEADERS, DICT_COMPARE_POINT_RE, DICT_COMPARE_RESULT_NAME, ERRORS, dictCompareCsvTitle,
  type ApprItemKind, type DictCompareChange, type DictComparePoint, type DictCompareRow,
} from '@neodb/domain';
import { dictChangeFields, dictComparePoints, dictPointAt } from '@neodb/rules';
import { AppError } from '../common/errors.js';
import { APPR_ITEM_KIND_NAME } from '../approvals/class-items.js';
import { csvCell } from './dict-history.service.js';

/*
 * 사전 시점 비교(T-P5-301 · SC-16 W2) — 앱이 붙이는 순수 부분. 비교 계산은 @neodb/rules dictCompare · 시점 목록 dictComparePoints · 풀기 dictPointAt(계약 T-P5-402).
 */

export type CompareVerb = '비교' | '내려받기';
/** UTF-8 BOM(엑셀이 한글을 바로 읽게) */
const BOM = String.fromCharCode(0xfeff);
const VERB_DONE: Record<CompareVerb, string> = { 비교: '비교하지', 내려받기: '내려받지' };

/** 한국 시각 ‘2026-12-11 09:30’ */
export const kstMinute = (iso: string): string => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

/** 400 VALIDATION_FORMAT — 시점 값(조각 예시 문구) */
export const badPoint = (field: 'a' | 'b', verb: CompareVerb) =>
  new AppError(ERRORS.VALIDATION_FORMAT.status, 'VALIDATION_FORMAT', `${VERB_DONE[verb]} 않았습니다. 시점 값이 올바르지 않습니다 — 목록에서 고르세요`, field);

/**
 * 시점 값 → 시점(v · at · label). 목록 값(start · now · pub<n> · d7 · d30)은 목록의 것, ISO 날짜-시각은 UTC 시각과 한국 시각 이름.
 * 문자열이 아님(여러 번 온 쿼리 포함) · 꼴이 틀림 · 없는 차수 · 없는 날짜는 400 VALIDATION_FORMAT(field a | b).
 */
export function resolvePoint(raw: unknown, field: 'a' | 'b', points: readonly DictComparePoint[], verb: CompareVerb): DictComparePoint {
  if (typeof raw !== 'string' || !DICT_COMPARE_POINT_RE.test(raw)) throw badPoint(field, verb);
  const hit = points.find((p) => p.v === raw);
  if (hit) return hit;
  // 2026-13-40 같은 없는 날짜 — Date가 넘겨 계산하지 않도록 날짜 부분을 다시 맞춰 본다(시각대 보정 전 글자 기준)
  if (!dictPointAt(raw, points) || !validCalendar(raw)) throw badPoint(field, verb);
  // 시각은 마이크로초까지 그대로(계약은 소수 6자리 허용 — dictPointAt의 Date는 밀리초 아래를 버린다, TP5301-05)
  const at = microIso(isoMicros(raw));
  return { v: raw, at, label: kstMinute(at) };
}

/*
 * 마이크로초 시각(TP5301-05) — 비교 시점 · 반영 시각(PostgreSQL timestamptz = 마이크로초)을 Date(밀리초)로 바꾸지 않고 견준다.
 * isoMicros: ISO 날짜-시각(소수 0 ~ 6자리 · Z 또는 ±hh:mm) → UTC 1970년부터의 마이크로초. microIso: 그 반대 — 밀리초 아래가 0이면 3자리, 아니면 6자리.
 */
const ISO_PARTS = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;
export function isoMicros(iso: string): bigint {
  const m = ISO_PARTS.exec(iso);
  const sec = m ? Date.parse(`${m[1]}${m[3]}`) : Number.NaN;
  if (!m || Number.isNaN(sec)) throw new Error(`시각 형식이 아닙니다: ${iso}`);
  return BigInt(sec) * 1000n + BigInt((m[2] ?? '').padEnd(6, '0'));
}
export function microIso(us: bigint): string {
  // 1970 이전(음수)도 밀리초 아래를 0 ~ 999로 — bigint 나눗셈은 0 쪽으로 잘리므로 나머지를 양수로 맞추고 밀리초는 내림(TP5301-05)
  const r = us % 1000n, rest = r < 0n ? r + 1000n : r, ms = (us - rest) / 1000n;
  const base = new Date(Number(ms)).toISOString().slice(0, -1);
  return rest === 0n ? `${base}Z` : `${base}${rest.toString().padStart(3, '0')}Z`;
}
/**
 * 시점 목록(rules dictComparePoints) — ‘지금’은 요청마다 한 번 구한 nowUs(마이크로초) 그대로 싣고(응답 값 · a ≥ b 판정 · SQL 상한이 같은 값),
 * 정렬은 마이크로초 순(rules는 밀리초 · 이름순). 같은 마이크로초는 rules 순서를 지킨다(안정 정렬). TP5301-05
 */
export function comparePoints(pubs: ReadonlyArray<{ round: number; at: string }>, nowUs: bigint): DictComparePoint[] {
  const nowAt = microIso(nowUs);
  const msFloor = (nowUs - (((nowUs % 1000n) + 1000n) % 1000n)) / 1000n;
  return dictComparePoints(pubs, new Date(Number(msFloor)))
    .map((p) => (p.v === 'now' ? { ...p, at: nowAt } : p))
    .map((p) => ({ p, us: isoMicros(p.at) }))
    .sort((x, y) => (x.us < y.us ? -1 : x.us > y.us ? 1 : 0))
    .map((x) => x.p);
}
function validCalendar(v: string): boolean {
  const [y, m, d] = v.slice(0, 10).split('-').map(Number) as [number, number, number];
  const [hh, mm] = v.slice(11, 16).split(':').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && hh < 24 && mm < 60;
}

/** 기본 A — 현재(가장 큰) 제정 차수의 공표 시점, 없으면 start */
export function defaultPointA(points: readonly DictComparePoint[]): string {
  const pubs = points.filter((p) => /^pub\d+$/.test(p.v)).sort((x, y) => Number(x.v.slice(3)) - Number(y.v.slice(3)));
  return pubs.length ? pubs[pubs.length - 1]!.v : 'start';
}

/** 비교에 쓰는 DB 행(반영 한 줄 — 공표 행 제외) */
export interface CompareRowDb {
  at: string; item: string; itemId: string | null; kind: ApprItemKind; act: DictCompareChange['act'];
  before: Record<string, unknown> | null; after: Record<string, unknown> | null; docId: string; seq: number;
}

/** DB 행 → 비교 입력 — 칸별 전후는 변경 내역 목록 · CSV와 같은 이름표(rules dictChangeFields, 분류의 fw는 ‘연결 형식단어’) */
export function toCompareChange(x: CompareRowDb): DictCompareChange {
  const fields = dictChangeFields(x.before, x.after).map((f) => [f.field === 'fw' ? '연결 형식단어' : f.label, f.before, f.after] as const);
  return { at: x.at, seq: x.seq, itemId: x.itemId, item: x.item, kind: x.kind, act: x.act, fields, docId: x.docId };
}

/** CSV(BH-dict-history-027) — UTF-8 BOM, 첫 줄 ‘시점 비교: <A> → <B>’, 머리, 행(결과 · 종류 이름 · 마지막 반영은 한국 시각 · 신청은 ‘ · ’로) */
export function compareCsv(a: DictComparePoint, b: DictComparePoint, rows: readonly DictCompareRow[]): string {
  const lines = [
    [dictCompareCsvTitle(a.label, b.label)],
    [...DICT_COMPARE_CSV_HEADERS],
    ...rows.map((r) => [r.item, r.itemId ?? '', APPR_ITEM_KIND_NAME[r.kind as ApprItemKind] ?? r.kind, DICT_COMPARE_RESULT_NAME[r.res], r.det, r.n, kstMinute(r.last), r.docs.join(' · ')]),
  ];
  return `${BOM}${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
