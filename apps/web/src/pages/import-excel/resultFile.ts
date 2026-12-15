/**
 * 올린 엑셀 원본을 화면에서 다시 읽어 쓰는 두 기능(목업 import-excel.html Z-10):
 * - [행 보기](464 ~ 465 data-rowv · data-rowd) — 문제 행의 채워진 칸을 ‘열 이름 값’으로 펼친다.
 * - [검사 결과 표시된 엑셀 내려받기](96 · 799 ~ 808 xi-errx) — 시트는 받은 그대로, 데이터 시트 끝에 ‘검사 결과’ 열(행마다 그 행의 문제),
 *   마지막에 ‘검사 요약’ 시트. 파일 이름은 ‘<원본>_검사결과.xlsx’(이미 붙어 있으면 겹쳐 붙이지 않음 — 065).
 * 서버는 원본 칸 값을 돌려주지 않는다 — 고른 파일(File)을 브라우저에서 읽는다. 웹에 엑셀 도구가 없어 가장 작은 xlsx 읽기를 둔다:
 * ZIP 중앙 디렉터리 → 저장(0) · deflate(8, DecompressionStream) → workbook · rels · sharedStrings · 시트 XML(DOMParser). 값은 글자 그대로.
 * 쓰기는 model-confirm/xlsxLite(saveBook).
 */
import type { ImportIssue, ImportIssueLevel, SheetMapping } from '@neodb/api-client';
import { MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import type { XlsxSheet } from '../model-confirm/xlsxLite';

export interface RawSheet {
  name: string;
  /** 1행부터 — 빈 칸은 '' */
  rows: string[][];
}

/** 결과 시트 이름 — 다시 올리면 건너뛴다(@neodb/domain MODEL_DEF_SKIP_SHEETS) */
export const SUMMARY_SHEET = '검사 요약';
export const RESULT_HEAD = '검사 결과';

const dec = new TextDecoder();
const u16 = (b: Uint8Array, p: number) => b[p]! | (b[p + 1]! << 8);
const u32 = (b: Uint8Array, p: number) => (b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16) | (b[p + 3]! << 24)) >>> 0;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const src = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(data);
      c.close();
    },
  });
  const reader = src.pipeThrough(new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    parts.push(r.value);
    n += r.value.length;
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** ZIP 항목 이름 → 읽기 함수(필요한 항목만 푼다) */
function zipEntries(b: Uint8Array): Map<string, () => Promise<Uint8Array>> {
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
    if (u32(b, p) !== 0x02014b50) throw new Error('ZIP 중앙 디렉터리 손상');
    const method = u16(b, p + 10);
    const size = u32(b, p + 20);
    const nlen = u16(b, p + 28);
    const skip = nlen + u16(b, p + 30) + u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const data = b.subarray(start, start + size);
    out.set(name, () => (method === 0 ? Promise.resolve(data) : method === 8 ? inflate(data) : Promise.reject(new Error(`ZIP 압축 방식 ${method}`))));
    p += 46 + skip;
  }
  return out;
}

const xml = (s: string): Document => new DOMParser().parseFromString(s, 'application/xml');
const all = (n: Document | Element, local: string): Element[] => [...n.getElementsByTagNameNS('*', local)];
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

/** ‘B12’ → [11, 1](0부터 행 · 열) */
function cellRef(r: string): [number, number] | null {
  const m = /^([A-Z]+)(\d+)$/.exec(r);
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]!) c = c * 26 + (ch.charCodeAt(0) - 64);
  return [Number(m[2]) - 1, c - 1];
}

function sheetRows(doc: Document, shared: readonly string[]): string[][] {
  const rows: string[][] = [];
  let ri = -1;
  for (const row of all(doc, 'row')) {
    const rAttr = Number(row.getAttribute('r'));
    ri = rAttr > 0 ? rAttr - 1 : ri + 1;
    const cells: string[] = [];
    let ci = -1;
    for (const c of [...row.children].filter((x) => x.localName === 'c')) {
      const ref = cellRef(c.getAttribute('r') ?? '');
      ci = ref ? ref[1] : ci + 1;
      const t = c.getAttribute('t');
      const v = [...c.children].find((x) => x.localName === 'v')?.textContent ?? '';
      const is = [...c.children].find((x) => x.localName === 'is');
      const val = t === 's' ? (shared[Number(v)] ?? '') : t === 'inlineStr' ? (is ? textOf(is) : '') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
      while (cells.length < ci) cells.push('');
      cells[ci] = val;
    }
    while (rows.length < ri) rows.push([]);
    rows[ri] = cells;
  }
  return rows;
}

