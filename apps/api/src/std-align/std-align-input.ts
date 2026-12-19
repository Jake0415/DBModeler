/**
 * std-align 요청 검사(T-P2-503b) — 계약 조각 std-align.openapi.json의 쿼리 · 본문 모양 그대로.
 * 빠진 값 400 VALIDATION_REQUIRED_INPUT · 틀린 값 400 VALIDATION_FORMAT(field = 경로). 적용 pick.was 키 누락은 domain alignWasMissing(TP2501-07).
 */
import {
  JUDGE_NAMES_MAX, STD_ALIGN_ACTIONS, STD_ALIGN_FIELDS, STD_JUDGE_STATES, alignWasMissing,
  type JudgeBasis, type StdAlignItemKind, type StdAlignValues, type StdAlignWizardAction, type StdAlignWizardPick, type StdJudgeState,
} from '@neodb/domain';
import { fail } from '../common/errors.js';

/** 미리보기 · 적용 한 번에 고를 수 있는 행 수(조각 picks maxItems) */
export const PICKS_MAX = 2000;
export const LIST_LIMIT_DEFAULT = 200;
export const LIST_LIMIT_MAX = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type O = Record<string, unknown>;
const obj = (v: unknown): O | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as O) : null);
const fmt = (field: string, label = field) => fail('VALIDATION_FORMAT', { label }, { field });
const need = (field: string, label = field) => fail('VALIDATION_REQUIRED_INPUT', { label }, { field });
const isInt = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

/** 경로 영역 id — UUID가 아니면 null(없는 대상과 같게 판정) */
export const areaIdOf = (raw: string): string | null => (UUID.test(raw) ? raw.toLowerCase() : null);

/** 경로 버전 — 1 이상 정수 */
export function parseVer(raw: string): number {
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) throw fmt('ver', '버전');
  return Number(raw);
}

export interface ListQuery { st: StdJudgeState | 'todo' | null; entityId: string | null; importId: string | null; q: string | null; offset: number; limit: number }

const one = (v: unknown): string | undefined => (Array.isArray(v) ? (v.length ? String(v[v.length - 1]) : undefined) : v === undefined || v === null ? undefined : String(v));

export const encodeCursor = (offset: number): string => Buffer.from(JSON.stringify({ o: offset })).toString('base64url');
function decodeCursor(raw: string): number {
  try {
    const o = obj(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
    if (o && isInt(o.o, 0)) return o.o;
  } catch { /* 아래에서 거부 */ }
  throw fmt('cursor', '커서');
}

export function parseListQuery(raw: Record<string, unknown>): ListQuery {
  const st = one(raw.st);
  if (st !== undefined && st !== 'todo' && !(STD_JUDGE_STATES as readonly string[]).includes(st)) throw fmt('st', '상태');
  const entityId = one(raw.entityId);
  if (entityId !== undefined && (entityId.length === 0 || entityId.length > 64)) throw fmt('entityId', '엔터티');
  const importId = one(raw.importId);
  if (importId !== undefined && !UUID.test(importId)) throw fmt('importId', '가져오기 묶음');
  const q = one(raw.q);
  if (q !== undefined && q.length > 100) throw fmt('q', '검색어');
  const cursor = one(raw.cursor);
  const lim = one(raw.limit);
  let limit = LIST_LIMIT_DEFAULT;
  if (lim !== undefined) {
    if (!/^[0-9]{1,4}$/.test(lim) || Number(lim) < 1 || Number(lim) > LIST_LIMIT_MAX) throw fmt('limit', '개수');
    limit = Number(lim);
  }
  return {
    st: (st as ListQuery['st']) ?? null, entityId: entityId ?? null, importId: importId ? importId.toLowerCase() : null,
    q: q && q.trim() ? q.trim() : null, offset: cursor ? decodeCursor(cursor) : 0, limit,
  };
}

const PICK_KEYS = new Set(['itemId', 'kind', 'entityId', 'action', 'termId', 'docId', 'proposal', 'why', 'was']);

function parseWas(v: unknown, at: string): StdAlignValues {
  const o = obj(v);
  if (!o) throw fmt(at, '미리보기 당시 값');
  for (const [k, x] of Object.entries(o)) {
    if (!(STD_ALIGN_FIELDS as readonly string[]).includes(k)) throw fmt(`${at}.${k}`, '미리보기 당시 값');
    if (!(x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)))) throw fmt(`${at}.${k}`, '미리보기 당시 값');
  }
  return o as StdAlignValues;
}

function optStr(o: O, k: string, max: number, at: string): string | undefined {
  const v = o[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || v.length > max) throw fmt(`${at}.${k}`);
  return v;
}

