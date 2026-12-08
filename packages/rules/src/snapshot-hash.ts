/**
 * 정규화 제출본 · 스냅샷 해시(T-P2-601 — 설계 §13.1 확정 신청 = 고정 → 검증 → 커밋, 304 지운 항목 제외 · §13.5 · §13.7 · 02-flows 368 snapHash · D-040 ④).
 *
 * 입력은 model-doc `Snapshot`(toSnapshot 결과)의 **구조적 모양** — @neodb/rules는 @neodb/domain만 의존하므로 model-doc을 import하지 않는다(ddl.ts와 같은 처리).
 * 해시 = sha256(canonicalJson(submissionOf(snapshot))) 소문자 16진수 64자. DB(model.snapshots.hash · appr.documents.snapshot_hash · outputs.exports.snapshot_hash)는
 * 이 64자를, 화면 · API는 목업처럼 `sha256:` 접두를 붙인 꼴(@neodb/domain snapHashLabel)을 쓴다.
 *
 * 정규화 규칙(같은 내용 = 같은 해시):
 *  - 메타(시스템 · 영역 · 버전 번호 · schemaVer)는 넣지 않는다 — 같은 내용이면 v5 · v6이 같은 해시.
 *  - 지운 항목(`del` 표시가 있는 엔터티 · 속성 · 관계 · 보기 · 메모)은 뺀다. 지운(또는 없는) 엔터티를 끝으로 가리키는 관계 · 보기 위치도 뺀다.
 *  - 참조 사본(`ref`가 있는 엔터티)은 `{ id, ref }` 표시만 남긴다(ref = area · id, 원본 확정본 판 ver는 값이 있을 때만 — T-P2-602m) — 원본 영역의 내용이 바뀌어도 이 영역 해시는 그대로, 참조를 잇거나 끊으면 바뀐다.
 *  - 가져오기 묶음 표시 `imp` · 목업의 임시 편집 표시(edit · orig · rev · seedCopy · fresh)는 뺀다 — 출처 표시일 뿐 내용이 아니다.
 *  - 엔터티 · 관계 · 보기 · 메모는 id 순, FK 짝은 (child, parent) 순, 보기 위치는 엔터티 id 순. **속성 순서는 그대로**(컬럼 순서 = DDL 결과).
 *  - 보기 좌표 · 메모는 넣는다 — 공식 ERD가 확정본 배치를 그리므로(§5.5 · §13.7 ‘같은 확정본은 같은 결과’) 내용의 일부다. 목업 snapHash도 V · M을 넣는다.
 *  - 키 정렬 · 숫자(-0 → 0, 유한하지 않으면 오류) · 문자열 NFC · undefined 칸 생략(canonicalJson).
 * 이 규칙을 바꾸면 이미 저장된 확정본 해시와 달라진다 — 골든 시험(test/snapshot-hash.test.ts)을 고치기 전에 조정자 결정이 필요하다.
 */

type Obj = Record<string, unknown>;

// 필요한 칸만 적은 구조 형(문자열 인덱스 시그니처 없음 — model-doc Snapshot의 interface들이 그대로 들어온다, TP2601-02). 나머지 칸은 그대로 해시에 들어간다.
// readonly 배열로 받아 Snapshot · 제출본(submissionOf 결과) 둘 다 넘길 수 있게 한다.
export interface SubmissionAttr { readonly id: string }
/** ref.ver = 원본 확정본 판(T-P2-602m — 값이 있을 때만 제출본에 남는다) */
export interface SubmissionEntity { readonly id: string; readonly ref?: { readonly area: string; readonly id: string; readonly ver?: number | null } | null; readonly attrs?: readonly SubmissionAttr[] }
export interface SubmissionRelation { readonly id: string; readonly from: string; readonly to: string; readonly fk: ReadonlyArray<{ readonly child: string; readonly parent: string }> }
export interface SubmissionView { readonly id: string; readonly pos: ReadonlyArray<{ readonly entity: string; readonly x: number; readonly y: number }> }
export interface SubmissionMemo { readonly id: string }

/** submissionOf 입력 — model-doc Snapshot과 같은 모양(지운 항목이 섞여 있어도 된다) */
export interface SubmissionSource {
  schemaVer?: number;
  meta?: unknown;
  entities: SubmissionEntity[];
  relations: SubmissionRelation[];
  views: SubmissionView[];
  memos: SubmissionMemo[];
}

/** 정규화 제출본 — 해시 입력. 참조 사본 엔터티는 attrs가 없다 */
export interface Submission {
  entities: Array<{ id: string; ref?: { area: string; id: string; ver?: number } | null; attrs?: Obj[]; [k: string]: unknown }>;
  relations: Obj[];
  views: Obj[];
  memos: Obj[];
}

/** 해시에서 빼는 칸 — 지움 표시 · 가져오기 묶음 · 목업 임시 편집 표시 */
export const SUBMISSION_DROP_KEYS: readonly string[] = ['del', 'imp', 'edit', 'orig', 'rev', 'seedCopy', 'fresh'];
const DROP = new Set(SUBMISSION_DROP_KEYS);

/** 구조 형 값을 칸 표로 본다(interface에는 인덱스 시그니처가 없어 바로 바꿀 수 없다) */
const asObj = (x: object): Obj => x as unknown as Obj;

const isDeleted = (x: unknown): boolean => {
  if (!x || typeof x !== 'object') return true;
  const d = (x as Obj).del;
  return d !== undefined && d !== null;
};
const byId = (a: Obj, b: Obj) => cmp(String(a.id), String(b.id));
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function strip(o: Obj, skip: readonly string[] = []): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(o)) if (!DROP.has(k) && !skip.includes(k) && v !== undefined) out[k] = v;
  return out;
}

