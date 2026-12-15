/**
 * 엄격한 CP949(windows-949 = WHATWG euc-kr) 디코더 — 의존성 · 큰 표 없이(T-P5-211 수정 1, TP5211-01 · C1 계약 §3).
 * Node(ICU)의 TextDecoder('euc-kr')는 KS X 1001(앞 · 뒤 0xA1 ~ 0xFE)만 알고 UHC 확장 글자(예: 똠 = 8C 63)를 C1 제어 글자로 넘긴다.
 * UHC 확장 영역은 KS X 1001에 없는 현대 한글 음절 8822자(U+AC00 ~ U+D7A3 11172자 − KS X 1001 2350자)를 유니코드 순서대로 놓은 것이라
 * 처음 한 번 계산해 채운다: 앞 0x81 ~ 0xA0 × 뒤(0x41 ~ 0x5A · 0x61 ~ 0x7A · 0x81 ~ 0xFE, 178칸) → 앞 0xA1 ~ 0xC6 × 뒤(0x41 ~ 0x5A · 0x61 ~ 0x7A · 0x81 ~ 0xA0, 84칸, C6은 52까지).
 * 그 밖의 두 바이트는 런타임 euc-kr 디코더가 아는 글자만(KS X 1001). 0x80 · 0xFF · 정의 없는 두 바이트 · 끝에 남은 앞 바이트 = 읽기 오류.
 * 같은 사본: packages/domain/src/dbcat.ts(dbcatDecode) · apps/worker/src/dbcat/cp949.ts — 바꾸면 함께(앱끼리 코드 공유가 없음, 동치 시험 dbcat-unit).
 */
const TD = (globalThis as unknown as { TextDecoder: new (label: string, opt: { fatal: boolean }) => { decode(b: Uint8Array): string } }).TextDecoder;
/** 뒤 바이트 칸 수(0x41 ~ 0xFE) — 표 위치 = (앞 − 0x81) × 190 + (뒤 − 0x41), WHATWG index-euc-kr 포인터와 같음 */
const W = 190;
let table: Uint16Array | undefined;
/** A2E6 → U+20AC · A2E7 → U+00AE · A2E8 → U+327E (표 위치, 코드) */
const ADDED: ReadonlyArray<readonly [number, number]> = [[(0xa2 - 0x81) * W + 0xe6 - 0x41, 0x20ac], [(0xa2 - 0x81) * W + 0xe7 - 0x41, 0xae], [(0xa2 - 0x81) * W + 0xe8 - 0x41, 0x327e]];

/** UHC 확장 한글 자리인가 */
const extSlot = (lead: number, tr: number): boolean =>
  (tr >= 0x41 && tr <= 0x5a) || (tr >= 0x61 && tr <= 0x7a) || (tr >= 0x81 && tr <= (lead <= 0xa0 ? 0xfe : 0xa0));

/** 두 바이트 → UTF-16 코드 단위 표(0 = 정의 없음). 처음 부를 때 한 번 만든다 */
export function cp949Table(): Uint16Array {
  if (table) return table;
  const t = new Uint16Array(126 * W);
  const dec = new TD('euc-kr', { fatal: false });
  for (let lead = 0x81; lead <= 0xfe; lead++) {
    for (let tr = 0x41; tr <= 0xfe; tr++) {
      const s = dec.decode(Uint8Array.of(lead, tr));
      const c = s.length === 1 ? s.charCodeAt(0) : 0;
      if (c >= 0xa0 && c !== 0xfffd) t[(lead - 0x81) * W + tr - 0x41] = c;
    }
  }
  // 나중에 더해진 기호(WHATWG index-euc-kr — € · ® · ㉾) — ICU 표에 없으면 채운다
  for (const [p, c] of ADDED) if (!t[p]) t[p] = c;
  // KS X 1001 한글 2350자(B0A1 ~ C8FE)에 없는 음절을 유니코드 순서대로 확장 자리에
  const ks = new Set<number>();
  for (let lead = 0xb0; lead <= 0xc8; lead++) for (let tr = 0xa1; tr <= 0xfe; tr++) ks.add(t[(lead - 0x81) * W + tr - 0x41]!);
  let u = 0xac00;
  for (let lead = 0x81; lead <= 0xc6 && u <= 0xd7a3; lead++) {
    for (let tr = 0x41; tr <= 0xfe && u <= 0xd7a3; tr++) {
      if (!extSlot(lead, tr)) continue;
      while (u <= 0xd7a3 && ks.has(u)) u++;
      if (u <= 0xd7a3) t[(lead - 0x81) * W + tr - 0x41] = u++;
    }
  }
  return (table = t);
}

/** 엄격한 CP949 디코딩 — 풀 수 없으면 Error */
export function cp949Decode(b: Uint8Array): string {
  const t = cp949Table();
  const out = new Uint16Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i]!;
    if (c < 0x80) { out[n++] = c; continue; }
    const tr = i + 1 < b.length ? b[i + 1]! : 0;
    const u = c >= 0x81 && c <= 0xfe && tr >= 0x41 && tr <= 0xfe ? t[(c - 0x81) * W + tr - 0x41]! : 0;
    if (!u) throw new Error(`cp949: ${i}`);
    out[n++] = u;
    i++;
  }
  let s = '';
  for (let i = 0; i < n; i += 8192) s += String.fromCharCode(...out.subarray(i, Math.min(n, i + 8192)));
  return s;
}

/** 조각으로 받는 바이트가 엄격한 CP949인가(스트림 검사 — 조각 경계의 앞 바이트를 이어 본다) */
export class Cp949Check {
  private lead = 0;
  ok = true;
  push(b: Uint8Array): void {
    if (!this.ok) return;
    const t = cp949Table();
    for (let i = 0; i < b.length; i++) {
      const c = b[i]!;
      if (this.lead) {
        if (c < 0x41 || c > 0xfe || !t[(this.lead - 0x81) * W + c - 0x41]) { this.ok = false; return; }
        this.lead = 0;
      } else if (c >= 0x80) {
        if (c === 0x80 || c === 0xff) { this.ok = false; return; }
        this.lead = c;
      }
    }
  }
  /** 끝 — 앞 바이트만 남았으면 실패 */
  end(): void { if (this.lead) this.ok = false; }
}
