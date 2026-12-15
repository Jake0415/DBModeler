/**
 * 올린 엑셀 원본을 화면에서 다시 읽어 쓰는 두 기능(목업 import-excel.html Z-10):
 * - [행 보기](464 ~ 465 data-rowv · data-rowd) — 문제 행의 채워진 칸을 ‘열 이름 값’으로 펼친다.
 * - [검사 결과 표시된 엑셀 내려받기](96 · 799 ~ 808 xi-errx) — 시트는 받은 그대로, 데이터 시트 끝에 ‘검사 결과’ 열(행마다 그 행의 문제),
 *   마지막에 ‘검사 요약’ 시트. 파일 이름은 ‘<원본>_검사결과.xlsx’(이미 붙어 있으면 겹쳐 붙이지 않음 — 065).
 * 서버는 원본 칸 값을 돌려주지 않는다 — 고른 파일(File)을 브라우저에서 읽는다. 웹에 엑셀 도구가 없어 가장 작은 xlsx 읽기 · 쓰기를 둔다:
 * ZIP 중앙 디렉터리 → 저장(0) · deflate(8, DecompressionStream) → workbook · rels · sharedStrings · styles · 시트 XML(DOMParser).
 * 값은 엑셀에 보이던 글자(숫자 서식 — numFmt, 목업 787 raw:false).
 * 상한(TP5010-01 · 02, 설계 §13.7 — 서버와 같은 MODEL_DEF_LIMITS): 파일 · 압축 해제(항목 · 누적, 청크마다) · 좌표(XFD1048576) · 셀 수.
 * 넘으면 그 자리에서 멈추고 XlsxLimitError — 행 보기 · 결과 파일 없이 둔다(내려받기는 이유 토스트). 칸은 채워진 것만 담는다(희소).
 */
import type { ImportIssue, ImportIssueLevel, SheetMapping } from '@neodb/api-client';
import { MODEL_DEF_HEADER_SPEC, MODEL_DEF_LIMITS } from '@neodb/domain';
import { colName, crc32 } from '../model-confirm/xlsxLite';
import { BUILTIN_FMT, formatNumber, general } from './numFmt';

/** 시트 한 장 — 행 번호(1부터) → (열 번호(0부터) → 값). 결과 열의 빈 문자열도 셀로 담는다. */
export interface RawSheet {
  name: string;
  rows: Map<number, Map<number, string>>;
}

/** 결과 시트 이름 — 다시 올리면 건너뛴다(@neodb/domain MODEL_DEF_SKIP_SHEETS) */
export const SUMMARY_SHEET = '검사 요약';
export const RESULT_HEAD = '검사 결과';

/** 엑셀 시트 끝 — 열 XFD(16384) · 행 1048576 */
export const MAX_COL = 16384;
export const MAX_ROW = 1048576;

/** 읽기 상한(기본 = 서버 MODEL_DEF_LIMITS) */
export interface ReadLimits {
  fileBytes: number;
  unzippedBytes: number;
  cells: number;
}
export const READ_LIMITS: ReadLimits = { fileBytes: MODEL_DEF_LIMITS.fileBytes, unzippedBytes: MODEL_DEF_LIMITS.unzippedBytes, cells: MODEL_DEF_LIMITS.cells };

/** 상한을 넘어 읽기를 멈춤(서버도 거부할 크기) */
export class XlsxLimitError extends Error {
  override name = 'XlsxLimitError';
}

const dec = new TextDecoder();
const enc = new TextEncoder();
const u16 = (b: Uint8Array, p: number) => b[p]! | (b[p + 1]! << 8);
const u32 = (b: Uint8Array, p: number) => (b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16) | (b[p + 3]! << 24)) >>> 0;
const aborted = () => new DOMException('읽기 취소', 'AbortError');

/** 남은 해제량(누적) */
export interface Budget {
  left: number;
  signal?: AbortSignal;
}

function take(budget: Budget, n: number): void {
  if (budget.signal?.aborted) throw aborted();
  budget.left -= n;
  if (budget.left < 0) throw new XlsxLimitError('압축 해제 크기 상한을 넘었습니다');
}

/** 압축 입력 공급 단위(TP5010-01) — Chromium은 한 번에 받은 입력의 해제 결과를 모아 돌려주므로 입력을 잘게 나눠야 청크 사이 검사가 의미 있다 */
export const INFLATE_CHUNK = 64 * 1024;

