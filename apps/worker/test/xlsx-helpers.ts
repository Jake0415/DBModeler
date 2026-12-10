// 시험 파일 만들기 도우미(T-P3-102) — 바이너리를 커밋하지 않고 시험 안에서 만든다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import ExcelJS from 'exceljs';

export function tmpDir(prefix = 'neodb-p3-'): { dir: string; file: (ext?: string) => string; clean: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  let k = 0;
  return { dir, file: (ext = '.xlsx') => path.join(dir, `f${++k}${ext}`), clean: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** exceljs로 쓴 통합 문서(시트 이름 → 행) */
export async function writeBook(f: string, sheets: Record<string, unknown[][]>): Promise<string> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) { const ws = wb.addWorksheet(name); for (const r of rows) ws.addRow(r); }
  await wb.xlsx.writeFile(f);
  return f;
}

/** 스트리밍으로 쓴 큰 통합 문서 — 행을 만들어 바로 내보낸다(10만 행 시험) */
export async function writeBigBook(f: string, sheet: string, header: unknown[], n: number, row: (i: number) => unknown[]): Promise<string> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: f, useSharedStrings: true });
  const ws = wb.addWorksheet(sheet);
  ws.addRow(header).commit();
  for (let i = 0; i < n; i++) ws.addRow(row(i)).commit();
  ws.commit();
  await wb.commit();
  return f;
}

/** 직접 만든 zip(압축 deflate) */
export function writeZip(f: string, entries: Array<{ name: string; data: Buffer | string }>): string {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  for (const e of entries) {
    const data = typeof e.data === 'string' ? Buffer.from(e.data) : e.data;
    const comp = zlib.deflateRawSync(data), name = Buffer.from(e.name);
    const crc = zlib.crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  fs.writeFileSync(f, Buffer.concat([...locals, cd, end]));
  return f;
}

/**
 * 네임스페이스 접두(x:) · 작은따옴표 속성으로 쓴 통합 문서(F-424) — 다른 도구(Open XML SDK 등)가 흔히 쓰는 모양.
 * rows = 셀 글자(인라인 문자열)
 */
export function writePrefixedBook(f: string, sheetName: string, rows: string[][]): string {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const col = (i: number) => String.fromCharCode(65 + i);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sheet = `<?xml version='1.0' encoding='UTF-8'?><x:worksheet xmlns:x='${NS}'><x:sheetData>${rows
    .map((r, ri) => `<x:row r='${ri + 1}'>${r.map((v, ci) => `<x:c r='${col(ci)}${ri + 1}' t='inlineStr'><x:is><x:t>${esc(v)}</x:t></x:is></x:c>`).join('')}</x:row>`)
    .join('')}</x:sheetData></x:worksheet>`;
  return writeZip(f, [
    { name: '[Content_Types].xml', data: `<?xml version='1.0'?><Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'/>` },
    { name: 'xl/workbook.xml', data: `<?xml version='1.0'?><x:workbook xmlns:x='${NS}' xmlns:rel='${RNS}'><x:sheets><x:sheet name='${sheetName}' sheetId='1' rel:id='rId7'/></x:sheets></x:workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version='1.0'?><pr:Relationships xmlns:pr='http://schemas.openxmlformats.org/package/2006/relationships'><pr:Relationship Id='rId7' Type='${RNS}/worksheet' Target='/xl/worksheets/sheet1.xml'/></pr:Relationships>` },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
  ]);
}
