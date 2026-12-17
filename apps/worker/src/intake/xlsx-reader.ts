// 엑셀 정의서 스트리밍 읽기(T-P2-302, 설계 §13.7 — 압축 해제 크기 · 셀 수 · 처리 시간 상한). 상한 · 시계는 주입 가능(시험은 작은 상한).
// ① zip 중앙 디렉터리 검사(node-stream-zip): 선언된 압축 해제 합계 ≤ unzippedBytes · [Content_Types].xml · xl/workbook.xml 있음 · 매크로(vbaProject.bin) 없음.
// ② 실제로 풀어 보며 바이트를 센다 — 중앙 디렉터리 값을 속인 파일(zip 폭탄)을 막는다.
// ③ 공유 문자열 → 시트 순서로 직접 SAX 읽기(exceljs parse-sax — 아래 readModelDefXlsx 주석). 수식은 계산하지 않고 저장된 결과값만(없으면 빈칸).
import type { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
// exceljs의 SAX 도우미(saxes 감쌈) — exceljs 의존 안의 모듈
import parseSaxCjs from 'exceljs/lib/utils/parse-sax.js';
import StreamZip from 'node-stream-zip';
import { isOverRowLimit, MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import { mapHeaders, type SheetRows } from '@neodb/rules';

export interface ReadLimits { unzippedBytes: number; rows: number; cells: number; readMs: number }

export type ReadFailCode = 'FILE_UNREADABLE' | 'FILE_UNZIP_TOO_LARGE' | 'FILE_TOO_MANY_CELLS' | 'FILE_READ_TIMEOUT';

export class XlsxReadError extends Error {
  override name = 'XlsxReadError';
  constructor(readonly code: ReadFailCode, message: string) { super(message); }
}

export interface ReadOptions {
  limits: ReadLimits;
  /** 작업 중단 신호(pg-boss 시간 제한 · 종료) — readMs 시계와 함께 본다 */
  signal?: AbortSignal;
  /** 진행률(0 ~ 99, 읽은 압축 바이트 비율) — 부르는 쪽이 1초 · 5% 간격으로 줄인다 */
  onProgress?: (pct: number) => void;
  /** 시험용 시계(기본 Date.now) */
  now?: () => number;
}

export interface ReadResult { sheets: SheetRows[]; rows: number; cells: number; unzippedBytes: number; ms: number }

const fail = (code: ReadFailCode, msg: string) => new XlsxReadError(code, msg);

const decodeXml = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_m, e: string) =>
  e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : e === 'amp' ? '&' : String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));

