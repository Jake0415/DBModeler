import { CC_MAX, SNAP_HASH_LABEL_RE, snapHashHex, type ModelSubmitRequest } from '@neodb/domain';
import { fail } from '../common/errors.js';

/** model-versions 입력 검사(T-P2-602 — 계약 ModelSubmitRequest · 매개변수). 문구 = 디자인 가이드 §11.2(domain 메시지 키) */
const LABEL: Record<string, string> = {
  ver: '버전', expectedRev: '버전 rev', expectedSeq: '저장 순번', title: '제목', why: '사유', cc: '참조자', snapshotId: '사본 id', hash: '사본 해시',
  q: '찾기', changed: '변경분만', cursor: '쪽 커서', limit: '쪽 크기', docId: '신청번호',
};
const label = (f: string) => LABEL[f] ?? f;
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
export const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: label(field) }, { field });
export const badFormat = (field: string, reason?: string) => fail('VALIDATION_FORMAT', { label: label(field) }, { field, ...(reason ? { detail: { reason } } : {}) });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT4_MAX = 2_147_483_647;
type O = Record<string, unknown>;
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);

/** 경로 ver — 1 이상 정수(int4) */
export function parseVer(raw: string): number {
  if (!/^\d{1,10}$/.test(raw)) throw badFormat('ver');
  const n = Number(raw);
  if (n < 1 || n > INT4_MAX) throw badFormat('ver');
  return n;
}

export const isUuid = (s: string) => UUID_RE.test(s);

function intField(o: O, k: string, min: number): number {
  const v = o[k];
  if (v === undefined || v === null) throw required(k);
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min) throw badFormat(k);
  return v;
}
function textField(o: O, k: string, max: number): string {
  const v = o[k];
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) throw required(k);
  if (typeof v !== 'string') throw badFormat(k);
  const t = v.trim();
  if (t.length > max) throw badFormat(k, `${max}자 이하로 입력하세요`);
  return t;
}

/** 신청 본문 — 모르는 칸은 400 VALIDATION_MALFORMED(field = 그 칸), 빠진 칸 VALIDATION_REQUIRED_INPUT, 꼴 틀림 VALIDATION_FORMAT */
export function parseSubmit(v: unknown): Required<ModelSubmitRequest> {
  if (!isObj(v)) throw malformed();
  for (const k of Object.keys(v)) if (!['expectedRev', 'expectedSeq', 'title', 'why', 'cc'].includes(k)) throw malformed(k);
  const expectedRev = intField(v, 'expectedRev', 1);
  const expectedSeq = intField(v, 'expectedSeq', 0);
  const title = textField(v, 'title', 200);
  const why = textField(v, 'why', 1000);
  let cc: string[] = [];
  if (v.cc !== undefined && v.cc !== null) {
    if (!Array.isArray(v.cc) || v.cc.length > CC_MAX || v.cc.some((x) => typeof x !== 'string' || x.length < 1 || x.length > 64)) throw badFormat('cc');
    cc = [...new Set(v.cc as string[])];
  }
  return { expectedRev, expectedSeq, title, why, cc };
}

export interface SnapshotQuery { snapshotId?: string; hash?: string }
/** 사본 고르기 쿼리 — snapshotId(uuid) · hash('sha256:' + 64자 → DB 꼴 64자) */
export function parseSnapshotQuery(q: O): SnapshotQuery {
  const out: SnapshotQuery = {};
  if (q.snapshotId !== undefined && q.snapshotId !== '') {
    if (typeof q.snapshotId !== 'string' || !isUuid(q.snapshotId)) throw badFormat('snapshotId');
    out.snapshotId = q.snapshotId.toLowerCase();
  }
  if (q.hash !== undefined && q.hash !== '') {
    if (typeof q.hash !== 'string' || !SNAP_HASH_LABEL_RE.test(q.hash)) throw badFormat('hash');
    out.hash = snapHashHex(q.hash);
  }
  return out;
}

export const ITEMS_LIMIT_DEFAULT = 200;
export const ITEMS_LIMIT_MAX = 500;
export interface ItemsQuery { q?: string; changed: boolean; offset: number; limit: number }
/** 제출 사본 항목 쿼리 — 커서 = 다음 줄 위치(base64url 'o:<n>') */
export function parseItemsQuery(q: O): ItemsQuery {
  const out: ItemsQuery = { changed: false, offset: 0, limit: ITEMS_LIMIT_DEFAULT };
  if (q.q !== undefined && q.q !== '') {
    if (typeof q.q !== 'string' || q.q.length > 100) throw badFormat('q');
    out.q = q.q;
  }
  if (q.changed !== undefined && q.changed !== '') {
    if (q.changed !== 'true' && q.changed !== 'false' && q.changed !== true && q.changed !== false) throw badFormat('changed');
    out.changed = q.changed === 'true' || q.changed === true;
  }
  if (q.limit !== undefined && q.limit !== '') {
    const n = Number(q.limit);
    if (!Number.isInteger(n) || n < 1 || n > ITEMS_LIMIT_MAX) throw badFormat('limit');
    out.limit = n;
  }
  if (q.cursor !== undefined && q.cursor !== '') {
    const m = typeof q.cursor === 'string' ? /^o:(\d{1,9})$/.exec(Buffer.from(q.cursor, 'base64url').toString('utf8')) : null;
    if (!m) throw badFormat('cursor');
    out.offset = Number(m[1]);
  }
  return out;
}
export const encodeItemsCursor = (offset: number) => Buffer.from(`o:${offset}`, 'utf8').toString('base64url');