/** DEFLATE 저장 블록만 있으면 출력 길이를 할당 없이 안다. 나머지 형식은 최악의 확장률로 입력을 제한한다. */
function storedLength(data: Uint8Array): number | null {
  let size = 0;
  for (let p = 0; p + 5 <= data.length;) {
    const header = data[p]!;
    const len = u16(data, p + 1);
    if ((header & 6) !== 0 || (len ^ u16(data, p + 3)) !== 0xffff) return null;
    p += 5 + len;
    if (p > data.length) return null;
    size += len;
    if (header & 1) return p === data.length ? size : null;
  }
  return null;
}

/** 입력 쓰기와 그 출력을 함께 기다린다. 직전 쓰기의 대기 출력을 모두 검사한 뒤에만 다음 입력을 고른다. */
export async function inflate(data: Uint8Array, declared: number, budget: Budget): Promise<Uint8Array> {
  if (budget.signal?.aborted) throw aborted();
  const stored = storedLength(data);
  if (stored !== null && stored > Math.min(declared, budget.left)) throw new XlsxLimitError('압축 해제 크기 상한을 넘었습니다');
  const stream = new DecompressionStream('deflate-raw');
  const reader = stream.readable.getReader();
  const writer = stream.writable.getWriter();
  const parts: Uint8Array[] = [];
  let n = 0;
  let fed = 0;
  let next = reader.read();
  let writing: Promise<void> | undefined;
  let closing = false;
  try {
    for (;;) {
      if (budget.signal?.aborted) throw aborted();
      // 먼저 이미 나온 출력을 비운다. write가 진행 중이면 새 출력 또는 쓰기 완료까지 기다린다.
      const r = closing ? await next : await Promise.race([next, writing]);
      if (r !== undefined) {
        if (r.done) break;
        if (r.value.length > declared - n) throw new XlsxLimitError('ZIP 항목이 선언한 크기보다 큽니다');
        if (r.value.length > budget.left) throw new XlsxLimitError('압축 해제 크기 상한을 넘었습니다');
        n += r.value.length;
        budget.left -= r.value.length;
        parts.push(r.value);
        next = reader.read();
      } else if (writing) {
        writing = undefined;
      } else if (fed === data.length) {
        closing = true;
        writing = writer.close();
        // close와 마지막 read가 함께 거부될 수 있다. 아래에서 원래 오류를 전달한다.
        void writing.catch(() => undefined);
      } else {
        const left = Math.min(declared - n, budget.left);
        if (left <= 0) throw new XlsxLimitError('압축 해제 크기 상한을 넘었습니다');
        // 길이/거리 쌍은 최소 2비트로 최대 258바이트를 낸다. 끝에서는 최대 8바이트 단위로 진행한다.
        const chunk = stored === null ? Math.min(INFLATE_CHUNK, Math.max(8, Math.floor(left / (4 * 258)))) : INFLATE_CHUNK;
        // 종료 코드만 다음 입력에 남기면 정상 파일도 마지막 출력에서 예산이 0이 된다.
        // 짧은 꼬리는 앞 입력을 줄여 마지막 출력과 종료 코드를 함께 해제기에 보낸다.
        const end = fed + chunk >= data.length ? data.length : Math.min(fed + chunk, data.length - 8);
        writing = writer.write(data.subarray(fed, end) as Uint8Array<ArrayBuffer>);
        fed = end;
      }
    }
    await writing;
  } catch (e) {
    await Promise.allSettled([reader.cancel(), writer.abort(e), writing, next]);
    throw e;
  }
  if (parts.length === 1) return parts[0]!;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** ZIP 항목 이름 → 읽기 함수(필요한 항목만 푼다) */
function zipEntries(b: Uint8Array, budget: Budget, limits: ReadLimits): Map<string, () => Promise<Uint8Array>> {
  let e = -1;
  for (let p = b.length - 22; p >= Math.max(0, b.length - 22 - 0xffff); p--) {
    if (u32(b, p) === 0x06054b50) {
      e = p;
      break;
    }
  }
  if (e < 0) throw new Error('ZIP 아님');
  const count = u16(b, e + 10);
  let p = u32(b, e + 16);
  const out = new Map<string, () => Promise<Uint8Array>>();
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || u32(b, p) !== 0x02014b50) throw new Error('ZIP 중앙 디렉터리 손상');
    const method = u16(b, p + 10);
    const size = u32(b, p + 20);
    const full = u32(b, p + 24);
    const nlen = u16(b, p + 28);
    const skip = nlen + u16(b, p + 30) + u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    if (local + 30 > b.length) throw new Error('ZIP 항목 손상');
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    if (start + size > b.length) throw new Error('ZIP 항목 손상');
    const data = b.subarray(start, start + size);
    out.set(name, async () => {
      if (full > limits.unzippedBytes) throw new XlsxLimitError('압축 해제 크기 상한을 넘었습니다');
      if (method === 0) {
        take(budget, data.length);
        return data;
      }
      if (method === 8) return inflate(data, full, budget);
      throw new Error(`ZIP 압축 방식 ${method}`);
    });
    p += 46 + skip;
  }
  return out;
}

