import { INT4_MAX } from './idempotency.js';
import type { NotifyText } from './notify.js';

/**
 * 후보 큐 계약(T-P3-201 · MD-42 · 43 · SC-14) — 형 · 파서 · 문구. 순수. 기준: 목업 candidates.html · app.js 1650 ~ 1682줄(candState · addCandidate).
 * 조각 = contract/fragments/candidates.openapi.json, 상태 · 전이 판정 = @neodb/rules candidates, 표 = @neodb/db dict.candidates · candidate_places(0029).
 *
 * 후보는 (종류, 정규화한 이름)마다 하나다 — 같은 이름을 다시 등록하면 발생 위치만 더한다. 상태는 저장하지 않고 ‘DA가 닫음(closed)’과 연결된 결재 문서에서 계산한다.
 */
export const CAND_KINDS = ['word', 'term'] as const;
export type CandKind = (typeof CAND_KINDS)[number];
export const CAND_KIND_NAME: Readonly<Record<CandKind, string>> = { word: '단어', term: '용어' };

/** DA가 후보 자체를 닫은 처리 */
export const CAND_CLOSED = ['rejected', 'guided'] as const;
export type CandClosed = (typeof CAND_CLOSED)[number];

/** 계산한 상태 — 목업 칩 순서 */
export const CAND_STATES = ['open', 'converting', 'done', ...CAND_CLOSED] as const;
export type CandState = (typeof CAND_STATES)[number];
export const CAND_STATE_NAME: Readonly<Record<CandState, string>> = { open: '대기', converting: '신청 전환', done: '등록 완료', rejected: '반려', guided: '기존 표준어 안내' };

/** items = 한 번에 등록할 후보 수, places = 후보 하나의 발생 위치 수(한 요청), name · abbr · why · label(엔터티 · 속성 이름) = 글자 수 */
export const CAND_LIMITS = Object.freeze({ items: 100, places: 200, name: 200, abbr: 200, why: 1000, id: 100, label: 200, limit: 50, limitMax: 200, cursor: 500 });

/** 발생 위치 하나 — 이름은 등록할 때의 글자를 그대로 보관한다(저장 전 편집이라 서버가 아직 모를 수 있다). 속성 없이 엔터티만이면 attrId · attrName 둘 다 null */
export interface CandPlaceInput { areaId: string; ver: number; entId: string; entName: string; attrId: string | null; attrName: string | null }
export interface CandRegisterItem { kind: CandKind; name: string; abbr: string; why: string; places: CandPlaceInput[] }
export interface CandRegisterBody { items: CandRegisterItem[] }

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
const bad = (field: string): { ok: false; field: string } => ({ ok: false, field });
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const extra = (o: Record<string, unknown>, keys: readonly string[]): string | undefined => Object.keys(o).find((k) => !keys.includes(k));
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function checkPlace(v: unknown): Check<CandPlaceInput> {
  const o = obj(v);
  if (!o) return bad('places');
  const x = extra(o, ['areaId', 'ver', 'entId', 'entName', 'attrId', 'attrName']);
  if (x) return bad(x);
  if (typeof o.areaId !== 'string' || !UUID.test(o.areaId)) return bad('areaId');
  if (!Number.isInteger(o.ver) || (o.ver as number) < 1 || (o.ver as number) > INT4_MAX) return bad('ver');
  if (!text(o.entId, CAND_LIMITS.id)) return bad('entId');
  if (!text(o.entName, CAND_LIMITS.label)) return bad('entName');
  const none = (o.attrId ?? null) === null && (o.attrName ?? null) === null;
  if (!none && !(text(o.attrId, CAND_LIMITS.id) && text(o.attrName, CAND_LIMITS.label))) return bad('attrId');
  return { ok: true, value: { areaId: o.areaId, ver: o.ver as number, entId: o.entId, entName: o.entName, attrId: none ? null : (o.attrId as string), attrName: none ? null : (o.attrName as string) } };
}

/** POST /candidates 본문 — 이름 · 약어 · 사유는 앞뒤 공백을 뺀다 */
export function checkCandRegisterBody(v: unknown): Check<CandRegisterBody> {
  const o = obj(v);
  if (!o) return bad('items');
  const x = extra(o, ['items']);
  if (x) return bad(x);
  if (!Array.isArray(o.items) || o.items.length < 1 || o.items.length > CAND_LIMITS.items) return bad('items');
  const items: CandRegisterItem[] = [];
  for (const raw of o.items) {
    const i = obj(raw);
    if (!i) return bad('items');
    const ix = extra(i, ['kind', 'name', 'abbr', 'why', 'places']);
    if (ix) return bad(ix);
    const kind = CAND_KINDS.find((k) => k === i.kind);
    if (!kind) return bad('kind');
    if (!text(i.name, CAND_LIMITS.name)) return bad('name');
    const abbr = i.abbr ?? '', why = i.why ?? '', places = i.places ?? [];
    if (typeof abbr !== 'string' || abbr.length > CAND_LIMITS.abbr) return bad('abbr');
    if (typeof why !== 'string' || why.length > CAND_LIMITS.why) return bad('why');
    if (!Array.isArray(places) || places.length > CAND_LIMITS.places) return bad('places');
    const ps: CandPlaceInput[] = [];
    for (const p of places) {
      const c = checkPlace(p);
      if (!c.ok) return c;
      ps.push(c.value);
    }
    items.push({ kind, name: i.name.trim(), abbr: abbr.trim(), why: why.trim(), places: ps });
  }
  return { ok: true, value: { items } };
}

