/**
 * ‘정의 · 설명 한 번에 입력’ 표의 순수 부분(목업 model.html defTable 1403 ~ 1455줄 — BH-model-485 ~ 488).
 * 붙여 넣기 · 올린 파일을 한 해석기(csvRows)로 읽고, 한 열은 칸 위치대로(fillColumn) · 세 열(엔터티 · 속성 · 정의)은 이름으로(matchRows) 채운다.
 */
import type { ModelCheckItems } from './modelCheckPort';

/** 표의 한 줄 — ai null = 엔터티 정의 */
export interface DefTarget {
  e: string;
  ai: string | null;
}
/** v = 적은 값 · was = 사용자가 본 값(창을 연 때 · 파일을 올린 때) — 저장 직전 지금 값과 다르면 덮지 않는다 */
export type DefValue = DefTarget & { v: string; was: string };

/** 엑셀이 UTF-8로 열게 하는 표식 */
const BOM = String.fromCharCode(0xfeff);
const csvCell =(v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** 정의 칸은 한 줄 — 줄바꿈만 공백으로 */
export const oneLine = (v: string): string => v.replace(/\r\n|\r|\n/g, ' ');

/** CSV · 엑셀 붙여 넣기 해석 — 셀 시작의 따옴표만 인용(가운데 12"는 글자 그대로). keepEmpty = 빈 줄도 행으로(칸 위치 유지) */
export function csvRows(text: string, sepIn?: string, keepEmpty = false): string[][] {
  const t = (text.startsWith(BOM) ? text.slice(1) : text).replace(/\r\n?/g, '\n');
  const sep = sepIn ?? (t.split('\n')[0]!.includes('\t') ? '\t' : ',');
  const out: string[][] = [];
  let row: string[] = [], cur = '', quoted = false, start = true;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (t[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
      continue;
    }
    if (ch === '"' && start) {
      quoted = true;
      start = false;
    } else if (ch === sep) {
      row.push(cur);
      cur = '';
      start = true;
    } else if (ch === '\n') {
      row.push(cur);
      out.push(row);
      row = [];
      cur = '';
      start = true;
    } else {
      cur += ch;
      start = false;
    }
  }
  if (cur || row.length || quoted) {
    row.push(cur);
    out.push(row);
  }
  return keepEmpty ? out : out.filter((r) => r.some((x) => x.trim()));
}

export const NL_MSG = (n: number) => `정의 칸은 한 줄입니다 — 줄바꿈 ${n}건은 공백으로 바꿨습니다`;
const nlNote = (n: number) => (n ? ` · 줄바꿈 ${n}건은 공백으로 바꿨습니다` : '');

/** 한 열 붙여 넣기 — 붙인 칸(at)부터 아래로. 빈 줄은 그 칸을 그대로 둔다. nl = 줄바꿈을 바꾼 수 */
export function fillColumn(values: readonly string[], at: number, rows: readonly string[][]): { values: string[]; msg: string; nl: number } {
  const next = [...values];
  let n = 0, blank = 0, over = 0, nl = 0;
  rows.forEach((r, j) => {
    const raw = r[r.length - 1] ?? '', v = oneLine(raw).trim(), i = at + j;
    if (/\n/.test(raw.trim())) nl++;
    if (i >= next.length) {
      if (v) over++;
    } else if (!v) blank++;
    else {
      next[i] = v;
      n++;
    }
  });
  return { values: next, nl, msg: `붙여 넣은 ${rows.length}줄 중 ${n}칸을 채웠습니다${blank ? ` · 빈 줄 ${blank}개는 그 칸을 그대로 두었습니다` : ''}${over ? ` · ${over}줄은 칸이 모자라 버렸습니다` : ''}${nlNote(nl)}` };
}

/**
 * 세 열(엔터티명 · 속성명 · 정의)을 이름으로 짝짓는다 — 없는 이름 · 겹치는 이름 · 두 번 적힌 행은 추측하지 않고 ‘못 찾은 행’.
 * values = 표 안 칸(줄 번호 → 값), extra = 표에 없는 대상(저장 때 함께 반영)
 */
export function matchRows(rows: readonly string[][], items: ModelCheckItems, L: readonly DefTarget[], from = '올린 파일에서'): { values: Record<number, string>; extra: DefValue[]; msg: string; nl: number } {
  const cell = (r: readonly string[], j: number) => (r[j] ?? '').trim();
  const isHead = (r: readonly string[]) => cell(r, 0) === '엔터티명' && cell(r, 1) === '속성명' && cell(r, 2) === '정의';
  const key = (r: readonly string[]) => `${cell(r, 0)}\u0001${cell(r, 1)}`;
  const body = rows.filter((r, i) => !(i === 0 && isHead(r)));
  const cnt = new Map<string, number>();
  for (const r of body) if (cell(r, 0) || cell(r, 1)) cnt.set(key(r), (cnt.get(key(r)) ?? 0) + 1);
  const values: Record<number, string> = {};
  const extra: DefValue[] = [];
  const miss: string[] = [];
  let hit = 0, nl = 0;
  body.forEach((r, ri) => {
    const en = cell(r, 0), an = cell(r, 1), raw = cell(r, 2), v = oneLine(raw);
    if ((en || an) && cnt.get(key(r))! > 1) return void miss.push(`${an ? `${en}.${an}` : en}(입력 중복)`);
    if (!v) return;
    if (/\n/.test(raw)) nl++;
    const es = items.entities.filter((e) => !e.ref && e.name === en), e = es.length === 1 ? es[0]! : null;
    const as = e && an ? e.attrs.filter((a) => a.name === an) : [], a = as.length === 1 ? as[0]! : null;
    if (!e || (an && !a)) {
      const who = an ? `${en}.${an}` : en || `(${ri + 1}행)`;
      return void miss.push(es.length > 1 || as.length > 1 ? `${who}(이름 겹침)` : who);
    }
    const ai = a?.id ?? null, i = L.findIndex((x) => x.e === e.id && x.ai === ai);
    if (i >= 0) values[i] = v;
    else if (v !== (a ?? e).desc) extra.push({ e: e.id, ai, v, was: (a ?? e).desc });
    hit++;
  });
  const msg = `${from} 정의 ${hit}건을 읽었습니다${extra.length ? `(목록 밖 ${extra.length}건 포함)` : ''}${miss.length ? ` · 못 찾은 행 ${miss.length}건: ${miss.slice(0, 5).join(', ')}${miss.length > 5 ? ' …' : ''}` : ''}${nlNote(nl)} — [저장]하면 반영됩니다`;
  return { values, extra, msg, nl };
}

/** [정의 채울 엑셀 받기] — 이 영역의 모든 엔터티 · 속성(참조 제외) */
export function defCsv(items: ModelCheckItems): { text: string; rows: number } {
  const all = items.entities.filter((e) => !e.ref).flatMap((e) => [[e.name, '', e.desc], ...e.attrs.map((a) => [e.name, a.name, a.desc])]);
  return { rows: all.length, text: `${BOM}${[['엔터티명', '속성명', '정의'], ...all].map((r) => r.map(csvCell).join(',')).join('\r\n')}` };
}