const xml = (s: string): Document => new DOMParser().parseFromString(s, 'application/xml');
const all = (n: Document | Element, local: string): Element[] => [...n.getElementsByTagNameNS('*', local)];
const kids = (n: Element, local: string): Element[] => [...n.children].filter((x) => x.localName === local);
const relId = (el: Element): string | null => {
  for (const a of [...el.attributes]) if (a.localName === 'id' && a.namespaceURI?.includes('relationships')) return a.value;
  return el.getAttribute('r:id');
};
/** 글자 묶음(t) — 윗주(rPh) 안의 글자는 뺀다 */
const textOf = (el: Element): string =>
  all(el, 't')
    .filter((t) => !t.parentElement || t.parentElement.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');

/** ‘B12’ → [12, 1](행은 1부터 · 열은 0부터). 엑셀 시트 밖(XFD · 1048576 너머)이면 Error */
export function cellRef(r: string): [number, number] | null {
  const m = /^([A-Z]{1,3})(\d{1,7})$/.exec(r);
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]!) c = c * 26 + (ch.charCodeAt(0) - 64);
  const row = Number(m[2]);
  if (c > MAX_COL || row < 1 || row > MAX_ROW) throw new Error(`시트 밖 주소 ${r}`);
  return [row, c - 1];
}

/** 칸 서식(styles.xml cellXfs 순서) → 숫자 서식 글자 */
function stylesOf(s: string | null): string[] {
  if (s === null) return [];
  const doc = xml(s);
  const custom = new Map<number, string>();
  for (const f of all(doc, 'numFmt')) custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '');
  const xfs = all(doc, 'cellXfs')[0];
  if (!xfs) return [];
  return kids(xfs, 'xf').map((x) => {
    const id = Number(x.getAttribute('numFmtId') ?? 0);
    return custom.get(id) ?? BUILTIN_FMT[id] ?? 'General';
  });
}

interface Book {
  shared: readonly string[];
  fmts: readonly string[];
  date1904: boolean;
  /** 남은 셀 수(통합 문서 전체) */
  cells: { left: number };
}

/** 칸 값 → 보이는 글자: 공유 문자열 · 인라인 · 참/거짓 · 숫자(서식) · 그 밖(오류 · 수식 문자열)은 글자 그대로 */
function valueOf(c: Element, book: Book): string {
  const t = c.getAttribute('t');
  const v = kids(c, 'v')[0]?.textContent ?? '';
  if (t === 's') return book.shared[Number(v)] ?? '';
  if (t === 'inlineStr') {
    const is = kids(c, 'is')[0];
    return is ? textOf(is) : '';
  }
  if (t === 'b') return v === '1' ? 'TRUE' : 'FALSE';
  if ((t === null || t === 'n') && v !== '') {
    const n = Number(v);
    if (!Number.isFinite(n)) return v;
    const s = c.getAttribute('s');
    const code = s === null ? 'General' : (book.fmts[Number(s)] ?? 'General');
    return code === 'General' ? general(n) : formatNumber(n, code, book.date1904);
  }
  return v;
}

