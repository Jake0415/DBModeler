/**
 * dbcat 올린 파일 정리 · CSV 상한 읽기(T-P5-203 수정 1 · 2 — TP5203-04 · 05 · 11 · 12).
 * - 파일 키는 dbcat 전용(dbcat/YYYY/MM/<sha256>.<ext> — TP5203-11): 모델 가져오기 · 사전 일괄 · 공통 표준(uploads/)과 같은 파일을 나누지 않는다.
 *   그래서 그 기능들의 커밋 전 파일을 dbcat 정리가 지울 일이 없다. dbcat/ 밖 키는 지우지 않는다.
 *   지우기 전에 그 키(미리보기) · 해시(판)를 가리키는 곳이 없는지 본다. 판 저장한 원본(같은 해시)은 지우지 않는다(근거 보관).
 * - 같은 키를 올리는 요청과 겹치지 않게 키마다 권고 잠금(pg_advisory_xact_lock — FILE_LOCK 이름)을 잡고, 행 삭제 · 확인 · 파일 삭제를 한 트랜잭션에서 한다.
 *   worker 주기 정리(apps/worker/src/dbcat/purge.ts)도 같은 잠금 이름 · 같은 확인 식 · 같은 키 규칙을 쓴다(앱끼리 코드 공유가 없어 두 벌 — 바꾸면 함께).
 */
import fs from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { keyPath } from '../model-imports/access.js';

export interface DbcatStoredFile { name: string; size: number; sha256: string; key: string }

/** 파일 키 권고 잠금 이름(worker purge.ts와 같은 글) */
export const fileLockName = (key: string) => `dbcat.file:${key}`;

