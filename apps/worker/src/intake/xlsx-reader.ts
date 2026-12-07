// 엑셀 정의서 스트리밍 읽기(T-P2-302, 설계 §13.7 — 압축 해제 크기 · 셀 수 · 처리 시간 상한). 상한 · 시계는 주입 가능(시험은 작은 상한).
// ① zip 중앙 디렉터리 검사(node-stream-zip): 선언된 압축 해제 합계 ≤ unzippedBytes · [Content_Types].xml · xl/workbook.xml 있음 · 매크로(vbaProject.bin) 없음.
// ② 실제로 풀어 보며 바이트를 센다 — 중앙 디렉터리 값을 속인 파일(zip 폭탄)을 막는다.
// ③ 공유 문자열 → 시트 순서로 직접 SAX 읽기(exceljs parse-sax — 아래 readModelDefXlsx 주석). 수식은 계산하지 않고 저장된 결과값만(없으면 빈칸).
import type { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
// exceljs의 SAX 도우미(saxes 감쌈) — exceljs 의존 안의 모듈
import parseSaxCjs from 'exceljs/lib/utils/parse-sax.js';
import StreamZip from 'node-stream-zip';
import type { SheetRows } from '@neodb/rules';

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

/** workbook.xml + rels → 시트 파일 번호 → 이름(워크북 순서). exceljs 스트림은 시트가 workbook.xml보다 앞에 있으면 이름을 모른다 */
export function sheetNames(workbookXml: string, relsXml: string): Array<{ no: string; name: string }> {
  const rel = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1], target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) rel.set(id, target);
  }
  const out: Array<{ no: string; name: string }> = [];
  for (const m of workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]*)"/.exec(m[0])?.[1], rid = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    const no = rid ? /sheet(\d+)\.xml$/.exec(rel.get(rid) ?? '')?.[1] : undefined;
    if (name !== undefined && no) out.push({ no, name: decodeXml(name) });
  }
  return out;
}

type Zip = InstanceType<typeof StreamZip.async>;
type Entries = Record<string, { size: number; isDirectory: boolean; name: string }>;

/** zip 항목 → UTF-8 글자 조각(StringDecoder — 조각 경계에서 한글이 깨지지 않게). onBytes = 읽은 바이트 */
async function* entryText(zip: Zip, name: string, onBytes: (n: number) => void): AsyncGenerator<string> {
  const dec = new StringDecoder('utf8');
  for await (const b of await zip.stream(name)) { onBytes((b as Buffer).length); const t = dec.write(b as Buffer); if (t) yield t; }
  const rest = dec.end();
  if (rest) yield rest;
}

interface SaxEvent { eventType: 'opentag' | 'text' | 'closetag'; value: { name?: string; attributes?: Record<string, string> } | string }
type ParseSax = (it: AsyncIterable<string>) => AsyncGenerator<SaxEvent[]>;
const parseSax = parseSaxCjs as unknown as ParseSax;

/** ①② zip 검사 — 열린 zip · 항목 · 실제로 풀린 바이트 합계 · 시트 이름을 돌려준다(부르는 쪽이 닫는다) */
export async function inspectZip(file: string, limits: ReadLimits, check: () => void): Promise<{ zip: Zip; entries: Entries; unzipped: number; names: Array<{ no: string; name: string }> }> {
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
      check();
      const s = (await zip.stream(e.name)) as unknown as Readable;
      await new Promise<void>((resolve, reject) => {
        s.on('data', (b: Buffer) => {
          actual += b.length;
          if (actual > limits.unzippedBytes) { s.destroy(); reject(fail('FILE_UNZIP_TOO_LARGE', `실제 압축 해제 크기가 상한 ${limits.unzippedBytes}를 넘습니다(중앙 디렉터리 값과 다름)`)); }
        });
        s.on('end', resolve);
        // 선언 크기보다 더 풀리는 항목(크기를 속인 zip) — node-stream-zip이 크기 불일치로 끊는다
        s.on('error', (err) => reject(err instanceof XlsxReadError ? err : /size|length/i.test(err.message) ? fail('FILE_UNZIP_TOO_LARGE', `압축 해제 크기가 선언과 다릅니다: ${err.message}`) : fail('FILE_UNREADABLE', `압축을 풀 수 없습니다: ${err.message}`)));
      });
    }
    const rels = has('xl/_rels/workbook.xml.rels') ? (await zip.entryData('xl/_rels/workbook.xml.rels')).toString('utf8') : '';
    return { zip, entries, unzipped: actual, names: sheetNames((await zip.entryData('xl/workbook.xml')).toString('utf8'), rels) };
  } catch (e) {
    await zip.close().catch(() => {});
    throw e;
  }
}