function sheetRows(doc: Document, book: Book): Map<number, Map<number, string>> {
  const rows = new Map<number, Map<number, string>>();
  let ri = 0;
  for (const row of all(doc, 'row')) {
    const rAttr = row.getAttribute('r');
    ri = rAttr === null ? ri + 1 : Number(rAttr);
    if (!Number.isInteger(ri) || ri < 1 || ri > MAX_ROW) throw new Error(`시트 밖 행 ${rAttr ?? ri}`);
    let ci = -1;
    for (const c of kids(row, 'c')) {
      // TP5010-02 — 주소(r)가 실제로 없을 때만 앞 칸 다음 열. 명시된 주소가 형식에 안 맞으면 저장 전에 거부(읽기 실패 안내)
      const r = c.getAttribute('r');
      if (r === null) ci += 1;
      else {
        const ref = cellRef(r);
        if (!ref) throw new Error(`잘못된 칸 주소 ${r}`);
        ci = ref[1];
      }
      if (ci >= MAX_COL) throw new Error('시트 밖 열');
      const val = valueOf(c, book);
      if (val === '') continue;
      if (--book.cells.left < 0) throw new XlsxLimitError('셀 수 상한을 넘었습니다');
      let cells = rows.get(ri);
      if (!cells) rows.set(ri, (cells = new Map()));
      cells.set(ci, val);
    }
  }
  return rows;
}

export interface ReadOptions {
  limits?: Partial<ReadLimits>;
  /** 다른 파일을 고르면 취소 — 그 자리에서 멈춘다 */
  signal?: AbortSignal;
}

/** xlsx 바이트 → 시트(통합 문서 순서). 읽을 수 없으면 Error, 상한을 넘으면 XlsxLimitError, 취소면 AbortError */
export async function readXlsx(bytes: Uint8Array, opt: ReadOptions = {}): Promise<RawSheet[]> {
  const limits: ReadLimits = { ...READ_LIMITS, ...opt.limits };
  if (opt.signal?.aborted) throw aborted();
  if (bytes.length > limits.fileBytes) throw new XlsxLimitError('파일 크기 상한을 넘었습니다');
  const budget: Budget = { left: limits.unzippedBytes, signal: opt.signal };
  const z = zipEntries(bytes, budget, limits);
  const text = async (name: string): Promise<string | null> => {
    const f = z.get(name);
    return f ? dec.decode(await f()) : null;
  };
  const wb = await text('xl/workbook.xml');
  if (wb === null) throw new Error('통합 문서 없음');
  const rels = new Map<string, string>();
  const relXml = await text('xl/_rels/workbook.xml.rels');
  if (relXml !== null)
    for (const r of all(xml(relXml), 'Relationship')) {
      const tg = r.getAttribute('Target') ?? '';
      rels.set(r.getAttribute('Id') ?? '', tg.startsWith('/') ? tg.slice(1) : `xl/${tg}`);
    }
  const ssXml = await text('xl/sharedStrings.xml');
  const wbDoc = xml(wb);
  const pr = all(wbDoc, 'workbookPr')[0]?.getAttribute('date1904');
  const book: Book = {
    shared: ssXml === null ? [] : all(xml(ssXml), 'si').map(textOf),
    fmts: stylesOf(await text('xl/styles.xml')),
    date1904: pr === '1' || pr === 'true',
    cells: { left: limits.cells },
  };
  const out: RawSheet[] = [];
  for (const s of all(wbDoc, 'sheet')) {
    const id = relId(s);
    const path = (id && rels.get(id)) || null;
    const body = path ? await text(path) : null;
    if (opt.signal?.aborted) throw aborted();
    out.push({ name: s.getAttribute('name') ?? '', rows: body === null ? new Map() : sheetRows(xml(body), book) });
  }
  return out;
}

/** ‘<원본>_검사결과.xlsx’ — 이미 결과 파일이면 겹쳐 붙이지 않는다(065 · 목업 808) */
export const resultFileName = (file: string): string => `${file.replace(/\.xlsx$/i, '').replace(/_검사결과$/, '')}_검사결과.xlsx`;

const LV: Record<ImportIssueLevel, string> = { err: '오류', excluded: '오류', skip: '건너뜀', warn: '경고' };

/** 마지막 행 번호 · 가장 넓은 폭(열 수) */
const lastRow = (rows: ReadonlyMap<number, unknown>): number => Math.max(0, ...rows.keys());
const widthOf = (rows: ReadonlyMap<number, ReadonlyMap<number, string>>): number => {
  let w = 0;
  for (const r of rows.values()) for (const c of r.keys()) if (c + 1 > w) w = c + 1;
  return w;
};

/**
 * 결과 파일 시트(목업 800 ~ 806): 원래 시트 차례대로 값 그대로(앞 ‘검사 요약’은 버림). 데이터 시트(또는 1행에 문제가 있는 시트)는
 * 끝(가장 넓은 폭 다음 열)에 ‘검사 결과’ 열 — 1행은 머리글(1행 문제가 있으면 ‘ — ’ 뒤에), 마지막 행까지의 행은 ‘[구분] 열: 내용’을 ‘ / ’로.
 * 마지막에 ‘검사 요약’ 시트. 정상 행도 결과 열에 빈 문자열 셀을 쓴다.
 */