/** 키마다 권고 잠금(교착이 없게 정렬 순서로) — 트랜잭션이 끝나면 풀린다 */
export async function lockFileKeys(tx: DbTx, keys: readonly string[]): Promise<void> {
  for (const k of [...new Set(keys)].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${fileLockName(k)}))`);
}

/** dbcat 전용 저장 키 — dbcat/<yyyy>/<mm>/<sha256>.<ext>(UTC 연월). 다른 기능(uploads/)과 키를 나누지 않는다(TP5203-11) */
export function dbcatFileKey(sha256: string, ext: string, at: Date): string {
  return `${DBCAT_KEY_PREFIX}${at.getUTCFullYear()}/${String(at.getUTCMonth() + 1).padStart(2, '0')}/${sha256}.${ext}`;
}
export const DBCAT_KEY_PREFIX = 'dbcat/';
/** 버렸지만 파일을 아직 못 지운 미리보기 표시(error_code — 오류 코드가 아니라 내부 표시, worker purge.ts와 같은 글). 조회는 404, 주기 정리가 지운다 */
export const PREVIEW_DISCARDED = 'DBCAT_PREVIEW_DISCARDED';
/** dbcat이 만든 키인가 — 아니면 정리 · 버리기가 지우지 않는다 */
export const isDbcatKey = (key: string) => key.startsWith(DBCAT_KEY_PREFIX);

/** 그 키 · 해시를 아직 가리키는 곳이 있나(미리보기 · 판 — dbcat/ 키는 dbcat만 쓴다) */
export async function fileReferenced(tx: DbTx, key: string, sha256: string): Promise<boolean> {
  const r = await tx.execute(sql`select (
      exists (select 1 from dbcat.previews p where p.files @> jsonb_build_array(jsonb_build_object('key', ${key}::text)))
      or exists (select 1 from dbcat.snapshots s where s.files @> jsonb_build_array(jsonb_build_object('hash', ${sha256}::text)))
    ) as used`);
  return !!(r.rows[0] as { used?: boolean } | undefined)?.used;
}

/**
 * 미리보기 행을 지우고 가리키는 곳이 없어진 dbcat 파일을 지운다 — 지운 파일 수(TP5203-05).
 * 행 삭제와 파일 삭제가 한 트랜잭션: 파일 삭제가 실패하면 던져서 행 삭제도 되돌린다 → 파일 키가 남아 다음 정리가 다시 찾는다.
 * 부르는 쪽이 미리보기 행을 먼저 잠근다(잠금 순서: 미리보기 행 → 파일 키 권고 잠금 — 올리기는 키 잠금만 잡는다).
 */
export async function dropPreviewFiles(tx: DbTx, root: string, previewId: string, files: readonly DbcatStoredFile[]): Promise<number> {
  const own = [...new Map(files.filter((f) => isDbcatKey(f.key)).map((f) => [f.key, f])).values()];
  await lockFileKeys(tx, own.map((f) => f.key));
  await tx.delete(schema.dbcatPreviews).where(eq(schema.dbcatPreviews.id, previewId));
  let n = 0;
  for (const f of own) {
    if (await fileReferenced(tx, f.key, f.sha256)) continue;
    await fs.promises.rm(keyPath(root, f.key), { force: true });
    n++;
  }
  return n;
}

const TD = (globalThis as unknown as { TextDecoder: new (label: string, opt: { fatal: boolean }) => { decode(b?: Uint8Array, o?: { stream: boolean }): string } }).TextDecoder;
type WsEnc = 'utf-8' | 'euc-kr';
const DEC: Readonly<Record<WsEnc, { decode(b: Uint8Array): string }>> = { 'utf-8': new TD('utf-8', { fatal: true }), 'euc-kr': new TD('euc-kr', { fatal: true }) };
const wsCache = new Map<string, boolean | null>();
/** 글자 하나(바이트 묶음)가 trim이 지우는 공백인가 — 풀 수 없는 바이트면 null */
const wsOf = (enc: WsEnc, b: readonly number[]): boolean | null => {
  const k = enc + ':' + b.join(',');
  let v = wsCache.get(k);
  if (v === undefined) {
    try { v = DEC[enc].decode(new Uint8Array(b)).trim() === ''; } catch { v = null; }
    if (wsCache.size < 4096) wsCache.set(k, v);
  }
  return v;
};
/**
 * 칸 하나뿐인 줄의 ASCII 밖 바이트가 모두 공백 글자인가(F-1593) — 바이트를 모으지 않고 글자마다 판정해 줄 길이 상한이 없다.
 * 판정은 그 바이트를 이어 붙여 한 번에 푼 것과 같다: UTF-8로 전부 풀리면 UTF-8 글자로, 아니면 CP949(euc-kr)로(domain dbcatDecode 순서 · trim 공백).
 * 글자 나누기 = UTF-8 첫 바이트가 정한 길이 · CP949 두 바이트(앞 0x81 ~ 0xFE).
 */
class BlankBytes {
  private u: number[] = [];
  private uNeed = 0;
  private uBad = false;
  private uWs = true;
  private k: number[] = [];
  private kBad = false;
  private kWs = true;
  reset(): void { this.u = []; this.uNeed = 0; this.uBad = false; this.uWs = true; this.k = []; this.kBad = false; this.kWs = true; }
  /** 뒤에 무엇이 와도 공백 줄이 될 수 없음 */
  get settled(): boolean { return (this.uBad || !this.uWs) && (this.kBad || !this.kWs); }
  push(c: number): void {
    if (!this.uBad) {
      if (!this.u.length) this.uNeed = c >= 0xc2 && c <= 0xdf ? 2 : c >= 0xe0 && c <= 0xef ? 3 : c >= 0xf0 && c <= 0xf4 ? 4 : 0;
      if (!this.uNeed) this.uBad = true;
      else {
        this.u.push(c);
        if (this.u.length === this.uNeed) { const w = wsOf('utf-8', this.u); if (w === null) this.uBad = true; else if (!w) this.uWs = false; this.u = []; }
      }
    }
    if (!this.kBad) {
      if (!this.k.length && (c < 0x81 || c > 0xfe)) this.kBad = true;
      else {
        this.k.push(c);
        if (this.k.length === 2) { const w = wsOf('euc-kr', this.k); if (w === null) this.kBad = true; else if (!w) this.kWs = false; this.k = []; }
      }
    }
  }
  /** 줄 끝 판정 — 파일 전체를 UTF-8로 읽을 때 공백 줄인가(바이트가 없으면 공백). 이 줄이 UTF-8로 안 풀리면 파일도 UTF-8이 아니라 쓰이지 않는다 */
  blankU(): boolean { return !this.uBad && !this.u.length && this.uWs; }
  /** 줄 끝 판정 — 파일 전체를 CP949로 읽을 때 공백 줄인가(TP5204-04 — 줄마다 UTF-8을 앞세우지 않는다) */
  blankK(): boolean { return !this.kBad && !this.k.length && this.kWs; }
}
const BOM = [0xef, 0xbb, 0xbf] as const;
/** 읽기 오류 글 — domain dbcatDecode의 err와 같은 글(단위 시험이 같은지 본다) */
export const CSV_DECODE_ERR = 'UTF-8로도 CP949(EUC-KR)로도 풀 수 없는 글자가 있습니다';
/** C1 제어 글자(U+0080 ~ U+009F) — CP949로 읽은 글에 있으면 확장 글자가 깨진 신호 */
const C1 = /[\u0080-\u009f]/;

/**
 * CSV 데이터 행을 바이트로 세는 상태 기계(TP5203-04 · 12) — domain dbcatCsvRows(R-01) + dbcatParse 셈과 같다:
 * - 줄바꿈 = LF · CRLF · CR 단독(따옴표 칸 안이면 글자). 따옴표는 칸 첫 글자일 때만 묶음, 칸 중간 `"`는 글자, 묶음 안 `""`는 따옴표 하나.
 * - 맨 앞 UTF-8 BOM은 뗀다(R-12). 아무것도 없는 줄(칸 하나 · 따옴표 없음 · 빈 글)은 레코드가 아니다 — 머리는 그 뒤 첫 레코드.
 * - 머리 뒤 칸 하나뿐이고 따옴표 없고 trim하면 빈 줄은 데이터 행이 아니다(dbcatParse body 걸러 내기).
 * 바이트로 세도 되는 까닭: UTF-8 · CP949 모두 `"` · `,` · CR · LF는 한 바이트이고 다른 글자의 일부로 나오지 않는다.
 * 인코딩은 파일 단위(TP5204-04 · domain dbcatDecode와 같음): 파일 전체가 엄격한 UTF-8이면 UTF-8, 아니면 CP949로 읽은 셈.
 * 공백 줄 판정이 두 인코딩에서 다를 수 있어 두 셈(nU · nK)을 함께 세고, 파일 전체 유효성(스트림 디코더)으로 끝에 하나를 고른다.
 * worker apps/worker/src/dbcat/csv-count.ts와 같은 사본(앱끼리 코드 공유가 없어 두 벌 — 바꾸면 함께).
 */