const checkTexts = <K extends string>(v: unknown, limits: Readonly<Record<K, number>>): Check<Record<K, string>> => {
  const keys = Object.keys(limits) as K[];
  const o = obj(v);
  if (!o) return bad(keys[0]!);
  const x = extra(o, keys);
  if (x) return bad(x);
  for (const k of keys) if (!text(o[k], limits[k])) return bad(k);
  return { ok: true, value: Object.fromEntries(keys.map((k) => [k, (o[k] as string).trim()])) as Record<K, string> };
};
/** POST /candidates/{id}/reject 본문 — 사유(‘사유를 입력해야 합니다’ BH-candidates-029) */
export const checkCandWhyBody = (v: unknown) => checkTexts(v, { why: CAND_LIMITS.why });
/** POST /candidates/{id}/guide 본문 — 안내 문구 · 안내할 표준 항목 */
export const checkCandGuideBody = (v: unknown) => checkTexts(v, { why: CAND_LIMITS.why, itemId: CAND_LIMITS.id });
/** POST /candidates/{id}/link 본문 — 신청번호 · 문서 안 항목 키 */
export const checkCandLinkBody = (v: unknown) => checkTexts(v, { docId: 64, itemKey: 64 });

export interface CandListQuery { state: CandState | 'all'; area: string | null; limit: number; cursor: string | null }
/** GET /candidates 쿼리 — 기본은 대기 */
export function parseCandListQuery(p: Readonly<Record<string, unknown>>): Check<CandListQuery> {
  const state = (['all', ...CAND_STATES] as const).find((s) => s === (p.state ?? 'open'));
  if (!state) return bad('state');
  if (p.area !== undefined && (typeof p.area !== 'string' || !UUID.test(p.area))) return bad('area');
  let limit: number = CAND_LIMITS.limit;
  if (p.limit !== undefined) {
    limit = typeof p.limit === 'string' && /^\d{1,3}$/.test(p.limit) ? Number(p.limit) : 0;
    if (limit < 1 || limit > CAND_LIMITS.limitMax) return bad('limit');
  }
  if (p.cursor !== undefined && (typeof p.cursor !== 'string' || !p.cursor || p.cursor.length > CAND_LIMITS.cursor)) return bad('cursor');
  return { ok: true, value: { state, area: (p.area as string | undefined) ?? null, limit, cursor: (p.cursor as string | undefined) ?? null } };
}

/** 409 CONFLICT_STATE detail.reason — state 그사이 처리됨 · doc 연결할 수 없는 신청 · standard 안내할 표준이 사용 중이 아님 */
export const CAND_CONFLICTS = ['state', 'doc', 'standard'] as const;

/** 감사 act(목업 candidates.html 113줄 `후보 ${label}`) — 대상 = 후보 이름, 사유 = 입력한 글 */
export const CAND_AUDIT_ACTS = { register: '후보 등록', link: '후보 신청 연결', rejected: '후보 반려', guided: '후보 기존 표준어 안내', reopen: '후보 다시 열기' } as const;

/* ---------- 알림 문구 ---------- */

type CandRef = { id: string; kind: CandKind; name: string };
const candHref = (id: string) => `/candidates?c=${encodeURIComponent(id)}`;

/** 등록 → DA — 목업 app.js 1679줄 */
export const candRegisteredText = (c: CandRef, o: { places: number; byName: string; place: { entName: string; attrName: string | null } | null }): NotifyText => ({
  title: `후보 '${c.name}' 등록 — 발생 위치 ${o.places}곳`,
  body: [o.byName, o.place && [o.place.entName, o.place.attrName].filter(Boolean).join('.')].filter(Boolean).join(' · '),
  href: candHref(c.id),
});
/** 처리 → 요청자 — 목업 candidates.html 112줄 */
export const candDecidedText = (c: CandRef, what: CandClosed | { linkedTo: string }, byName: string): NotifyText => ({
  title: `후보 ‘${c.name}’ — ${typeof what === 'string' ? CAND_STATE_NAME[what] : `${what.linkedTo}에 연결`}`,
  body: `${byName} 처리`,
  href: candHref(c.id),
});
/** 신청으로 전환됨 → 요청자 — 목업 app.js 2599줄(n3) */
export const candConvertedText = (c: CandRef, docId: string, mine: number): NotifyText => ({
  title: `후보 '${c.name}'가 ${CAND_KIND_NAME[c.kind]} 신청으로 전환됐습니다`,
  body: `${docId} · 내가 등록한 후보 ${mine}건`,
  href: `/approvals?doc=${encodeURIComponent(docId)}`,
});
