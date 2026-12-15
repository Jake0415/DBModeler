// CSV 데이터 행을 바이트로 세는 상태 기계(T-P5-203 수정 2 — TP5203-04 · 12).
// api apps/api/src/dbcat/dbcat-files.ts CsvRowCounter와 같은 사본(앱끼리 코드 공유가 없어 두 벌 — 바꾸면 함께. 같은 답은 api dbcat-unit 시험이 본다).
const TD = (globalThis as unknown as { TextDecoder: new (label: string, opt: { fatal: boolean }) => { decode(b: Uint8Array): string } }).TextDecoder;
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
  /** 줄 끝 판정(바이트가 없으면 공백) */
  blank(): boolean {
    const uBad = this.uBad || this.u.length > 0, kBad = this.kBad || this.k.length > 0;
    return uBad ? !kBad && this.kWs : this.uWs;
  }
}
const BOM = [0xef, 0xbb, 0xbf] as const;

/**
 * domain dbcatCsvRows(R-01) + dbcatParse 셈과 같다:
 * - 줄바꿈 = LF · CRLF · CR 단독(따옴표 칸 안이면 글자). 따옴표는 칸 첫 글자일 때만 묶음, 칸 중간 `"`는 글자, 묶음 안 `""`는 따옴표 하나.
 * - 맨 앞 UTF-8 BOM은 뗀다(R-12). 아무것도 없는 줄(칸 하나 · 따옴표 없음 · 빈 글)은 레코드가 아니다 — 머리는 그 뒤 첫 레코드.
 * - 머리 뒤 칸 하나뿐이고 따옴표 없고 trim하면 빈 줄은 데이터 행이 아니다(dbcatParse body 걸러 내기).
 * 바이트로 세도 되는 까닭: UTF-8 · CP949 모두 `"` · `,` · CR · LF는 한 바이트이고 다른 글자의 일부로 나오지 않는다.
 */
export class CsvRowCounter {
  /** 데이터 행 수(머리를 아직 못 봤으면 -1) */
  n = -1;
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

  private endRecord(): boolean {
    let counted = false;
    if (!this.empty) {
      if (this.n < 0) this.n = 0;
      else if (!(this.blank && this.bb.blank())) { this.n++; counted = true; }
    }
    this.start = true; this.empty = true; this.blank = true; this.bb.reset();
    return counted;
  }

  /** 조각 하나를 센다 — 머리 + rowsMax + 1번째 데이터 행이 끝난 곳(이 조각 안 바이트 위치)을 처음 한 번 돌려준다, 아니면 -1 */
  feed(b: Uint8Array): number {
    let cut = -1;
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
        if (this.endRecord() && !this.cutDone && this.n === this.rowsMax + 1) { cut = i + 1; this.cutDone = true; }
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
    return this.n;
  }
}
