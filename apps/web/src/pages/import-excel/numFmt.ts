/**
 * 엑셀 숫자 서식 → 화면에 보이는 글자(TP5010-04 — 목업 787 sheet_to_json raw:false가 주는 값).
 * 원본의 숫자 칸은 값(v)만 담기므로, 서식(00000 · #,##0 · 0.00% · 날짜 …)을 입혀 엑셀에서 보이던 글자로 되돌린다.
 * 가장 흔한 모양만 다룬다 — 분수(?/?) · 조건부 구역([>100])처럼 다루지 않는 서식은 일반(General)으로.
 */

/** 기본 서식 번호(ECMA-376 18.8.30) — 표 밖 번호는 일반. 날짜 모양은 목업이 쓰는 SheetJS 표와 같다 */
export const BUILTIN_FMT: Readonly<Record<number, string>> = {
  0: 'General',
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  12: '# ?/?',
  13: '# ??/??',
  14: 'm/d/yy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'm/d/yy h:mm',
  37: '#,##0 ;(#,##0)',
  38: '#,##0 ;[Red](#,##0)',
  39: '#,##0.00;(#,##0.00)',
  40: '#,##0.00;[Red](#,##0.00)',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mmss.0',
  48: '##0.0E+0',
  49: '@',
};

/** 일반 — 유효 숫자 11자리(엑셀 칸 표시와 같은 자리) */
export function general(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  if (Number.isInteger(v) && Math.abs(v) < 1e11) return String(v);
  return String(Number(v.toPrecision(11)));
}

type Tok = { lit: string } | { ph: string };

/** ‘;’ 구역 나누기 — 따옴표 · 대괄호 · 역슬래시 안의 ‘;’는 글자 */
function sections(code: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]!;
    if (ch === '"') {
      const j = code.indexOf('"', i + 1);
      const end = j < 0 ? code.length : j;
      cur += code.slice(i, end + 1);
      i = end;
    } else if (ch === '\\' || ch === '_' || ch === '*') {
      cur += code.slice(i, i + 2);
      i++;
    } else if (ch === '[') {
      const j = code.indexOf(']', i);
      const end = j < 0 ? code.length : j;
      cur += code.slice(i, end + 1);
      i = end;
    } else if (ch === ';') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** 구역 → 글자(lit) · 자리(ph) 조각. [색] · [조건]은 버리고 [h] · [m] · [s](경과 시간)는 자리로 */
function tokens(sec: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < sec.length; i++) {
    const ch = sec[i]!;
    if (ch === '"') {
      const j = sec.indexOf('"', i + 1);
      const end = j < 0 ? sec.length : j;
      out.push({ lit: sec.slice(i + 1, end) });
      i = end;
    } else if (ch === '\\') {
      out.push({ lit: sec[i + 1] ?? '' });
      i++;
    } else if (ch === '_') {
      out.push({ lit: ' ' });
      i++;
    } else if (ch === '*') i++;
    else if (ch === '[') {
      const j = sec.indexOf(']', i);
      const end = j < 0 ? sec.length : j;
      const inner = sec.slice(i + 1, end).toLowerCase();
      // 경과 시간(TP5010-04) — ‘\u0001’ 표시를 붙여 시각(h · m · s)과 구분한다: [h] = 누적 시간, [m] = 누적 분, [s] = 누적 초
      if (/^(h+|m+|s+)$/.test(inner)) out.push({ ph: `\u0001${inner}` });
      i = end;
    } else out.push({ ph: ch });
  }
  return out;
}

const DIGIT = /^[0#?]$/;
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number, w: number) => String(n).padStart(w, '0');