/** xlsx 바이트 → 시트(통합 문서 순서). 읽을 수 없으면 Error */
export async function readXlsx(bytes: Uint8Array): Promise<RawSheet[]> {
  const z = zipEntries(bytes);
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
  const shared = ssXml === null ? [] : all(xml(ssXml), 'si').map(textOf);
  const out: RawSheet[] = [];
  for (const s of all(xml(wb), 'sheet')) {
    const id = relId(s);
    const path = (id && rels.get(id)) || null;
    const body = path ? await text(path) : null;
    out.push({ name: s.getAttribute('name') ?? '', rows: body === null ? [] : sheetRows(xml(body), shared) });
  }
  return out;
}

/** ‘<원본>_검사결과.xlsx’ — 이미 결과 파일이면 겹쳐 붙이지 않는다(065 · 목업 808) */
export const resultFileName = (file: string): string => `${file.replace(/\.xlsx$/i, '').replace(/_검사결과$/, '')}_검사결과.xlsx`;

const LV: Record<ImportIssueLevel, string> = { err: '오류', excluded: '오류', skip: '건너뜀', warn: '경고' };

/**
 * 결과 파일 시트(목업 800 ~ 806): 원래 시트 차례대로 값 그대로(앞 ‘검사 요약’은 버림). 데이터 시트(또는 1행에 문제가 있는 시트)는 폭을 맞춘 뒤
 * 끝에 ‘검사 결과’ 열 — 1행은 머리글(1행 문제가 있으면 ‘ — ’ 뒤에), 그 밖의 행은 ‘[구분] 열: 내용’을 ‘ / ’로. 마지막에 ‘검사 요약’ 시트.
 */
export function resultBook(raw: readonly RawSheet[], dataSheets: ReadonlySet<string>, issues: readonly ImportIssue[]): XlsxSheet[] {
  const by = new Map<string, string[]>();
  for (const x of issues) {
    const k = `${x.sheet}|${x.row}`;
    by.set(k, [...(by.get(k) ?? []), `[${LV[x.lv]}] ${x.col ? `${x.col}: ` : ''}${x.msg}`]);
  }
  const sheets: XlsxSheet[] = raw
    .filter((s) => s.name !== SUMMARY_SHEET)
    .map((s) => {
      const rows = s.rows.map((r) => r.slice());
      const head = by.get(`${s.name}|1`);
      if (dataSheets.has(s.name) || head) {
        const w = Math.max(0, ...rows.map((r) => r.length));
        rows.forEach((r, i) => {
          while (r.length < w) r.push('');
          r.push(i === 0 ? `${RESULT_HEAD}${head ? ` — ${head.join(' / ')}` : ''}` : (by.get(`${s.name}|${i + 1}`) ?? []).join(' / '));
        });
      }
      return { name: s.name, rows };
    });
  sheets.push({ name: SUMMARY_SHEET, rows: [['구분', '시트', '행', '열', '내용'], ...issues.map((x) => [LV[x.lv], x.sheet, String(x.row), x.col, x.msg])] });
  return sheets;
}

/**
 * [행 보기] 값 — 그 시트 · 행(엑셀 행 번호, 머리글 다음부터)의 채워진 칸을 양식 열 순서로 ‘[열 이름, 값]’(목업 465 KEYS.filter(rr.v[k])).
 * 열은 서버가 읽은 머리글 매핑(SheetMapping — 자동 · 고른 연결)으로 찾는다. 데이터 행이 아니거나 채워진 칸이 없으면 null(버튼 없음).
 */
export function rowValues(raw: readonly RawSheet[], mapping: readonly SheetMapping[], sheet: string, row: number): Array<[string, string]> | null {
  const m = mapping.find((s) => s.sheet === sheet && s.data);
  const rs = raw.find((s) => s.name === sheet);
  if (!m || !rs || row < 2 || row > rs.rows.length) return null;
  const cells = rs.rows[row - 1] ?? [];
  const labels = MODEL_DEF_HEADER_SPEC.labels as Readonly<Record<string, string>>;
  const out: Array<[string, string]> = [];
  for (const k of MODEL_DEF_HEADER_SPEC.keys) {
    const c = m.columns.find((x) => x.key === k && (x.status === 'auto' || x.status === 'override'));
    const v = c ? (cells[c.index] ?? '').trim() : '';
    if (v) out.push([labels[k] ?? k, v]);
  }
  return out.length ? out : null;
}