/** 정규화 제출본 — 입력을 바꾸지 않고 새 값을 돌려준다. 결과를 다시 넣어도 같다(멱등) */
export function submissionOf(snap: SubmissionSource): Submission {
  const liveEntities = (snap.entities ?? []).filter((e) => !isDeleted(e));
  const ids = new Set(liveEntities.map((e) => e.id));
  const entities = liveEntities
    .map((e) => {
      // 원본 확정본 판(ver)은 값이 있을 때만 — 없으면 칸 생략(판 없는 기존 확정본 해시 그대로 · TP2602m-01)
      if (e.ref) return { id: e.id, ref: typeof e.ref.ver === 'number' ? { area: e.ref.area, id: e.ref.id, ver: e.ref.ver } : { area: e.ref.area, id: e.ref.id } };
      const attrs = (e.attrs ?? []).filter((a) => !isDeleted(a)).map((a) => strip(asObj(a)));
      return { ...strip(asObj(e), ['attrs']), id: e.id, attrs };
    })
    .sort(byId);
  const relations = (snap.relations ?? [])
    .filter((r) => !isDeleted(r) && ids.has(r.from) && ids.has(r.to))
    .map((r) => ({
      ...strip(asObj(r), ['fk']),
      fk: [...(r.fk ?? [])].map((p) => ({ child: p.child, parent: p.parent })).sort((a, b) => cmp(a.child, b.child) || cmp(a.parent, b.parent)),
    }))
    .sort(byId);
  const views = (snap.views ?? [])
    .filter((v) => !isDeleted(v))
    .map((v) => ({
      ...strip(asObj(v), ['pos']),
      pos: (v.pos ?? []).filter((p) => ids.has(p.entity)).map((p) => ({ entity: p.entity, x: p.x, y: p.y })).sort((a, b) => cmp(a.entity, b.entity)),
    }))
    .sort(byId);
  const memos = (snap.memos ?? []).filter((m) => !isDeleted(m)).map((m) => strip(asObj(m))).sort(byId);
  return { entities, relations, views, memos };
}

function canon(v: unknown): string | undefined {
  if (v === undefined || typeof v === 'function') return undefined;
  if (v === null) return 'null';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`정규화할 수 없는 숫자입니다(유한하지 않음): ${v}`);
    return JSON.stringify(Object.is(v, -0) ? 0 : v);
  }
  if (typeof v === 'string') return JSON.stringify(v.normalize('NFC'));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `[${v.map((x) => canon(x) ?? 'null').join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Obj;
    const parts: string[] = [];
    // 키는 NFC로 바꾼 뒤 정렬 — 바꾸고 나서 같아지는 키가 둘이면 어느 값을 쓸지 정할 수 없어 오류(TP2601-08)
    const keys = new Map<string, string>();
    for (const k of Object.keys(o)) {
      const n = k.normalize('NFC');
      if (keys.has(n)) throw new Error(`정규화할 수 없는 객체입니다(NFC로 같아지는 키 ${JSON.stringify(n)}가 둘)`);
      keys.set(n, k);
    }
    for (const n of [...keys.keys()].sort()) {
      const c = canon(o[keys.get(n)!]);
      if (c !== undefined) parts.push(`${JSON.stringify(n)}:${c}`);
    }
    return `{${parts.join(',')}}`;
  }
  throw new Error(`정규화할 수 없는 값입니다: ${typeof v}`);
}

/** 키 정렬 JSON — model-doc canonicalize와 같은 규칙(여기서 따로 두는 이유: rules는 model-doc을 의존하지 않는다) */
export function canonicalJson(value: unknown): string {
  return canon(value) ?? 'null';
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** UTF-8 바이트 — TextEncoder 없이(lib에 DOM을 넣지 않는다) */
function utf8(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    // 짝 없는 서로게이트는 U+FFFD(TextEncoder · node:crypto와 같음 — TP2601-09)
    const c = cp >= 0xd800 && cp <= 0xdfff ? 0xfffd : cp;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** SHA-256(UTF-8) 소문자 16진수 64자 — 동기 · 순수 JS(브라우저 · collab · API · worker가 같은 값, Node 모듈 없음) */
export function sha256Hex(text: string): string {
  const bytes = utf8(text);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  for (const w of [hi, bitLen >>> 0]) bytes.push((w >>> 24) & 255, (w >>> 16) & 255, (w >>> 8) & 255, w & 255);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = (bytes[off + i * 4]! << 24) | (bytes[off + i * 4 + 1]! << 16) | (bytes[off + i * 4 + 2]! << 8) | bytes[off + i * 4 + 3]!;
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15]!, b = W[i - 2]!;
      W[i] = (W[i - 16]! + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + W[i - 7]! + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = [H[0]!, H[1]!, H[2]!, H[3]!, H[4]!, H[5]!, H[6]!, H[7]!];
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + W[i]!) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = H[0]! + a; H[1] = H[1]! + b; H[2] = H[2]! + c; H[3] = H[3]! + d;
    H[4] = H[4]! + e; H[5] = H[5]! + f; H[6] = H[6]! + g; H[7] = H[7]! + h;
  }
  return Array.from(H, (v) => v.toString(16).padStart(8, '0')).join('');
}

/** 스냅샷 해시 = sha256(canonicalJson(submissionOf(snap))) — 64자. 제출본(submissionOf 결과)을 넣어도 같은 값 */
export function snapshotHash(snap: SubmissionSource): string {
  return sha256Hex(canonicalJson(submissionOf(snap)));
}