/** 요청이 온 화면 — wizard = 용어 자동분석 ⑤(T-P3-602b) */
export type AlignSource = 'align' | 'wizard';
/** 적용 요청 고른 행 — was 필수 */
export type ApplyPick = StdAlignWizardPick & { was: StdAlignValues };

function parsePick(v: unknown, i: number, source: AlignSource): StdAlignWizardPick {
  const at = `picks[${i}]`;
  const o = obj(v);
  if (!o) throw fmt(at, '고른 행');
  for (const k of Object.keys(o)) if (!PICK_KEYS.has(k)) throw fmt(`${at}.${k}`, '고른 행');
  if (o.itemId === undefined || o.itemId === '') throw need(`${at}.itemId`, '대상');
  if (typeof o.itemId !== 'string' || o.itemId.length > 64) throw fmt(`${at}.itemId`, '대상');
  if (o.kind === undefined) throw need(`${at}.kind`, '대상 종류');
  if (o.kind !== 'entity' && o.kind !== 'attr') throw fmt(`${at}.kind`, '대상 종류');
  if (o.action === undefined) throw need(`${at}.action`, '처리');
  // ‘이름만 맞춤’은 용어 자동분석에서만
  const known = (STD_ALIGN_ACTIONS as readonly unknown[]).includes(o.action) || (source === 'wizard' && o.action === 'name_only');
  if (!known) throw fmt(`${at}.action`, '처리');
  const pick: StdAlignWizardPick = { itemId: o.itemId, kind: o.kind as StdAlignItemKind, action: o.action as StdAlignWizardAction };
  // F-1212 — 대상 엔터티(있으면 그대로 · 없으면 칸도 두지 않는다 — 옛 요청 지문이 바뀌지 않게). 엔터티 행은 자기 id만
  if (o.entityId !== undefined) {
    if (typeof o.entityId !== 'string' || o.entityId.length === 0 || o.entityId.length > 64 || (o.kind === 'entity' && o.entityId !== o.itemId)) throw fmt(`${at}.entityId`, '대상 엔터티');
    pick.entityId = o.entityId;
  }
  const termId = optStr(o, 'termId', 64, at);
  const docId = optStr(o, 'docId', 64, at);
  const why = optStr(o, 'why', 1000, at);
  if (termId !== undefined) pick.termId = termId;
  if (docId !== undefined) pick.docId = docId;
  if (why !== undefined) pick.why = why;
  if (o.proposal !== undefined) {
    const p = obj(o.proposal);
    if (!p) throw fmt(`${at}.proposal`, '제안');
    for (const k of Object.keys(p)) if (!['name', 'phys', 'domainId'].includes(k)) throw fmt(`${at}.proposal.${k}`, '제안');
    if (p.name === undefined || p.name === '') throw need(`${at}.proposal.name`, '제안 이름');
    if (typeof p.name !== 'string' || p.name.length > 200) throw fmt(`${at}.proposal.name`, '제안 이름');
    const phys = optStr(p, 'phys', 128, `${at}.proposal`);
    const domainId = optStr(p, 'domainId', 64, `${at}.proposal`);
    // TP2505b-R1-01 — 받은 본문 그대로(명시한 phys "" 보존 — 멱등 지문 alignFingerprint가 생략과 구별). 빈 물리명 생략은 변경값 입력(alignInputPicks)에서만
    pick.proposal = { name: p.name, ...(phys !== undefined ? { phys } : {}), ...(domainId !== undefined ? { domainId } : {}) };
  }
  if (o.was !== undefined) pick.was = parseWas(o.was, `${at}.was`);
  return pick;
}

function parseSource(body: O): AlignSource {
  const v = body.source;
  if (v !== undefined && v !== 'align' && v !== 'wizard') throw fmt('source', '요청한 화면');
  return v ?? 'align';
}

function parsePicks(body: O, source: AlignSource): StdAlignWizardPick[] {
  const raw = body.picks;
  if (raw === undefined || (Array.isArray(raw) && raw.length === 0)) throw need('picks', '고른 행');
  if (!Array.isArray(raw)) throw fmt('picks', '고른 행');
  if (raw.length > PICKS_MAX) throw fmt('picks', '고른 행');
  return raw.map((v, i) => parsePick(v, i, source));
}

const bodyOf = (body: unknown): O => {
  const o = obj(body);
  if (!o) throw need('picks', '고른 행');
  return o;
};

export function parsePreview(body: unknown): { source: AlignSource; picks: StdAlignWizardPick[] } {
  const o = bodyOf(body);
  for (const k of Object.keys(o)) if (k !== 'picks' && k !== 'source') throw fmt(k);
  const source = parseSource(o);
  return { source, picks: parsePicks(o, source) };
}