const colIndex = (ref: string | undefined, fallback: number): number => {
  const m = /^([A-Z]+)/i.exec(ref ?? '');
  if (!m) return fallback;
  let n = 0;
  for (const ch of m[1]!.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** 공유 문자열(sst) — 서식 글자는 이어 붙이고 읽는 법(rPh)은 뺀다 */
async function readSharedStrings(src: AsyncIterable<string>): Promise<string[]> {
  const out: string[] = [];
  let cur: string | null = null, inT = false, inPh = 0;
  for await (const evs of parseSax(src)) for (const e of evs) {
    if (e.eventType === 'opentag') {
      const n = (e.value as { name: string }).name;
      if (n === 'si') cur = '';
      else if (n === 'rPh') inPh++;
      else if (n === 't' && !inPh) inT = true;
    } else if (e.eventType === 'closetag') {
      const n = (e.value as { name: string }).name;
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
  const check = () => {
    if (o.signal?.aborted) throw fail('FILE_READ_TIMEOUT', '작업이 중단되었습니다');
    if (now() - t0 > o.limits.readMs) throw fail('FILE_READ_TIMEOUT', `처리 시간 ${o.limits.readMs}ms를 넘었습니다`);
  };
  const { zip, entries, unzipped, names } = await inspectZip(file, o.limits, check);
  try {
    const sheetFile = (no: string) => `xl/worksheets/sheet${no}.xml`;
    const parts = names.filter((x) => entries[sheetFile(x.no)]);
    const sst = entries['xl/sharedStrings.xml'] ? 'xl/sharedStrings.xml' : null;
    const total = [...parts.map((x) => entries[sheetFile(x.no)]!.size), sst ? entries[sst]!.size : 0].reduce((a, b) => a + b, 0) || 1;
    let read = 0;
    const onBytes = (n: number) => { read += n; o.onProgress?.(Math.min(99, Math.floor((read / total) * 100))); };
    const strings = sst ? await readSharedStrings(entryText(zip, sst, onBytes)) : [];
    const sheets: SheetRows[] = [];
    let rows = 0, cells = 0;
    for (const p of parts) {
      check();
      const sh: SheetRows = { name: p.name, rows: [] };
      sheets.push(sh);
      let row: { n: number; cells: Array<string | null> } | null = null;
      let c: { i: number; t: string; v: string | null } | null = null;
      let inV = false, inIsT = false, lastRow = 0, nextCol = 0;
      const endRow = () => {
        if (!row) return;
        const filled = row.cells.filter((v) => v != null && v !== '').length;
        if (filled) {
          rows += 1;
          cells += filled;
          if (rows > o.limits.rows || cells > o.limits.cells) throw fail('FILE_TOO_MANY_CELLS', `행 ${rows} · 셀 ${cells} — 상한 행 ${o.limits.rows} · 셀 ${o.limits.cells}`);
          sh.rows.push(row);
        }
        row = null;
      };
      for await (const evs of parseSax(entryText(zip, sheetFile(p.no), onBytes))) {
        check();
        for (const e of evs) {
          if (e.eventType === 'opentag') {
            const v = e.value as { name: string; attributes: Record<string, string> };
            if (v.name === 'row') { const r = Number(v.attributes.r); lastRow = Number.isInteger(r) && r > 0 ? r : lastRow + 1; row = { n: lastRow, cells: [] }; nextCol = 0; }
            else if (v.name === 'c' && row) { c = { i: colIndex(v.attributes.r, nextCol), t: v.attributes.t ?? 'n', v: null }; nextCol = c.i + 1; }
            else if (v.name === 'v' && c) { inV = true; c.v = ''; }
            else if (v.name === 't' && c && c.t === 'inlineStr') { inIsT = true; c.v ??= ''; }
          } else if (e.eventType === 'text') {
            if (c && (inV || inIsT)) c.v += e.value as string;
          } else {
            const n = (e.value as { name: string }).name;
            if (n === 'v') inV = false;
            else if (n === 't') inIsT = false;
            else if (n === 'c' && c && row) {
              // 수식(<f>)은 계산하지 않는다 — 저장된 결과값(<v>)만, 없으면 빈칸
              const val = c.v == null ? null : c.t === 's' ? strings[Number(c.v)] ?? null : c.t === 'b' ? (c.v === '1' ? 'TRUE' : 'FALSE') : c.t === 'e' ? null : c.v;
              while (row.cells.length < c.i) row.cells.push(null);
              row.cells[c.i] = val;
              c = null;
            } else if (n === 'row') endRow();
          }
        }
      }
      endRow();
    }
    return { sheets, rows, cells, unzippedBytes: unzipped, ms: now() - t0 };
  } catch (e) {
    if (e instanceof XlsxReadError) throw e;
    throw fail('FILE_UNREADABLE', `엑셀을 읽을 수 없습니다: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await zip.close().catch(() => {});
  }
}
