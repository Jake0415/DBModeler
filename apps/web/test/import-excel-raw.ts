/** 시험 도우미 — RawSheet(채워진 칸만) ↔ 표(1행부터, 빈 칸 '') · 엑셀이 쓰는 deflate(8) ZIP 만들기 */
import { deflateRawSync } from 'node:zlib';
import type { RawSheet } from '../src/pages/import-excel/resultFile';
import { crc32 } from '../src/pages/model-confirm/xlsxLite';

export const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** ZIP 항목 — 본문 · 선언할 해제 크기(기본 = 실제) */
export type ZipFile = [name: string, body: string | Uint8Array, declared?: number];

/** deflate(8) ZIP — 엑셀이 실제로 쓰는 압축 방식(xlsxLite는 저장(0)만 쓴다) */
export function deflateZip(files: readonly ZipFile[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const cen: Uint8Array[] = [];
  let off = 0;
  const le = (n: number, w: number) => Array.from({ length: w }, (_, i) => (n >>> (8 * i)) & 0xff);
  for (const [name, body, declared] of files) {
    const nb = [...enc.encode(name)];
    const raw = typeof body === 'string' ? enc.encode(body) : body;
    const z = deflateRawSync(raw);
    const head = [...le(20, 2), ...le(0x0800, 2), ...le(8, 2), ...le(0, 4), ...le(crc32(raw), 4), ...le(z.length, 4), ...le(declared ?? raw.length, 4), ...le(nb.length, 2), ...le(0, 2)];
    const lh = new Uint8Array([...le(0x04034b50, 4), ...head, ...nb]);
    chunks.push(lh, z);
    cen.push(new Uint8Array([...le(0x02014b50, 4), ...le(20, 2), ...head, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(off, 4), ...nb]));
    off += lh.length + z.length;
  }
  const csize = cen.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array([...le(0x06054b50, 4), ...le(0, 4), ...le(files.length, 2), ...le(files.length, 2), ...le(csize, 4), ...le(off, 4), ...le(0, 2)]);
  const all = [...chunks, ...cen, end];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of all) {
    out.set(x, p);
    p += x.length;
  }
  return out;
}

/** 시트 한 장짜리 통합 문서(시트 XML 본문 · 공유 문자열 · 서식 선택) */
export function bookZip(sheetData: string, opt: { shared?: string[]; styles?: string; workbookPr?: string; sheetBody?: string | Uint8Array; declared?: number } = {}): Uint8Array {
  const files: ZipFile[] = [
    ['xl/workbook.xml', `<workbook ${NS}>${opt.workbookPr ?? ''}<sheets><sheet name="테이블 설계" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', opt.sheetBody ?? `<worksheet ${NS}><sheetData>${sheetData}</sheetData></worksheet>`, opt.declared],
  ];
  if (opt.shared) files.push(['xl/sharedStrings.xml', `<sst ${NS}>${opt.shared.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`]);
  if (opt.styles) files.push(['xl/styles.xml', opt.styles]);
  return deflateZip(files);
}

/** ZIP 중앙 디렉터리의 항목별 압축 방식 */
export function zipMethods(b: Uint8Array): number[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(dv.getUint16(p + 10, true));
    p += 46 + dv.getUint16(p + 28, true) + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return out;
}

export const sheetOf = (name: string, aoa: readonly (readonly string[])[]): RawSheet => ({
  name,
  rows: new Map(
    aoa
      .map((r, i): [number, Map<number, string>] => [i + 1, new Map(r.map((v, c): [number, string] => [c, v]).filter(([, v]) => v !== ''))])
      .filter(([, m]) => m.size > 0),
  ),
});

/** 표로 — 행은 마지막 행까지(빈 행은 []), 칸은 그 행의 마지막 채워진 칸까지 */
export function dense(s: RawSheet): string[][] {
  const n = Math.max(0, ...s.rows.keys());
  return Array.from({ length: n }, (_, i) => {
    const cells = s.rows.get(i + 1);
    if (!cells) return [];
    const w = Math.max(0, ...cells.keys()) + 1;
    return Array.from({ length: w }, (_, c) => cells.get(c) ?? '');
  });
}

export const denseBook = (b: readonly RawSheet[]) => b.map((s) => ({ name: s.name, rows: dense(s) }));
