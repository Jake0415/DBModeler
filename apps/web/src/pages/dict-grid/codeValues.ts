/**
 * 직접 등록 표의 코드값 행(T-P3-903 — 목업 dict-grid.html 172 ~ 196) 순수 함수: 값 표의 줄 ↔ 신청 값(DictCodeValueIn) · 줄 검사 · 붙여넣기.
 * 코드 행의 판정은 rules codeValueProblems(grid.ts codeProbs)가 하고, 여기 valProbs는 어느 칸인지 짚어 주는 화면 표시다.
 */
import type { CheckDictEntry, DictCodeValueIn } from '@neodb/domain';
import { DEFAULT_LOGICAL_TYPES } from '@neodb/domain';
import { codeSpecOf, codeValueFits, formatCodeLines, parseDomName, type CodeSpec } from '@neodb/rules';
import { specOf } from '../dictionary/request/codeForm';

/** 값 표 한 줄 — 순서는 쓴 글 그대로 */
export interface ValRow {
  rid: string;
  v: string;
  nm: string;
  ord: string;
  st: 'Y' | 'N';
}
export type ValField = 'v' | 'nm' | 'ord' | 'st';
export const VAL_COLS: ReadonlyArray<{ f: ValField; l: string; w: 'xs' | 'm'; mono?: boolean }> = [
  { f: 'v', l: '값', w: 'xs', mono: true },
  { f: 'nm', l: '이름', w: 'm' },
  { f: 'ord', l: '순서', w: 'xs', mono: true },
  { f: 'st', l: '사용', w: 'xs' },
];
export interface ValProb {
  f: ValField;
  lvl: 'block' | 'warn';
  msg: string;
}

const t = (s: unknown) => String(s ?? '').trim();
let seq = 0;
const vid = () => `v${Date.now().toString(36)}${(seq++).toString(36)}`;
export const vblank = (): ValRow => ({ rid: vid(), v: '', nm: '', ord: '', st: 'Y' });
export const vFilled = (x: ValRow) => !!(t(x.v) || t(x.nm));
export const filledCount = (L: readonly ValRow[] | undefined) => (L ?? []).filter(vFilled).length;

const isOrd = (s: string) => /^\d{1,9}$/.test(s);
/** 값 표 → 신청 값(빈 줄 제외). base = 고치기 전 목록 — 표에 없는 칸(상위 값 · 유효기간)을 같은 값의 행에서 지킨다 */
export function normVals(L: readonly ValRow[] | undefined, base: readonly DictCodeValueIn[] = []): DictCodeValueIn[] {
  const old = new Map(base.map((x) => [x.value, x]));
  return (L ?? []).filter(vFilled).map((x, i) => {
    const v = t(x.v);
    return { parentValue: null, ...old.get(v), value: v, meaning: t(x.nm), sort: (isOrd(t(x.ord)) && Number(t(x.ord))) || i + 1, status: x.st === 'N' ? 'retired' : 'active' };
  });
}
export const valRows = (L: ReadonlyArray<Pick<DictCodeValueIn, 'value' | 'meaning' | 'sort'> & { status?: string }>): ValRow[] =>
  L.map((x) => ({ rid: vid(), v: x.value, nm: x.meaning, ord: String(x.sort ?? ''), st: x.status === 'retired' ? 'N' : 'Y' }));
/** 값 목록의 글 — 순서 칸 차례로 한 줄에 하나(고치기의 전후 비교 · 바구니 변경 행의 ‘코드값’ 칸) */
export const valsText = (L: readonly ValRow[] | undefined) => formatCodeLines([...normVals(L)].sort((a, b) => a.sort - b.sort));

const TYPES = DEFAULT_LOGICAL_TYPES.filter((x) => x.status === '사용').map((x) => ({ ab: x.ab, n: x.name, arg: x.arg, active: true, scope: x.scope }));
/**
 * 도메인 이름(또는 ‘자체 규격 …’)의 규격 — 사전 값(dict — 타입 · 길이 · 허용값)을 알면 그것으로(서버 검사와 같게, T-P3-902).
 * 모르면 이름에서: 타입 약어가 V면 길이까지, N이면 숫자만, 그 밖은 꼭 맞게.
 */
export function specOfDom(dom: string, dict: readonly CheckDictEntry[] = []): CodeSpec | null {
  const own = specOf(dom);
  if (own) return codeSpecOf(own);
  const d = dict.find((x) => x.kind === 'domain' && x.name === dom && x.status === 'active');
  if (d?.dataType) return codeSpecOf({ dom, domain: d });
  const p = parseDomName(dom, TYPES);
  return codeSpecOf({ dom, domain: p ? { dataType: p.ab === 'V' ? 'VARCHAR' : p.ab === 'N' ? 'NUMERIC' : 'CHAR', length: Number(p.len) || null } : null });
}

/** 줄마다의 문제(행 rid → 칸 문제). 빈 줄은 보지 않는다. passed = 서버가 이 값들을 통과시켰다 — 화면이 읽어 둔 규격으로 다시 막지 않는다(F-1216) */
export function valProbs(L: readonly ValRow[], dom: string, dict?: readonly CheckDictEntry[], passed = false): Map<string, ValProb[]> {
  const out = new Map<string, ValProb[]>();
  const rows = L.filter(vFilled);
  const spec = dom && !passed ? specOfDom(dom, dict) : null;
  const cnt = new Map<string, number>();
  for (const x of rows) if (t(x.v)) cnt.set(t(x.v), (cnt.get(t(x.v)) ?? 0) + 1);
  for (const x of rows) {
    const ps: ValProb[] = [];
    const v = t(x.v);
    if (!v) ps.push({ f: 'v', lvl: 'block', msg: '값이 비어 있음' });
    else {
      if (cnt.get(v)! > 1) ps.push({ f: 'v', lvl: 'block', msg: `값 ${v} 중복` });
      if (spec && !codeValueFits(v, spec)) {
        const how = spec.fit === 'exact' ? `길이 ${spec.length}자와 다름` : spec.fit === 'max' ? `길이 ${spec.length}자를 넘음` : `숫자 ${spec.length}자리에 맞지 않음`;
        ps.push({ f: 'v', lvl: 'block', msg: `${spec.label} ${how}(${[...v].length}자)` });
      }
      if (spec?.allowed && !spec.allowed.includes(v)) ps.push({ f: 'v', lvl: 'block', msg: `${spec.label} 허용값에 없음` });
    }
    if (!t(x.nm)) ps.push({ f: 'nm', lvl: 'block', msg: '이름이 비어 있음' });
    if (t(x.ord) && !isOrd(t(x.ord))) ps.push({ f: 'ord', lvl: 'warn', msg: '순서는 숫자로' });
    if (ps.length) out.set(x.rid, ps);
  }
  return out;
}

const NO = /^(n|미사용|0|false|아니오)$/i;
/** 붙여넣기 — row행 col칸부터 채운다(모자라면 줄을 더한다). n = 붙인 줄 수 */
export function pasteVals(L: readonly ValRow[], row: number, col: number, text: string): { vals: ValRow[]; n: number } {
  const vals = L.map((x) => ({ ...x }));
  const lines = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n');
  lines.forEach((line, i) => {
    const x = (vals[row + i] ??= vblank());
    line.split('\t').forEach((raw, j) => {
      const c = VAL_COLS[col + j];
      if (!c) return;
      if (c.f === 'st') x.st = NO.test(t(raw)) ? 'N' : 'Y';
      else x[c.f] = t(raw);
    });
  });
  return { vals, n: lines.length };
}
