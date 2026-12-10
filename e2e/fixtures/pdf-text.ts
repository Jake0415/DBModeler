// PDF 글자 추출(T-P3-504) — 새 의존성 없이 Chromium(Skia)이 만든 PDF에서 화면에 그린 글자를 되살린다.
// 방법: 개체(N 0 obj) 읽기 → 내용 스트림(FlateDecode)의 글자 연산(Tf · Tj · TJ) → 글꼴의 ToUnicode CMap으로 글자 코드 → 유니코드.
// Skia는 글꼴 자원 이름(/F4 …)을 문서 안에서 하나의 개체에만 쓴다 — 같은 이름이 다른 개체를 가리키면 추출을 믿을 수 없으므로 던진다.
// 글꼴에 없는 글자(빈 네모 = 글리프 0)나 ToUnicode에 없는 코드는 missing에 센다 — 한글 글꼴이 없으면 여기에 잡힌다.
import { inflateSync } from 'node:zlib';

interface Obj {
  dict: string;
  stream: Buffer | null;
}
interface Font {
  /** 코드 바이트 수 — Type0(한글) 2, 그 밖 1 */
  width: 1 | 2;
  map: Map<number, string>;
}
export interface PdfText {
  /** 글자 연산 차례로 이은 글(띄어쓰기는 PDF에 있는 것만) */
  text: string;
  /** 글리프 0 이거나 ToUnicode에 없는 글자 수 */
  missing: number;
  /** 그린 글자 코드 수 */
  glyphs: number;
}

function objectsOf(pdf: Buffer): Map<number, Obj> {
  const s = pdf.toString('latin1');
  const out = new Map<number, Obj>();
  const re = /(\d+) 0 obj\b/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const start = re.lastIndex;
    const end = s.indexOf('endobj', start);
    const st = s.indexOf('stream', start);
    if (st < 0 || st > end) {
      out.set(Number(m[1]), { dict: s.slice(start, end), stream: null });
      re.lastIndex = end;
      continue;
    }
    const dict = s.slice(start, st);
    const len = /\/Length (\d+)(?! 0 R)/.exec(dict);
    if (!len) throw new Error(`PDF 개체 ${m[1]}: 스트림 길이를 읽을 수 없습니다`);
    const from = st + 'stream'.length + (s[st + 6] === '\r' ? 2 : 1);
    const raw = pdf.subarray(from, from + Number(len[1]));
    out.set(Number(m[1]), { dict, stream: /\/FlateDecode/.test(dict) ? inflateSync(raw) : raw });
    re.lastIndex = from + Number(len[1]);
  }
  return out;
}

const utf16 = (hex: string): string => Buffer.from(hex.length % 4 ? hex.padStart(4, '0') : hex, 'hex').swap16().toString('utf16le');

function cmapOf(src: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const b of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const c of b[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(c[1]!, 16), utf16(c[2]!));
  for (const b of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const r of b[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
      const lo = parseInt(r[1]!, 16), hi = parseInt(r[2]!, 16);
      if (r[4] !== undefined) [...r[4].matchAll(/<([0-9a-fA-F]+)>/g)].forEach((x, i) => map.set(lo + i, utf16(x[1]!)));
      else {
        const base = utf16(r[3]!);
        const head = base.slice(0, -1), last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + c - lo));
      }
    }
  }
  return map;
}

/** (…) 문자열의 바이트 — \n \( \\ · 8진수 이스케이프 */
function literalBytes(v: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    if (v[i] !== '\\') {
      out.push(v.charCodeAt(i));
      continue;
    }
    const oct = /^[0-7]{1,3}/.exec(v.slice(i + 1));
    if (oct) {
      out.push(parseInt(oct[0], 8) & 255);
      i += oct[0].length;
      continue;
    }
    i++;
    const esc: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
    out.push(esc[v[i]!] ?? v.charCodeAt(i));
  }
  return out;
}

export function pdfText(pdf: Buffer): PdfText {
  if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('PDF가 아닙니다');
  const objs = objectsOf(pdf);
  // 글꼴 자원 이름 → 개체 번호
  const names = new Map<string, number>();
  const grab = (dict: string) => {
    for (const f of dict.matchAll(/\/Font\s*<<([^>]*)>>/g)) for (const n of f[1]!.matchAll(/\/(\w+)\s+(\d+) 0 R/g)) {
      const had = names.get(n[1]!);
      if (had !== undefined && had !== Number(n[2])) throw new Error(`글꼴 이름 ${n[1]}이(가) 두 개체를 가리킵니다`);
      names.set(n[1]!, Number(n[2]));
    }
  };
  for (const o of objs.values()) grab(o.dict);
  const fonts = new Map<string, Font>();
  for (const [name, id] of names) {
    const d = objs.get(id)?.dict ?? '';
    const tu = /\/ToUnicode (\d+) 0 R/.exec(d);
    fonts.set(name, { width: /\/Subtype\s*\/Type0/.test(d) ? 2 : 1, map: tu ? cmapOf(objs.get(Number(tu[1]))?.stream?.toString('latin1') ?? '') : new Map() });
  }
  const got: PdfText = { text: '', missing: 0, glyphs: 0 };
  for (const o of objs.values()) {
    const raw = o.stream && !/\/Subtype\s*\/Image|\/FontFile|\/Length1|\/CIDInit/.test(o.dict) ? o.stream.toString('latin1') : '';
    // /ActualText는 합자(ﬀ 등)의 대신 읽을 글이지 그린 글자가 아니다 — 세지 않는다(합자는 아래에서 풀어 쓴다)
    const src = raw.replace(/\/ActualText\s*(?:<[0-9a-fA-F]*>|\((?:\\[\s\S]|[^\\()])*\))/g, '');
    if (!/\bBT\b/.test(src)) continue;
    let font: Font | null = null;
    for (const t of src.matchAll(/\/(\w+)\s+[-\d.]+\s+Tf|<([0-9a-fA-F]*)>(?=[^<>]*?(?:Tj|TJ))|\(((?:\\[\s\S]|[^\\()])*)\)(?=[\s\S]*?(?:Tj|TJ))/g)) {
      if (t[1] !== undefined) {
        font = fonts.get(t[1]) ?? null;
        if (!font) throw new Error(`글꼴 ${t[1]}을(를) 찾을 수 없습니다`);
        continue;
      }
      const bytes = t[2] !== undefined ? [...Buffer.from(t[2], 'hex')] : literalBytes(t[3]!);
      if (!font) throw new Error('글꼴을 고르기 전에 글자가 있습니다');
      for (let i = 0; i < bytes.length; i += font.width) {
        const code = font.width === 2 ? bytes[i]! * 256 + bytes[i + 1]! : bytes[i]!;
        const ch = font.map.get(code);
        got.glyphs++;
        if (code === 0 || !ch || ch.includes('�')) got.missing++;
        else got.text += ch;
      }
    }
  }
  got.text = got.text.replace(/[ﬀ-ﬆ]/g, (c) => c.normalize('NFKC'));
  return got;
}