export function parseBasis(v: unknown): JudgeBasis {
  const o = obj(v);
  if (v === undefined) throw need('basis', '판정 기준');
  if (!o) throw fmt('basis', '판정 기준');
  for (const k of Object.keys(o)) if (!['srcSeq', 'dictGen', 'typeGen', 'policyGen', 'rulesVer'].includes(k)) throw fmt(`basis.${k}`, '판정 기준');
  for (const k of ['srcSeq', 'dictGen', 'typeGen', 'policyGen', 'rulesVer'] as const) if (o[k] === undefined) throw need(`basis.${k}`, '판정 기준');
  if (!(o.srcSeq === null || isInt(o.srcSeq, 0))) throw fmt('basis.srcSeq', '판정 기준');
  for (const k of ['dictGen', 'typeGen', 'policyGen'] as const) if (!isInt(o[k], 0)) throw fmt(`basis.${k}`, '판정 기준');
  if (!isInt(o.rulesVer, 1)) throw fmt('basis.rulesVer', '판정 기준');
  return { srcSeq: o.srcSeq as number | null, dictGen: o.dictGen as number, typeGen: o.typeGen as number, policyGen: o.policyGen as number, rulesVer: o.rulesVer as number };
}

/**
 * 적용 본문. wasGap = 비교 필드(alignWatch)가 빠진 첫 pick의 400 오류 — 던지지 않고 돌려준다(F-750): 쓰기 칸이 늘기 전 판에서 끝난 요청을
 * 같은 Idempotency-Key로 재시도하면 서비스가 기존 결과(지문 대조)를 먼저 찾고, 끝난 키가 없을 때만 이 오류를 던진다.
 */
export function parseApply(body: unknown): { source: AlignSource; basis: JudgeBasis; picks: ApplyPick[]; wasGap: Error | null } {
  const o = bodyOf(body);
  for (const k of Object.keys(o)) if (k !== 'picks' && k !== 'basis' && k !== 'source') throw fmt(k);
  const source = parseSource(o);
  const basis = parseBasis(o.basis);
  const picks = parsePicks(o, source);
  // 비교 필드(alignWatch) 전체가 있어야 동료 편집을 견줄 수 있다(TP2501-07) — 빈 객체 · 일부 필드만이면 400
  const i = picks.findIndex((p) => alignWasMissing(p).length > 0);
  return { source, basis, picks: picks as ApplyPick[], wasGap: i < 0 ? null : need(`picks[${i}].was`, '미리보기 당시 값') };
}

export interface JudgeNameInput { entityId?: string; name: string; phys?: string }

export function parseJudgeNames(body: unknown): JudgeNameInput[] {
  const o = obj(body);
  if (!o || o.items === undefined || (Array.isArray(o.items) && o.items.length === 0)) throw need('items', '이름');
  for (const k of Object.keys(o)) if (k !== 'items') throw fmt(k);
  if (!Array.isArray(o.items) || o.items.length > JUDGE_NAMES_MAX) throw fmt('items', '이름');
  return o.items.map((v, i) => {
    const at = `items[${i}]`;
    const x = obj(v);
    if (!x) throw fmt(at, '이름');
    for (const k of Object.keys(x)) if (!['entityId', 'name', 'phys'].includes(k)) throw fmt(`${at}.${k}`, '이름');
    if (x.name === undefined || x.name === '') throw need(`${at}.name`, '이름');
    if (typeof x.name !== 'string' || x.name.length > 200) throw fmt(`${at}.name`, '이름');
    const entityId = optStr(x, 'entityId', 64, at);
    const phys = optStr(x, 'phys', 128, at);
    return { name: x.name, ...(entityId !== undefined ? { entityId } : {}), ...(phys !== undefined ? { phys } : {}) };
  });
}

export interface RebuildInput { areaId: string | null; ver: number | null }

export function parseRebuild(body: unknown): RebuildInput {
  const o = body === undefined || body === null ? {} : obj(body);
  if (!o) throw fmt('body', '본문');
  for (const k of Object.keys(o)) if (k !== 'areaId' && k !== 'ver') throw fmt(k);
  if (o.areaId !== undefined && (typeof o.areaId !== 'string' || !UUID.test(o.areaId))) throw fmt('areaId', '업무 영역');
  if (o.ver !== undefined && !isInt(o.ver, 1)) throw fmt('ver', '버전');
  // 버전만 주면 어느 영역인지 알 수 없다 — 영역을 함께
  if (o.ver !== undefined && o.areaId === undefined) throw need('areaId', '업무 영역');
  return { areaId: o.areaId !== undefined ? (o.areaId as string).toLowerCase() : null, ver: (o.ver as number | undefined) ?? null };
}