export class CsvRowCounter {
  private head = false;
  private nU = 0;
  private nK = 0;
  private readonly vU = new TD('utf-8', { fatal: true });
  private readonly vK = new TD('euc-kr', { fatal: true });
  private okU = true;
  private okK = true;
  private pos = 0;
  private q = false;
  private qEnd = false;
  private prevCr = false;
  private start = true;
  private empty = true;
  private blank = true;
  private bb = new BlankBytes();
  private cutDone = false;
  /** 맨 앞에서 뗀 BOM 바이트 수(3 = 끝남) */
  private bom = 0;
  constructor(private readonly rowsMax: number) {}

  /** 데이터 행 수(머리를 아직 못 봤으면 -1) — 지금까지 본 바이트가 UTF-8로 풀리면 UTF-8 셈, 아니면 CP949 셈 */
  get n(): number { return this.head ? (this.okU ? this.nU : this.nK) : -1; }
  /** 파일 전체 인코딩(end() 뒤) — 엄격한 UTF-8이면 utf-8, 아니면 CP949(euc-kr), 둘 다 아니면 null(읽기 오류 — TP5204-04) */
  get enc(): 'utf-8' | 'euc-kr' | null { return this.okU ? 'utf-8' : this.okK ? 'euc-kr' : null; }
  /** 모은 바이트를 파일 전체 인코딩으로 푼다(셈과 파싱이 같은 판정 — TP5204-04). 둘 다 아니면 domain dbcatDecode와 같은 읽기 오류 */
  decode(kept: Uint8Array): { text: string } | { err: string } {
    const enc = this.enc;
    if (!enc) return { err: CSV_DECODE_ERR };
    try {
      const text = new TD(enc, { fatal: true }).decode(kept);
      // Node의 euc-kr 디코더는 CP949 확장 글자(UHC — 똠 8C 63 등)를 모르고 앞 바이트를 C1 제어 글자로 바꿔 오류 없이 넘긴다(T-P5-211).
      // CP949로 읽은 글에 U+0080 ~ U+009F가 있으면 깨진 글 — 저장하지 않고 읽기 오류로(조용히 한글이 깨지는 것을 막음)
      if (enc === 'euc-kr' && C1.test(text)) return { err: CSV_DECODE_ERR };
      return { text };
    } catch { return { err: CSV_DECODE_ERR }; }
  }