/** 태그 속성 값 — 큰따옴표 · 작은따옴표 모두(F-424). key는 정규식 조각(접두 붙은 이름 — `[\w.-]+:id`) */
const attr = (tag: string, key: string): string | undefined => {
  const m = new RegExp(`(?:^|\\s)${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? (m[1] ?? m[2]) : undefined;
};
/** 네임스페이스 접두를 뺀 요소 이름(F-424 — `x:row` → `row`) */
export const localName = (n: string): string => { const i = n.indexOf(':'); return i < 0 ? n : n.slice(i + 1); };

/**
 * workbook.xml + rels → 시트 파일 번호 → 이름(워크북 순서). exceljs 스트림은 시트가 workbook.xml보다 앞에 있으면 이름을 모른다.
 * F-424: 요소 · 관계 속성의 네임스페이스 접두(x:sheet · pr:Relationship · rel:id)와 작은따옴표 속성도 읽는다.
 */
export function sheetNames(workbookXml: string, relsXml: string): Array<{ no: string; name: string }> {
  const rel = new Map<string, string>();
  for (const m of relsXml.matchAll(/<(?:[\w.-]+:)?Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id'), target = attr(m[0], 'Target');
    if (id && target) rel.set(id, target);
  }
  const out: Array<{ no: string; name: string }> = [];
  for (const m of workbookXml.matchAll(/<(?:[\w.-]+:)?sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name'), rid = attr(m[0], '[\\w.-]+:id');
    const no = rid ? /sheet(\d+)\.xml$/.exec(rel.get(rid) ?? '')?.[1] : undefined;
    if (name !== undefined && no) out.push({ no, name: decodeXml(name) });
  }
  return out;
}

type Zip = InstanceType<typeof StreamZip.async>;
type Entries = Record<string, { size: number; isDirectory: boolean; name: string }>;

/** zip 항목 → UTF-8 글자 조각(StringDecoder — 조각 경계에서 한글이 깨지지 않게). onBytes = 읽은 바이트 */
async function* entryText(zip: Zip, name: string, onBytes: (n: number) => void, g: Guard): AsyncGenerator<string> {
  const dec = new StringDecoder('utf8');
  const s = (await zip.stream(name)) as unknown as Readable;
  const off = g.attach(s);
  try {
    for await (const b of s) { g.check(); onBytes((b as Buffer).length); const t = dec.write(b as Buffer); if (t) yield t; }
    g.check();
    const rest = dec.end();
    if (rest) yield rest;
  } finally { off(); s.destroy(); }
}

/** 압축 항목 하나를 글자로 — 메타데이터(워크북 · 관계)도 같은 마감 · 중단 경로(TP2302-R1-02) */
export async function readEntryText(zip: Zip, name: string, g: Guard, onBytes: (n: number) => void = () => {}): Promise<string> {
  let out = '';
  for await (const t of entryText(zip, name, onBytes, g)) out += t;
  return out;
}

/**
 * 공통 마감 · 중단(TP2302-02) — check()는 조각마다 부르고, 중단 신호 · 실제 시간 마감이 오면 붙어 있는 스트림을 그 자리에서 끊는다.
 * 시계(now)는 시험이 주입한다 — 실제 타이머(readMs)는 시계와 별개로 하나 더 둔다(스트림이 조각을 내지 않고 멈춰도 끊는다).
 */
export interface Guard { check(): void; attach(s: Readable): () => void; dispose(): void }
export function makeGuard(o: Pick<ReadOptions, 'limits' | 'signal' | 'now'>): Guard {
  const now = o.now ?? Date.now;
  const t0 = now();
  let reason: XlsxReadError | null = null;
  const live = new Set<Readable>();
  const stop = (e: XlsxReadError) => { reason ??= e; for (const s of live) s.destroy(reason); };
  const onAbort = () => stop(fail('FILE_READ_TIMEOUT', '작업이 중단되었습니다'));
  o.signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => stop(fail('FILE_READ_TIMEOUT', `처리 시간 ${o.limits.readMs}ms를 넘었습니다`)), o.limits.readMs);
  timer.unref?.();
  return {
    check() {
      if (reason) throw reason;
      if (o.signal?.aborted) { onAbort(); throw reason!; }
      if (now() - t0 > o.limits.readMs) { stop(fail('FILE_READ_TIMEOUT', `처리 시간 ${o.limits.readMs}ms를 넘었습니다`)); throw reason!; }
    },
    attach(s) { live.add(s); if (reason) s.destroy(reason); return () => { live.delete(s); }; },
    dispose() { clearTimeout(timer); o.signal?.removeEventListener('abort', onAbort); live.clear(); },
  };
}

interface SaxEvent { eventType: 'opentag' | 'text' | 'closetag'; value: { name?: string; attributes?: Record<string, string> } | string }
type ParseSax = (it: AsyncIterable<string>) => AsyncGenerator<SaxEvent[]>;
const parseSax = parseSaxCjs as unknown as ParseSax;

/** ①② zip 검사 — 열린 zip · 항목 · 실제로 풀린 바이트 합계 · 시트 이름을 돌려준다(부르는 쪽이 닫는다) */
export async function inspectZip(file: string, limits: ReadLimits, g: Guard): Promise<{ zip: Zip; entries: Entries; unzipped: number; names: Array<{ no: string; name: string }> }> {
  let zip: Zip;
  let entries: Entries;
  try {
    zip = new StreamZip.async({ file, storeEntries: true });
    entries = await zip.entries();
  } catch {
    throw fail('FILE_UNREADABLE', 'zip이 아닙니다');
  }
  try {
    const list = Object.values(entries).filter((e) => !e.isDirectory);
    const declared = list.reduce((n, e) => n + e.size, 0);
    if (declared > limits.unzippedBytes) throw fail('FILE_UNZIP_TOO_LARGE', `압축 해제 크기 ${declared}바이트 — 상한 ${limits.unzippedBytes}`);
    const has = (n: string) => list.some((e) => e.name === n);
    if (!has('[Content_Types].xml') || !has('xl/workbook.xml')) throw fail('FILE_UNREADABLE', '엑셀 통합 문서 구조가 아닙니다');
    if (list.some((e) => /(^|\/)vbaProject\.bin$/i.test(e.name))) throw fail('FILE_UNREADABLE', '매크로가 든 파일입니다');
    let actual = 0;
    for (const e of list) {
      g.check();
      const s = (await zip.stream(e.name)) as unknown as Readable;
      const off = g.attach(s);
      await new Promise<void>((resolve, reject) => {
        s.on('data', (b: Buffer) => {
          try { g.check(); } catch (err) { s.destroy(); reject(err); return; }
          actual += b.length;
          if (actual > limits.unzippedBytes) { s.destroy(); reject(fail('FILE_UNZIP_TOO_LARGE', `실제 압축 해제 크기가 상한 ${limits.unzippedBytes}를 넘습니다(중앙 디렉터리 값과 다름)`)); }
        });
        s.on('end', resolve);
        // 선언 크기보다 더 풀리는 항목(크기를 속인 zip) — node-stream-zip이 크기 불일치로 끊는다
        s.on('error', (err) => reject(err instanceof XlsxReadError ? err : /size|length/i.test(err.message) ? fail('FILE_UNZIP_TOO_LARGE', `압축 해제 크기가 선언과 다릅니다: ${err.message}`) : fail('FILE_UNREADABLE', `압축을 풀 수 없습니다: ${err.message}`)));
      }).finally(off);
    }
    g.check();
    const rels = has('xl/_rels/workbook.xml.rels') ? await readEntryText(zip, 'xl/_rels/workbook.xml.rels', g) : '';
    const names = sheetNames(await readEntryText(zip, 'xl/workbook.xml', g), rels);
    g.check();
    return { zip, entries, unzipped: actual, names };
  } catch (e) {
    await zip.close().catch(() => {});
    throw e;
  }
}

/** 엑셀 열 상한(XFD) */
export const XLSX_MAX_COLS = 16_384;

/** 열 주소 → 0부터 번호(배열에 쓰기 전에 엑셀 상한 검사 — TP2302-01). 주소가 없으면 앞 칸 다음 */
export const colIndex = (ref: string | undefined, fallback: number): number => {
  const m = /^([A-Z]{1,3})\d/i.exec(ref ?? '');
  if (!m) {
    if (ref && /^[A-Z]/i.test(ref)) throw fail('FILE_UNREADABLE', `셀 주소가 틀렸습니다: ${ref.slice(0, 20)}`);
    if (fallback >= XLSX_MAX_COLS) throw fail('FILE_UNREADABLE', '열이 엑셀 상한(16,384)을 넘습니다');
    return fallback;
  }
  let n = 0;
  for (const ch of m[1]!.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  if (n > XLSX_MAX_COLS) throw fail('FILE_UNREADABLE', `열 주소 ${m[1]}가 엑셀 상한(XFD)을 넘습니다`);
  return n - 1;
};

/** 공유 문자열(sst) — 서식 글자는 이어 붙이고 읽는 법(rPh)은 뺀다 */
async function readSharedStrings(src: AsyncIterable<string>, g: Guard): Promise<string[]> {
  const out: string[] = [];
  let cur: string | null = null, inT = false, inPh = 0;
  for await (const evs of parseSax(src)) for (const e of (g.check(), evs)) {
    if (e.eventType === 'opentag') {
      const n = localName((e.value as { name: string }).name);
      if (n === 'si') cur = '';
      else if (n === 'rPh') inPh++;
      else if (n === 't' && !inPh) inT = true;
    } else if (e.eventType === 'closetag') {
      const n = localName((e.value as { name: string }).name);
      if (n === 'si') { out.push(cur ?? ''); cur = null; } else if (n === 'rPh') inPh--; else if (n === 't') inT = false;
    } else if (inT && cur !== null) cur += e.value as string;
  }
  return out;
}

/**
 * 파일 읽기 — 상한을 넘으면 XlsxReadError(code). 시트 순서 = 워크북 순서. 빈 행은 넣지 않는다(행 번호는 그대로).
 * exceljs 4.4 WorkbookReader는 시트가 공유 문자열 · workbook.xml보다 앞에 있으면(엑셀 · exceljs가 흔히 그렇게 쓴다) 시트를 잃거나 멈추고,
 * 조각 경계에서 한글을 깨뜨린다 — 그래서 항목 순서를 직접 정해(공유 문자열 → 시트) exceljs의 SAX(parse-sax)로 읽는다.
 */
export async function readModelDefXlsx(file: string, o: ReadOptions): Promise<ReadResult> {
  const now = o.now ?? Date.now;
  const t0 = now();
  const g = makeGuard(o);
  const check = () => g.check();
  let opened: Awaited<ReturnType<typeof inspectZip>>;
  try { opened = await inspectZip(file, o.limits, g); } catch (e) { g.dispose(); throw e; }
  const { zip, entries, unzipped, names } = opened;
  try {
    const sheetFile = (no: string) => `xl/worksheets/sheet${no}.xml`;
    const parts = names.filter((x) => entries[sheetFile(x.no)]);
    const sst = entries['xl/sharedStrings.xml'] ? 'xl/sharedStrings.xml' : null;
    const total = [...parts.map((x) => entries[sheetFile(x.no)]!.size), sst ? entries[sst]!.size : 0].reduce((a, b) => a + b, 0) || 1;
    let read = 0;
    const onBytes = (n: number) => { read += n; o.onProgress?.(Math.min(99, Math.floor((read / total) * 100))); };
    const strings = sst ? await readSharedStrings(entryText(zip, sst, onBytes, g), g) : [];
    const sheets: SheetRows[] = [];
    let rows = 0, cells = 0, heads = 0;
    for (const p of parts) {
      check();
      // valueCells = 원본의 값 있는 셀 수 — 보관하지 않은 셀도 센다(1행이 빈 데이터 시트를 빈 시트로 건너뛰지 않게, TP2302-R2-01)
      const sh: SheetRows & { valueCells: number } = { name: p.name, rows: [], valueCells: 0 };
      sheets.push(sh);
      // 행은 희소하게(빈칸을 미리 채우지 않음 — TP2302-01). 1행(머리글)은 모두 보관해 촘촘하게(최대 XFD 한 행),
      // 데이터 행은 머리글 이름으로 연결된 열(header-map — 키가 있는 열)만 보관하고 빈칸 없는 희소 배열로(TP2302-R1-01 — 열 개수로 버리지 않음)
      let keep = null as Set<number> | null;
      let row: { n: number; cells: Map<number, string | null>; filled: number } | null = null;
      let c: { i: number; t: string; v: string | null } | null = null;
      let inV = false, inIsT = false, lastRow = 0, nextCol = 0;
      const endRow = () => {
        if (!row) return;
        if (row.filled) {
          rows += 1;
          // 행 상한은 데이터 행 기준 — 시트마다 머리글(1행) 제외(F-418 ②)
          if (row.n === 1) heads += 1;
          if (isOverRowLimit({ readRows: rows, headerRows: heads }, o.limits.rows)) throw fail('FILE_TOO_MANY_CELLS', `행 ${rows} — 상한 ${o.limits.rows}`);
          if (row.n === 1) {
            const width = Math.max(0, ...row.cells.keys()) + 1;
            const dense: Array<string | null> = [];
            for (let i = 0; i < width; i++) dense.push(row.cells.get(i) ?? null);
            sh.rows.push({ n: 1, cells: dense });
            keep = new Set(mapHeaders(dense, MODEL_DEF_HEADER_SPEC).columns.filter((x) => x.key).map((x) => x.index));
          } else {
            const sparse: Array<string | null> = [];
            for (const [i, v] of row.cells) sparse[i] = v;
            sh.rows.push({ n: row.n, cells: sparse });
          }
        }
        row = null;
      };
      for await (const evs of parseSax(entryText(zip, sheetFile(p.no), onBytes, g))) {
        check();
        for (const e of evs) {
          if (e.eventType === 'opentag') {
            const v = e.value as { name: string; attributes: Record<string, string> };
            const ln = localName(v.name);
            if (ln === 'row') { const r = Number(v.attributes.r); lastRow = Number.isInteger(r) && r > 0 ? r : lastRow + 1; row = { n: lastRow, cells: new Map(), filled: 0 }; nextCol = 0; }
            else if (ln === 'c' && row) { c = { i: colIndex(v.attributes.r, nextCol), t: v.attributes.t ?? 'n', v: null }; nextCol = c.i + 1; }
            else if (ln === 'v' && c) { inV = true; c.v = ''; }
            else if (ln === 't' && c && c.t === 'inlineStr') { inIsT = true; c.v ??= ''; }
          } else if (e.eventType === 'text') {
            if (c && (inV || inIsT)) c.v += e.value as string;
          } else {
            const n = localName((e.value as { name: string }).name);
            if (n === 'v') inV = false;
            else if (n === 't') inIsT = false;
            else if (n === 'c' && c && row) {
              // 수식(<f>)은 계산하지 않는다 — 저장된 결과값(<v>)만, 없으면 빈칸
              const val = c.v == null ? null : c.t === 's' ? strings[Number(c.v)] ?? null : c.t === 'b' ? (c.v === '1' ? 'TRUE' : 'FALSE') : c.t === 'e' ? null : c.v;
              if (val != null && val !== '') {
                // 셀 수는 셀마다 센다 — 행 끝까지 기다리지 않는다(한 행에 수백만 셀)
                cells += 1;
                row.filled += 1;
                sh.valueCells += 1;
                if (cells > o.limits.cells) throw fail('FILE_TOO_MANY_CELLS', `셀 ${cells} — 상한 ${o.limits.cells}`);
              }
              if (row.n === 1 || keep?.has(c.i)) row.cells.set(c.i, val);
              c = null;
            } else if (n === 'row') endRow();
          }
        }
      }
      endRow();
    }
    check(); // 완료 직전에도 마감 · 중단을 본다
    return { sheets, rows, cells, unzippedBytes: unzipped, ms: now() - t0 };
  } catch (e) {
    if (e instanceof XlsxReadError) throw e;
    throw fail('FILE_UNREADABLE', `엑셀을 읽을 수 없습니다: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    g.dispose();
    await zip.close().catch(() => {});
  }
}