function isDate(toks: readonly Tok[]): boolean {
  const s = toks.map((t) => ('ph' in t ? t.ph : '')).join('');
  if (/[ydhsYDHS]/.test(s)) return true;
  return /[mM]/.test(s) && !/[0#?]/.test(s);
}

/** 날짜 · 시각 — 1900 체계(1900-02-29 버그 포함) 또는 1904 체계 */
function formatDate(v: number, toks: readonly Tok[], date1904: boolean): string {
  let day = Math.floor(v);
  let secs = Math.round((v - day) * 86400);
  if (secs >= 86400) {
    day += 1;
    secs -= 86400;
  }
  if (!date1904 && day < 60) day += 1;
  const d = new Date((date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + day * 86400000);
  const Y = d.getUTCFullYear();
  const M = d.getUTCMonth();
  const D = d.getUTCDate();
  const W = d.getUTCDay();
  const h = Math.floor(secs / 3600);
  const mi = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  /** 경과 시간의 누적 초 */
  const total = Math.round(v * 86400);
  // 같은 글자 묶기 + AM/PM · A/P
  const flat = toks.map((t) => ('ph' in t ? t.ph : `\u0000${t.lit}\u0000`)).join('');
  type G = { k: string; n: number } | { lit: string };
  const gs: G[] = [];
  for (let i = 0; i < flat.length; ) {
    const ch = flat[i]!;
    if (ch === '\u0000') {
      const j = flat.indexOf('\u0000', i + 1);
      gs.push({ lit: flat.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    if (ch === '\u0001') {
      // 경과 시간 자리 — k = ‘eh’ · ‘em’ · ‘es’
      const lo = flat[i + 1]!.toLowerCase();
      let n = 1;
      while (flat[i + 1 + n]?.toLowerCase() === lo) n++;
      gs.push({ k: `e${lo}`, n });
      i += 1 + n;
      continue;
    }
    const up = flat.slice(i, i + 5).toUpperCase();
    if (up === 'AM/PM') {
      gs.push({ k: 'ampm', n: 5 });
      i += 5;
      continue;
    }
    if (up.startsWith('A/P')) {
      gs.push({ k: 'ap', n: 3 });
      i += 3;
      continue;
    }
    const lo = ch.toLowerCase();
    if ('ymdhs'.includes(lo)) {
      let n = 1;
      while (flat[i + n]?.toLowerCase() === lo) n++;
      gs.push({ k: lo, n });
      i += n;
      continue;
    }
    if (ch === '.' && flat[i + 1] === '0') {
      // 소수 초 — 버림(0으로)
      let n = 1;
      while (flat[i + n] === '0') n++;
      gs.push({ lit: `.${'0'.repeat(n - 1)}` });
      i += n;
      continue;
    }
    gs.push({ lit: ch });
    i++;
  }
  const h12 = gs.some((g) => 'k' in g && (g.k === 'ampm' || g.k === 'ap'));
  const keys = gs.map((g) => ('k' in g ? g.k : ''));
  return gs
    .map((g, i) => {
      if ('lit' in g) return g.lit;
      const { k, n } = g;
      if (k === 'y') return n <= 2 ? pad(Y % 100, 2) : String(Y);
      if (k === 'm') {
        // 앞 날짜 자리가 h거나 뒤 날짜 자리가 s면 분
        const prev = keys.slice(0, i).reverse().find((x) => x && x !== 'ampm' && x !== 'ap');
        const next = keys.slice(i + 1).find((x) => x && x !== 'ampm' && x !== 'ap');
        if (n <= 2 && (prev === 'h' || prev === 'eh' || next === 's' || next === 'es')) return n === 2 ? pad(mi, 2) : String(mi);
        if (n === 1) return String(M + 1);
        if (n === 2) return pad(M + 1, 2);
        if (n === 3) return MON[M]!.slice(0, 3);
        if (n === 5) return MON[M]![0]!;
        return MON[M]!;
      }
      if (k === 'd') return n === 1 ? String(D) : n === 2 ? pad(D, 2) : n === 3 ? DAY[W]!.slice(0, 3) : DAY[W]!;
      if (k === 'h') {
        const hh = h12 ? h % 12 || 12 : h;
        return n >= 2 ? pad(hh, 2) : String(hh);
      }
      if (k === 's') return n >= 2 ? pad(s, 2) : String(s);
      // 경과 시간 — 날짜를 넘겨도 누적(1.5일 → [h] 36 · [m] 2160 · [s] 129600)
      if (k === 'eh') return pad(Math.floor(total / 3600), n);
      if (k === 'em') return pad(Math.floor(total / 60), n);
      if (k === 'es') return pad(total, n);
      if (k === 'ampm') return h < 12 ? 'AM' : 'PM';
      return h < 12 ? 'A' : 'P';
    })
    .join('');
}

/** 숫자 자리(0 · # · ? · , · . · % · E) */
function formatNum(v: number, toks: readonly Tok[]): string {
  let x = v;
  for (const t of toks) if ('ph' in t && t.ph === '%') x *= 100;
  const lits = toks.map((t) => ('ph' in t ? (DIGIT.test(t.ph) || t.ph === '.' || t.ph === ',' ? null : t.ph) : t.lit));
  const eAt = toks.findIndex((t, i) => 'ph' in t && (t.ph === 'E' || t.ph === 'e') && 'ph' in (toks[i + 1] ?? {}) && /[+-]/.test((toks[i + 1] as { ph: string }).ph));
  if (eAt >= 0) {
    const mant = toks.slice(0, eAt);
    const dot = mant.findIndex((t) => 'ph' in t && t.ph === '.');
    const decN = dot < 0 ? 0 : mant.slice(dot + 1).filter((t) => 'ph' in t && DIGIT.test(t.ph)).length;
    const [m, e] = x.toExponential(decN).split('e') as [string, string];
    const expDigits = toks.slice(eAt + 2).filter((t) => 'ph' in t && DIGIT.test(t.ph)).length;
    const en = Number(e);
    const sign = (toks[eAt + 1] as { ph: string }).ph === '+' || en < 0 ? (en < 0 ? '-' : '+') : '';
    const firstD = toks.findIndex((t) => 'ph' in t && DIGIT.test(t.ph));
    const before = toks.slice(0, Math.max(0, firstD)).map((_, i) => lits[i] ?? '');
    return `${before.join('')}${m}E${sign}${pad(Math.abs(en), Math.max(1, expDigits))}`;
  }
  const digitIdx = toks.map((t, i) => ('ph' in t && DIGIT.test(t.ph) ? i : -1)).filter((i) => i >= 0);
  if (!digitIdx.length) return toks.map((_, i) => lits[i] ?? '').join('');
  const first = digitIdx[0]!;
  const last = digitIdx[digitIdx.length - 1]!;
  const dot = toks.findIndex((t, i) => i >= first && i <= last + 1 && 'ph' in t && t.ph === '.');
  const intEnd = dot < 0 ? last + 1 : dot; // 정수 구역 = [first, intEnd)
  // 마지막 정수 자리 바로 뒤의 ‘,’ = 1000으로 나누기 · 두 자리 사이의 ‘,’ = 천 단위
  let scale = 0;
  const lastInt = digitIdx.filter((i) => i < intEnd).pop() ?? first;
  for (let k = lastInt + 1; k < toks.length && 'ph' in toks[k]! && (toks[k] as { ph: string }).ph === ','; k++) scale++;
  const intToks = toks.slice(first, intEnd);
  const intDigits = intToks.filter((t) => 'ph' in t && DIGIT.test(t.ph));
  const thousands = intToks.some((t, i) => 'ph' in t && t.ph === ',' && intToks.slice(0, i).some((u) => 'ph' in u && DIGIT.test(u.ph)) && intToks.slice(i + 1).some((u) => 'ph' in u && DIGIT.test(u.ph)));
  x /= 1000 ** scale;
  const decToks = dot < 0 ? [] : toks.slice(dot + 1, last + 1).filter((t) => 'ph' in t && DIGIT.test(t.ph));
  const fixed = x.toFixed(Math.min(20, decToks.length));
  const [ip, dp = ''] = fixed.split('.') as [string, string?];
  // 소수 — 끝의 0은 #(버림) · ?(빈칸)이면 줄인다
  const dec = [...dp];
  for (let i = dec.length - 1; i >= 0 && dec[i] === '0'; i--) {
    const ph = (decToks[i] as { ph: string }).ph;
    if (ph === '0') break;
    dec[i] = ph === '?' ? ' ' : '';
  }
  // 정수 — 0 하나뿐이고 서식에 0 자리가 없으면 비운다(#.## → .5)
  let digits = ip === '0' && !intDigits.some((t) => (t as { ph: string }).ph === '0') ? '' : ip;
  let intOut = '';
  if (thousands) {
    const minZeros = intDigits.filter((t) => (t as { ph: string }).ph === '0').length;
    digits = digits.padStart(minZeros, '0');
    intOut = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + intToks.map((t) => ('lit' in t ? t.lit : '')).join('');
  } else {
    const parts: string[] = [];
    let rest = digits;
    const firstPh = intToks.findIndex((t) => 'ph' in t && DIGIT.test(t.ph));
    for (let i = intToks.length - 1; i >= 0; i--) {
      const t = intToks[i]!;
      if ('lit' in t) {
        parts.unshift(t.lit);
        continue;
      }
      if (!DIGIT.test(t.ph)) {
        if (t.ph !== ',') parts.unshift(t.ph);
        continue;
      }
      let ch = rest ? rest[rest.length - 1]! : t.ph === '0' ? '0' : t.ph === '?' ? ' ' : '';
      rest = rest.slice(0, -1);
      if (i === firstPh) {
        ch = rest + ch;
        rest = '';
      }
      parts.unshift(ch);
    }
    intOut = parts.join('');
  }
  const head = toks.slice(0, first).map((_, i) => lits[i] ?? '').join('');
  const tailFrom = last + 1;
  const decOut = dot < 0 ? '' : `.${dec.join('')}`;
  const tail = toks
    .slice(tailFrom)
    .map((t, i) => ('ph' in t && t.ph === ',' ? '' : (lits[tailFrom + i] ?? '')))
    .join('');
  return `${head}${intOut}${decOut}${tail}`;
}

/**
 * 숫자 값 + 서식 → 보이는 글자. 다룰 수 없는 서식(분수 등)은 일반.
 * 음수는 둘째 구역이 있으면 그 구역(부호 없이), 없으면 ‘-’ + 첫 구역. 0은 셋째 구역이 있으면 그 구역.
 */
export function formatNumber(v: number, code: string, date1904 = false): string {
  if (!Number.isFinite(v)) return String(v);
  const secs = sections(code);
  let sec = secs[0]!;
  let neg = false;
  let x = v;
  if (v < 0 && secs.length >= 2 && secs[1] !== '') {
    sec = secs[1]!;
    x = -v;
  } else if (v === 0 && secs.length >= 3 && secs[2] !== '') sec = secs[2]!;
  else if (v < 0) {
    neg = true;
    x = -v;
  }
  if (/\[[<>=]/.test(sec)) return general(v);
  const toks = tokens(sec);
  const phs = toks.map((t) => ('ph' in t ? t.ph : '')).join('');
  if (!phs.trim() && !toks.some((t) => 'lit' in t)) return general(v);
  if (/general/i.test(phs) || phs.includes('@')) return (neg ? '-' : '') + general(x);
  if (/\?\s*\/|\/\s*\?|\/\s*\d/.test(phs) && !isDate(toks)) return general(v);
  try {
    const out = isDate(toks) ? formatDate(v, toks, date1904) : formatNum(x, toks);
    return neg && !isDate(toks) && /[1-9]/.test(out) ? `-${out}` : out;
  } catch {
    return general(v);
  }
}