export function resultBook(raw: readonly RawSheet[], dataSheets: ReadonlySet<string>, issues: readonly ImportIssue[]): RawSheet[] {
  const by = new Map<string, string[]>();
  for (const x of issues) {
    const k = `${x.sheet}|${x.row}`;
    by.set(k, [...(by.get(k) ?? []), `[${LV[x.lv]}] ${x.col ? `${x.col}: ` : ''}${x.msg}`]);
  }
  const sheets: RawSheet[] = raw
    .filter((s) => s.name !== SUMMARY_SHEET)
    .map((s) => {
      const rows = new Map([...s.rows].map(([r, cells]) => [r, new Map(cells)]));
      const head = by.get(`${s.name}|1`);
      if (dataSheets.has(s.name) || head) {
        const w = widthOf(rows);
        if (w >= MAX_COL) throw new Error('결과 열을 붙일 자리가 없습니다');
        const put = (r: number, v: string) => {
          let cells = rows.get(r);
          if (!cells) rows.set(r, (cells = new Map()));
          cells.set(w, v);
        };
        put(1, `${RESULT_HEAD}${head ? ` — ${head.join(' / ')}` : ''}`);
        for (const [r, cells] of rows) if (r > 1) cells.set(w, '');
        const end = lastRow(rows);
        for (const x of issues) if (x.sheet === s.name && x.row >= 2 && x.row <= end) put(x.row, by.get(`${s.name}|${x.row}`)!.join(' / '));
      }
      return { name: s.name, rows };
    });
  const sum: string[][] = [['구분', '시트', '행', '열', '내용'], ...issues.map((x) => [LV[x.lv], x.sheet, String(x.row), x.col, x.msg])];
  sheets.push({ name: SUMMARY_SHEET, rows: new Map(sum.map((r, i) => [i + 1, new Map(r.map((v, c) => [c, v] as [number, string]).filter(([, v]) => v !== ''))])) });
  return sheets;
}

/* ---------- 결과 파일 쓰기 — 공유 문자열 + deflate(8) 압축(TP5010-03: 무압축이면 허용된 원본도 10MB를 넘어 065 재업로드가 막힌다) ---------- */

const esc = (s: string) =>
  s
    // XML 1.0에 쓸 수 없는 제어 문자는 뺀다
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const src = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(data);
      c.close();
    },
  });
  const buf = await new Response(src.pipeThrough(new CompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer();
  return new Uint8Array(buf);
}

const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

/** 시트들 → xlsx 바이트(공유 문자열 · deflate 압축 ZIP). 숫자 · 서식은 쓰지 않는다 — 보이던 글자를 그대로 글자 칸으로 */
export async function resultXlsx(sheets: readonly RawSheet[], opt: { unzippedBytes?: number } = {}): Promise<Uint8Array> {
  /** TP5010-03 — 항목별 비압축 바이트를 누적해 서버 해제 상한(읽기 쪽과 같은 상수)을 넘으면 그 항목을 압축하기 전에 멈춘다 */
  let unzipLeft = opt.unzippedBytes ?? MODEL_DEF_LIMITS.unzippedBytes;
  const sst = new Map<string, number>();
  let refs = 0;
  const idx = (v: string) => {
    refs++;
    let i = sst.get(v);
    if (i === undefined) sst.set(v, (i = sst.size));
    return i;
  };
  const sheetXml = (rows: ReadonlyMap<number, ReadonlyMap<number, string>>) => {
    const out: string[] = [];
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      const cells = rows.get(r)!;
      const cs = [...cells.keys()].sort((a, b) => a - b).map((c) => `<c r="${colName(c)}${r}" t="s"><v>${idx(cells.get(c)!)}</v></c>`);
      if (cs.length) out.push(`<row r="${r}">${cs.join('')}</row>`);
    }
    return `${X}<worksheet xmlns="${NS}"><sheetData>${out.join('')}</sheetData></worksheet>`;
  };
  const each = (f: (n: number, s: RawSheet) => string) => sheets.map((s, i) => f(i + 1, s)).join('');
  const bodies = sheets.map((s) => sheetXml(s.rows));
  const n = sheets.length;
  const files: Array<[string, string]> = [
    [
      '[Content_Types].xml',
      `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>${each((k) => `<Override PartName="/xl/worksheets/sheet${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)}</Types>`,
    ],
    [
      '_rels/.rels',
      `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `${X}<workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${each((k, s) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${k}" r:id="rId${k}"/>`)}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${each((k) => `<Relationship Id="rId${k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k}.xml"/>`)}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    ],
    ...bodies.map((b, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, b]),
    ['xl/sharedStrings.xml', `${X}<sst xmlns="${NS}" count="${refs}" uniqueCount="${sst.size}">${[...sst.keys()].map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`],
  ];
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let off = 0;
  for (const [name, text] of files) {
    const nb = enc.encode(name);
    const d = enc.encode(text);
    unzipLeft -= d.length;
    if (unzipLeft < 0) throw new XlsxLimitError('결과 파일의 압축 해제 크기 상한을 넘었습니다');
    const z = await deflate(d);
    const crc = crc32(d);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true); // UTF-8 이름
    lh.setUint16(8, 8, true); // deflate
    lh.setUint32(14, crc, true);
    lh.setUint32(18, z.length, true);
    lh.setUint32(22, d.length, true);
    lh.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(lh.buffer), nb, z);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 8, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, z.length, true);
    ch.setUint32(24, d.length, true);
    ch.setUint16(28, nb.length, true);
    ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nb);
    off += 30 + nb.length + z.length;
  }
  const csize = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, csize, true);
  end.setUint32(16, off, true);
  const chunks = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(chunks.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of chunks) {
    out.set(x, p);
    p += x.length;
  }
  return out;
}