/* ---------- 사전 엑셀 일괄 — 한 시트를 행마다 흘려 읽기(T-P3-102) ---------- */

/**
 * 읽은 행 — cells = 0부터 열 번호의 희소 배열(값 있는 칸만 들고, 빈 칸은 구멍 — 읽으면 undefined. F-996: 먼 열(XFD) 하나만 있는 행이 앞 빈 칸 16,383개를 채우지 않게),
 * num = 숫자 셀로 저장된 열(앞자리 0 제거 판정 X-ZERO). 순서대로 훑을 때(머리글 짝짓기 · 미리보기)는 denseCells로 펼친다.
 */
export interface XlsxRow { n: number; cells: Array<string | null>; num?: ReadonlySet<number> }

/** 희소 행 → 0부터 마지막 값 칸까지 빈 칸 null(머리글 짝짓기 · 미리보기처럼 열을 차례로 훑는 쪽 — 행 하나만 펼친다) */
export const denseCells = (cells: ReadonlyArray<string | null | undefined>): Array<string | null> => Array.from(cells, (c) => c ?? null);
export interface StreamXlsxOptions extends ReadOptions {
  /** 읽을 시트(워크북 순서 이름 → 번호). 기본 첫 시트. 범위 밖이면 아무 행도 읽지 않는다(sheet null) */
  sheet?: (names: string[]) => number;
}
export interface StreamXlsxResult { sheet: string | null; rows: number; cells: number; unzippedBytes: number; ms: number }

