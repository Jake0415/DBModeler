// CSV 스트리밍 읽기(T-P3-102 — 사전 엑셀 일괄). 07 E2 왕복 계약: UTF-8 · CP949 자동 판별(업로드 때 API가 dict_batches.encoding에 기록 —
// detectCsvEncoding이 같은 판별), 깨진 글자가 보이면 막는다(IMPORT_ISSUE_CODES CSV_ENCODING_BROKEN).
// RFC 4180: 쉼표 구분 · 큰따옴표 칸(안의 쉼표 · 줄바꿈 · "" = ") · CRLF/LF. 값 없는 레코드(빈 줄)는 넘기지 않는다(행 번호는 레코드가 시작한 줄).
// 전체를 메모리에 올리지 않는다 — 조각(chunkBytes)마다 디코드 · 파싱하고 행 처리기를 기다린다(역압).
import fs from 'node:fs';

export type CsvEncoding = 'utf8' | 'utf8bom' | 'cp949';
export type CsvFailCode = 'CSV_ENCODING_BROKEN' | 'FILE_UNREADABLE' | 'FILE_TOO_MANY_CELLS' | 'FILE_READ_TIMEOUT';

export class CsvReadError extends Error {
  override name = 'CsvReadError';
  constructor(readonly code: CsvFailCode, message: string) { super(message); }
}

export interface CsvRow { n: number; cells: Array<string | null> }
export interface CsvReadOptions {
  encoding: CsvEncoding;
  limits: { cells: number; readMs: number };
  signal?: AbortSignal;
  now?: () => number;
  /** 시험용 조각 크기(기본 64KiB) */
  chunkBytes?: number;
  /** 진행률(0 ~ 99, 읽은 바이트 비율) */
  onProgress?: (pct: number) => void;
}

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** 앞부분 바이트로 인코딩 판별 — BOM = utf8bom, 올바른 UTF-8(끝에서 잘린 글자는 허용) = utf8, 그 밖 = cp949 */
export function detectCsvEncoding(head: Buffer): CsvEncoding {
  if (head.subarray(0, 3).equals(BOM)) return 'utf8bom';
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
    return 'utf8';
  } catch {
    return 'cp949';
  }
}

const fail = (code: CsvFailCode, msg: string) => new CsvReadError(code, msg);
class RowHandlerError extends Error { constructor(readonly inner: unknown) { super('row handler'); } }

/** CSV를 행마다 흘려 읽는다 — onRow가 Promise면 끝날 때까지 다음 조각을 읽지 않는다 */
export async function streamCsvRows(file: string, o: CsvReadOptions, onRow: (r: CsvRow) => void | Promise<void>): Promise<{ rows: number; cells: number; ms: number }> {
  const now = o.now ?? Date.now;
  const t0 = now();
  const check = () => {
    if (o.signal?.aborted) throw fail('FILE_READ_TIMEOUT', '작업이 중단되었습니다');
    if (now() - t0 > o.limits.readMs) throw fail('FILE_READ_TIMEOUT', `처리 시간 ${o.limits.readMs}ms를 넘었습니다`);
  };
  let size = 0;
  try { size = fs.statSync(file).size; } catch { throw fail('FILE_UNREADABLE', '저장된 파일이 없습니다'); }
  const dec = new TextDecoder(o.encoding === 'cp949' ? 'euc-kr' : 'utf-8', { fatal: true, ignoreBOM: false });
  const decode = (b: Uint8Array, stream: boolean): string => {
    let s: string;
    try { s = dec.decode(b, { stream }); } catch { throw fail('CSV_ENCODING_BROKEN', `${o.encoding}로 읽을 수 없는 바이트가 있습니다`); }
    if (s.includes('�')) throw fail('CSV_ENCODING_BROKEN', '깨진 글자(대체 문자)가 있습니다');
    return s;
  };

  let rows = 0, cells = 0, line = 1, recStart = 1;
  let field = '', rec: Array<string | null> = [], inQ = false, quoteSeen = false, pendingQuote = false, lastCR = false;
  const ready: CsvRow[] = [];
  const endField = () => {
    const v = field === '' && !quoteSeen ? null : field;
    if (v !== null && v !== '') { cells += 1; if (cells > o.limits.cells) throw fail('FILE_TOO_MANY_CELLS', `셀 ${cells} — 상한 ${o.limits.cells}`); }
    rec.push(v === '' ? null : v);
    field = ''; quoteSeen = false;
  };
  const endRecord = () => {
    endField();
    if (rec.some((x) => x !== null)) {
      rows += 1;
      ready.push({ n: recStart, cells: rec });
    }
    rec = [];
  };
  const feed = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const ch = s[i]!;
      if (pendingQuote) {
        pendingQuote = false;
        if (ch === '"') { field += '"'; continue; }
        inQ = false;
      }
      if (inQ) {
        if (ch === '"') pendingQuote = true;
        else { field += ch; if (ch === '\n') line += 1; }
        continue;
      }
      if (ch === '\n') {
        if (!lastCR) { endRecord(); }
        lastCR = false;
        line += 1;
        recStart = line;
        continue;
      }
      if (lastCR) { lastCR = false; }
      if (ch === '\r') { endRecord(); lastCR = true; continue; }
      if (ch === ',') endField();
      else if (ch === '"' && field === '' && !quoteSeen) { inQ = true; quoteSeen = true; }
      else field += ch;
    }
  };

  const fd = await fs.promises.open(file, 'r').catch(() => { throw fail('FILE_UNREADABLE', '파일을 열 수 없습니다'); });
  try {
    const buf = Buffer.alloc(o.chunkBytes ?? 64 * 1024);
    let pos = 0, first = true;
    for (;;) {
      check();
      const { bytesRead } = await fd.read(buf, 0, buf.length, pos);
      if (!bytesRead) break;
      pos += bytesRead;
      let chunk = buf.subarray(0, bytesRead);
      if (first && o.encoding === 'utf8bom' && chunk.subarray(0, 3).equals(BOM)) chunk = chunk.subarray(3);
      first = false;
      feed(decode(chunk, true));
      o.onProgress?.(Math.min(99, Math.floor((pos / (size || 1)) * 100)));
      for (const r of ready.splice(0)) {
        try { await onRow(r); } catch (err) { throw new RowHandlerError(err); }
      }
    }
    feed(decode(new Uint8Array(0), false));
    if (pendingQuote) { pendingQuote = false; inQ = false; }
    if (inQ) throw fail('FILE_UNREADABLE', `${recStart}행의 따옴표가 닫히지 않았습니다`);
    if (field !== '' || quoteSeen || rec.length) endRecord();
    for (const r of ready.splice(0)) {
      try { await onRow(r); } catch (err) { throw new RowHandlerError(err); }
    }
    check();
    return { rows, cells, ms: now() - t0 };
  } catch (e) {
    if (e instanceof RowHandlerError) throw e.inner;
    if (e instanceof CsvReadError) throw e;
    throw fail('FILE_UNREADABLE', `CSV를 읽을 수 없습니다: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await fd.close().catch(() => {});
  }
}