/**
 * 결과 파일 만들기 — 실패 · 크기 초과는 이유(서버가 거부해 다시 올릴 수 없다 — 065):
 * big = 압축 후 10MB(목업 781) 넘음 · unzip = 압축 해제 크기 100MiB(설계 §13.7 — 읽기 쪽과 같은 MODEL_DEF_LIMITS) 넘음.
 */
export type ResultWhy = 'big' | 'unzip' | 'fail';
export type ResultOutcome = { ok: true; bytes: Uint8Array } | { ok: false; why: ResultWhy };
export async function makeResult(
  raw: readonly RawSheet[],
  dataSheets: ReadonlySet<string>,
  issues: readonly ImportIssue[],
  maxBytes: number = MODEL_DEF_LIMITS.fileBytes,
  maxUnzipped: number = MODEL_DEF_LIMITS.unzippedBytes,
): Promise<ResultOutcome> {
  let bytes: Uint8Array;
  try {
    bytes = await resultXlsx(resultBook(raw, dataSheets, issues), { unzippedBytes: maxUnzipped });
  } catch (e) {
    return { ok: false, why: e instanceof XlsxLimitError ? 'unzip' : 'fail' };
  }
  return bytes.length > maxBytes ? { ok: false, why: 'big' } : { ok: true, bytes };
}

/** 브라우저 내려받기 */
export function saveBytes(fileName: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * [행 보기] 값 — 그 시트 · 행(엑셀 행 번호, 머리글 다음부터)의 채워진 칸을 양식 열 순서로 ‘[열 이름, 값]’(목업 465 KEYS.filter(rr.v[k])).
 * 열은 서버가 읽은 머리글 매핑(SheetMapping — 자동 · 고른 연결)으로 찾는다. 데이터 행이 아니거나 채워진 칸이 없으면 null(버튼 없음).
 */
export function rowValues(raw: readonly RawSheet[], mapping: readonly SheetMapping[], sheet: string, row: number): Array<[string, string]> | null {
  const m = mapping.find((s) => s.sheet === sheet && s.data);
  const rs = raw.find((s) => s.name === sheet);
  if (!m || !rs || row < 2) return null;
  const cells = rs.rows.get(row);
  if (!cells) return null;
  const labels = MODEL_DEF_HEADER_SPEC.labels as Readonly<Record<string, string>>;
  const out: Array<[string, string]> = [];
  for (const k of MODEL_DEF_HEADER_SPEC.keys) {
    const c = m.columns.find((x) => x.key === k && (x.status === 'auto' || x.status === 'override'));
    const v = c ? (cells.get(c.index) ?? '').trim() : '';
    if (v) out.push([labels[k] ?? k, v]);
  }
  return out.length ? out : null;
}