/** 행 처리기가 던진 오류 — 읽기 오류(FILE_UNREADABLE)로 바꾸지 않고 그대로 던진다 */
class RowHandlerError extends Error { constructor(readonly inner: unknown) { super('row handler'); } }

/** 고른 시트들의 행 요소 수(머리글 · 빈 행 포함 — 진행률의 전체 값). 글자만 훑어 셀을 풀지 않는다. 상한 · 오류는 streamXlsxRows와 같다 */
export async function countXlsxRows(file: string, o: ReadOptions & { sheets: (names: string[]) => number[] }): Promise<number> {
  const g = makeGuard(o);
  let opened: Awaited<ReturnType<typeof inspectZip>>;
  try { opened = await inspectZip(file, o.limits, g); } catch (e) { g.dispose(); throw e; }
  const { zip, entries, names } = opened;
  try {
    const parts = names.filter((x) => entries[`xl/worksheets/sheet${x.no}.xml`]);
    let n = 0;
    for (const at of new Set(o.sheets(parts.map((p) => p.name)))) {
      const p = parts[at];
      if (!p) continue;
      let tail = '';
      for await (const t of entryText(zip, `xl/worksheets/sheet${p.no}.xml`, () => {}, g)) {
        // 조각 경계에 걸린 태그는 남겨 두었다가 다음 조각과 함께 센다
        const s = tail + t, cut = s.lastIndexOf('<');
        n += (s.slice(0, Math.max(cut, 0)).match(/<(?:[\w.-]+:)?row[\s/>]/g) ?? []).length;
        tail = cut < 0 ? '' : s.slice(cut);
      }
    }
    return n;
  } catch (e) {
    if (e instanceof XlsxReadError) throw e;
    throw fail('FILE_UNREADABLE', `엑셀을 읽을 수 없습니다: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    g.dispose();
    await zip.close().catch(() => {});
  }
}

/**
 * 시트 하나를 스트리밍으로 읽어 행마다 onRow(값 있는 행만 — 행 번호 유지). 전체 행을 모아 두지 않는다(10만 행 · 메모리 상한 — 공유 문자열만 들고 있다).
 * onRow가 Promise를 돌려주면 끝날 때까지 다음 조각을 읽지 않는다(역압 — 부르는 쪽이 묶음 INSERT를 기다린다).
 * 상한: 압축 해제 크기 · 셀 수 · 처리 시간(행 수 상한은 데이터 행을 아는 부르는 쪽이 — F-418). 수식은 저장된 결과값만.
 */
export async function streamXlsxRows(file: string, o: StreamXlsxOptions, onRow: (r: XlsxRow) => void | Promise<void>): Promise<StreamXlsxResult> {
  const now = o.now ?? Date.now;
  const t0 = now();
  const g = makeGuard(o);
  let opened: Awaited<ReturnType<typeof inspectZip>>;
  try { opened = await inspectZip(file, o.limits, g); } catch (e) { g.dispose(); throw e; }
  const { zip, entries, unzipped, names } = opened;
  try {
    const sheetFile = (no: string) => `xl/worksheets/sheet${no}.xml`;
    const parts = names.filter((x) => entries[sheetFile(x.no)]);
    const at = o.sheet ? o.sheet(parts.map((p) => p.name)) : 0;
    const p = parts[at];
    if (!p) return { sheet: null, rows: 0, cells: 0, unzippedBytes: unzipped, ms: now() - t0 };
    const sst = entries['xl/sharedStrings.xml'] ? 'xl/sharedStrings.xml' : null;
    const total = (entries[sheetFile(p.no)]!.size + (sst ? entries[sst]!.size : 0)) || 1;
    let read = 0;
    const onBytes = (n: number) => { read += n; o.onProgress?.(Math.min(99, Math.floor((read / total) * 100))); };
    const strings = sst ? await readSharedStrings(entryText(zip, sst, onBytes, g), g) : [];
    let rows = 0, cells = 0;
    let row: { n: number; cells: Array<string | null>; num: Set<number> | null; filled: number } | null = null;
    let c: { i: number; t: string; v: string | null } | null = null;
    let inV = false, inIsT = false, lastRow = 0, nextCol = 0;
    const ready: XlsxRow[] = [];
    for await (const evs of parseSax(entryText(zip, sheetFile(p.no), onBytes, g))) {
      g.check();
      for (const e of evs) {
        if (e.eventType === 'opentag') {
          const v = e.value as { name: string; attributes: Record<string, string> };
          const ln = localName(v.name);
          if (ln === 'row') { const r = Number(v.attributes.r); lastRow = Number.isInteger(r) && r > 0 ? r : lastRow + 1; row = { n: lastRow, cells: [], num: null, filled: 0 }; nextCol = 0; }
          else if (ln === 'c' && row) { c = { i: colIndex(v.attributes.r, nextCol), t: v.attributes.t ?? 'n', v: null }; nextCol = c.i + 1; }
          else if (ln === 'v' && c) { inV = true; c.v = ''; }
          else if (ln === 't' && c && c.t === 'inlineStr') { inIsT = true; c.v ??= ''; }
        } else if (e.eventType === 'text') {
          if (c && (inV || inIsT)) c.v += e.value as string;
        } else {
          const n = localName((e.value as { name: string }).name);
          if (n === 'v') inV = false;
          else if (n === 't') inIsT = false;
          else if (n === 'c' && c && row) {
            const val = c.v == null ? null : c.t === 's' ? strings[Number(c.v)] ?? null : c.t === 'b' ? (c.v === '1' ? 'TRUE' : 'FALSE') : c.t === 'e' ? null : c.v;
            if (val != null && val !== '') {
              cells += 1;
              if (cells > o.limits.cells) throw fail('FILE_TOO_MANY_CELLS', `셀 ${cells} — 상한 ${o.limits.cells}`);
              row.filled += 1;
              // F-996: 앞 빈 칸을 null로 채우지 않는다(희소 배열 — 구멍)
              row.cells[c.i] = val;
              if (c.t === 'n') (row.num ??= new Set()).add(c.i);
            }
            c = null;
          } else if (n === 'row' && row) {
            if (row.filled) { rows += 1; ready.push(row.num ? { n: row.n, cells: row.cells, num: row.num } : { n: row.n, cells: row.cells }); }
            row = null;
          }
        }
      }
      // 조각 하나의 행을 넘긴 뒤 다음 조각(역압)
      for (const r of ready.splice(0)) {
        try { await onRow(r); } catch (err) { throw new RowHandlerError(err); }
      }
    }
    g.check();
    return { sheet: p.name, rows, cells, unzippedBytes: unzipped, ms: now() - t0 };
  } catch (e) {
    if (e instanceof RowHandlerError) throw e.inner;
    if (e instanceof XlsxReadError) throw e;
    throw fail('FILE_UNREADABLE', `엑셀을 읽을 수 없습니다: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    g.dispose();
    await zip.close().catch(() => {});
  }
}