  private endRecord(): void {
    if (!this.empty) {
      if (!this.head) this.head = true;
      else {
        if (!(this.blank && this.bb.blankU())) this.nU++;
        if (!(this.blank && this.bb.blankK())) this.nK++;
      }
    }
    this.start = true; this.empty = true; this.blank = true; this.bb.reset();
  }

  /** 이 파일 인코딩으로 머리 + rowsMax + 1행을 넘겼나 — 아직 둘 다 가능하면 두 셈 모두 넘어야(모은 글이 어느 쪽으로 읽혀도 모자라지 않게) */
  private crossed(): boolean {
    const m = this.rowsMax + 1, u = this.nU >= m, k = this.nK >= m;
    if (!this.okU) return k || !this.okK;
    return this.okK ? u && k : u;
  }

  private validate(b: Uint8Array, flush = false): void {
    if (this.okU) { try { if (flush) this.vU.decode(); else this.vU.decode(b, { stream: true }); } catch { this.okU = false; } }
    if (this.okK) { try { if (flush) this.vK.decode(); else this.vK.decode(b, { stream: true }); } catch { this.okK = false; } }
  }

  /** 조각 하나를 센다 — 머리 + rowsMax + 1번째 데이터 행이 끝난 곳(이 조각 안 바이트 위치)을 처음 한 번 돌려준다, 아니면 -1 */
  feed(b: Uint8Array): number {
    let cut = -1;
    this.validate(b);
    for (let i = 0; i < b.length; i++, this.pos++) {
      const c = b[i]!;
      if (this.bom === this.pos && this.bom < 3) {
        if (c === BOM[this.bom]) { this.bom++; continue; }
        if (this.bom) { this.start = false; this.empty = false; this.blank = false; } // BOM 조각만 있으면 글자(CP949)
        this.bom = 3;
      }
      if (this.prevCr) { this.prevCr = false; if (c === 0x0a) continue; }
      if (this.qEnd) {
        this.qEnd = false;
        if (c === 0x22) continue; // 묶음 안 "" — 글자
        this.q = false;
      }
      if (this.q) { if (c === 0x22) this.qEnd = true; continue; }
      if (c === 0x2c) { this.start = true; this.empty = false; this.blank = false; continue; }
      if (c === 0x0a || c === 0x0d) {
        this.endRecord();
        if (!this.cutDone && this.crossed()) { cut = i + 1; this.cutDone = true; }
        if (c === 0x0d) this.prevCr = true;
        continue;
      }
      if (c === 0x22 && this.start) { this.q = true; this.start = false; this.empty = false; this.blank = false; continue; }
      this.start = false; this.empty = false;
      if (this.blank) {
        if (c >= 0x80) { this.bb.push(c); if (this.bb.settled) this.blank = false; }
        else if (c !== 0x20 && c !== 0x09 && c !== 0x0b && c !== 0x0c) this.blank = false;
      }
    }
    return cut;
  }

  /** 파일 끝 — 마지막 줄바꿈 없는 레코드까지 센 데이터 행 수 */
  end(): number {
    this.qEnd = false;
    if (!this.empty) this.endRecord();
    this.validate(new Uint8Array(0), true);
    return this.n;
  }
}

/**
 * CSV 파일 하나 읽기(임시 파일 → 엄격 UTF-8 → CP949) — 원본 데이터 행을 읽으면서 센다(TP5203-04 · 12, CsvRowCounter).
 * 머리 + rowsMax + 1행까지만 메모리에 모으고, 그 뒤는 세기만 한다.
 * 넘으면 over = 실제 데이터 행 수 → judgeFiles가 ‘데이터 행이 상한을 넘습니다 — n행’으로 막는다.
 */
export async function readCsvBounded(file: string, rowsMax: number): Promise<{ text: string; over?: number } | { err: string }> {
  const keep: Buffer[] = [];
  let full = true;
  const ct = new CsvRowCounter(rowsMax);
  for await (const chunk of fs.createReadStream(file)) {
    const b = chunk as Buffer;
    const cut = ct.feed(b);
    if (full) {
      if (cut >= 0) { keep.push(b.subarray(0, cut)); full = false; } else keep.push(b);
    }
  }
  const n = ct.end();
  const d = ct.decode(new Uint8Array(Buffer.concat(keep))); // 파일 전체 인코딩으로(TP5204-04 — 잘라 낸 앞부분만으로 다시 판정하지 않음)
  if ('err' in d) return { err: d.err };
  return n > rowsMax ? { text: d.text, over: n } : { text: d.text };
}
