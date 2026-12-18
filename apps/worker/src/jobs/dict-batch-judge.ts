// 사전 엑셀 일괄 판정 — worker 쪽 순수 계산(T-P3-102). 판정 규칙은 @neodb/rules classifyDictRow 하나(여기서 규칙을 다시 만들지 않는다).
// 여기는 10만 행을 흘려 판정하는 데 필요한 것만:
//  ① 사전 색인(DictIndex) — rules checkItem · decomposeName은 ctx.dict 전체를 행마다 훑고(find · filter · 단어 Map · 길이 정렬) 10만 행이면 사전 × 행이 된다.
//     행마다 그 행 판정에 쓰일 수 있는 항목만 원래 순서대로 골라 넘긴다(이름 · 약어 · 약어 앞 3 ~ 4자 · 금칙어 · 이름 안 단어 · 도메인 이름 · ID).
//     rules가 보는 조건(같은 이름 · 같은 약어 · 비슷한 약어 · 금칙어 · 분해 단어 · 아는 도메인 · 짝짓기)을 모두 덮어 결과가 같다 — 시험이 전체 사전 판정과 비교한다.
//  ② 흘려 판정(DictJudgeStream) — classifyDictRows와 같은 파일 안 겹침(같은 ID 두 행 X-DUPID · 같은 이름 X-NAMEDUP · 같은 코드값 CV-DUP) · 빠진 항목,
//     단 행 배열 전체를 받지 않고 한 행씩(같은 ID 두 행은 1차 읽기에서 모은 ID 색인으로 — 처음 두 행만).
//  ③ 숨김 열(07 E1) — 서명(HMAC-SHA256, dictRowSigBody)이 맞을 때만 항목 ID · 버전을 믿는다.
//  ④ 파일 규칙 X-ZERO(엑셀이 앞자리 0을 지운 흔적) — 읽기에서 fileRule로.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DICT_ROW_FIELDS, dictRowSigBody, type CheckDictEntry, type CheckPolicy } from '@neodb/domain';
import {
  abbrAfterEdit, classifyDictRow, DICT_BATCH_CMP_R, dictAbbrMark, dictNameKept, dictRowNewItem, domainNameOf, domainNamePrefix, pairDictRow, resumeMerged, type DictBatchCtx, type DictBatchKindR, type DictCodeMeta, type DictRowCurrent, type DictRowInput,
  type DictRowJudgement, type DictRowValuesR,
} from '@neodb/rules';

/* ---------- ① 사전 색인 ---------- */

const push = (m: Map<string, number[]>, k: string, i: number) => { const a = m.get(k); if (a) a.push(i); else m.set(k, [i]); };

export class DictIndex {
  readonly entries: readonly CheckDictEntry[];
  private readonly byId = new Map<string, number[]>();
  private readonly byName = new Map<string, number[]>();
  private readonly wordAbbr = new Map<string, number[]>();
  /** 단어 약어 앞 4자(짧으면 전체) — rules 비슷한 약어 ‘abbr.startsWith(x.abbr.slice(0, 4))’ */
  private readonly wordHead = new Map<string, number[]>();
  /** 약어 길이 3 이상 단어의 앞 3자 · 4 이상의 앞 4자 — ‘x.abbr.startsWith(abbr.slice(0, 4))’ */
  private readonly wordPre3 = new Map<string, number[]>();
  private readonly wordPre4 = new Map<string, number[]>();
  private readonly forbid = new Map<string, number[]>();
  private readonly wordNames = new Set<string>();
  private maxWordLen = 0;

  /** pol = 검수 기준(도메인 이름의 소수점 기호 — 없으면 쉼표) */
  constructor(entries: readonly CheckDictEntry[], readonly pol?: CheckPolicy) {
    this.entries = entries;
    entries.forEach((x, i) => {
      push(this.byId, x.id, i);
      push(this.byName, x.name, i);
      if (x.kind !== 'word') return;
      this.wordNames.add(x.name);
      this.maxWordLen = Math.max(this.maxWordLen, x.name.length);
      push(this.wordAbbr, x.abbr, i);
      push(this.wordHead, x.abbr.slice(0, 4), i);
      if (x.abbr.length >= 3) push(this.wordPre3, x.abbr.slice(0, 3), i);
      if (x.abbr.length >= 4) push(this.wordPre4, x.abbr.slice(0, 4), i);
      for (const f of x.forbid ?? []) push(this.forbid, f, i);
    });
  }

  /** 짝짓기 후보(rules pairDictRow 입력) — 항목 ID 또는 짝 이름이 같은 항목 */
  pairCands(itemId: string | null | undefined, pairName: string): CheckDictEntry[] {
    const s = new Set<number>();
    if (itemId) for (const i of this.byId.get(itemId) ?? []) s.add(i);
    else for (const i of this.byName.get(pairName) ?? []) s.add(i);
    return this.pick(s);
  }

  /**
   * 행 하나 판정에 쓰일 수 있는 항목(원래 순서) — rules checkItem(같은 이름 · 금칙어 · 약어 중복 · 비슷한 약어 · 형식단어 · 아는 도메인) ·
   * decomposeName / decomposeCandidates(이름 안의 단어) · classifyDictRow(짝지은 항목 = self)가 보는 범위.
   */
  rowDict(kind: DictBatchKindR, v: DictRowValuesR | readonly DictRowValuesR[], selfId: string | null): CheckDictEntry[] {
    const s = new Set<number>();
    for (const one of Array.isArray(v) ? v : [v]) this.collect(kind, one as DictRowValuesR, selfId, s);
    return this.pick(s);
  }

  private collect(kind: DictBatchKindR, v: DictRowValuesR, selfId: string | null, s: Set<number>): void {
    const add = (xs: readonly number[] | undefined) => { if (xs) for (const i of xs) s.add(i); };
    const names = kind === 'domain' ? domainNames(v, this.pol) : [(v.name ?? '').trim()];
    const name = names[0]!;
    if (selfId) add(this.byId.get(selfId));
    for (const n of names) {
      add(this.byName.get(n));
      add(this.forbid.get(n));
    }
    // 도메인 영문약어명 = 분류(도메인 그룹) 단어 약어 + _{타입}{길이}(rules classifyDictRow — F-1351 · BH-excel-import-075, D-131 ①)
    if (kind === 'domain') add(this.byName.get((v.dg ?? '').trim()));
    // 적힌 도메인명이 계산 값과 다르면 약어는 그 이름의 분류 단어로 짓는다(TP4002c-01 — rules domainNamePrefix)
    if (kind === 'domain') add(this.byName.get(domainNamePrefix((v.name ?? '').trim(), v, this.pol)));
    if (kind === 'word') {
      const abbr = (v.abbr ?? '').trim();
      add(this.wordAbbr.get(abbr));
      if (abbr.length >= 3) add((abbr.length >= 4 ? this.wordPre4 : this.wordPre3).get(abbr.slice(0, 4)));
      for (let k = 0; k <= Math.min(4, abbr.length); k++) add(this.wordHead.get(abbr.slice(0, k)));
    }
    if (kind === 'term') {
      // 이름 안에 든 모든 단어(분해 · 후보 · 형식단어 · 끝 단어 분류) — 가장 긴 단어 길이까지만 잘라 본다
      for (let i = 0; i < name.length; i++)
        for (let j = i + 1; j <= Math.min(name.length, i + this.maxWordLen); j++) {
          const w = name.slice(i, j);
          if (this.wordNames.has(w)) add(this.byName.get(w));
        }
      add(this.byName.get((v.dom ?? '').trim()));
    }
  }

  private pick(s: Set<number>): CheckDictEntry[] {
    return [...s].sort((a, b) => a - b).map((i) => this.entries[i]!);
  }
}

/**
 * 행 판정 입력 → 좁힌 사전(TP3102-01). rules classifyDictRow는 3방향 병합(threeWay)으로 칸마다 파일 · 지금 · 기준본 값 중 하나를 고른 뒤 검사한다 —
 * 색인 후보는 칸마다 따로 고르므로(이름 · 약어 · 도메인) 세 값의 후보를 합치면 어떤 병합 결과든 덮는다.
 */
export function rowDictFor(idx: DictIndex, x: DictRowInput): CheckDictEntry[] {
  return idx.rowDict(x.kind, x.cur ? [x.values, x.cur.values, ...(x.base ? [x.base] : [])] : x.values, x.cur?.id ?? null);
}

/** 짝짓기 이름(rules pairDictRow와 같은 칸) */
export const pairNameOf = (kind: DictBatchKindR, v: DictRowValuesR, pol?: CheckPolicy): string =>
  ((kind === 'code' ? v.grp : kind === 'domain' ? v.name || domainNameOf(v, pol) : v.name) ?? '').trim();

/** 도메인 이름 후보 — 정책의 소수점 기호로 만든 이름, 다르면 쉼표로 만든 이름도(이미 있는 항목은 옛 기호 이름일 수 있다) */
function domainNames(v: DictRowValuesR, pol: CheckPolicy | undefined): string[] {
  return [...new Set([domainNameOf(v, pol).trim(), domainNameOf(v).trim()])];
}

/** 행의 도메인 이름 — rules classifyDictRow(rowDomainName)가 정하는 이름과 같다: 이미 있는 항목이 허용 소수점 기호(',' · '_') 중 하나로 만든 같은 이름이면 그대로(F-1140 · TP6G6B67-01) */
function keptDomainName(x: DictRowInput, pol: CheckPolicy | undefined): string {
  const cur = x.cur?.values.name;
  const kept = cur !== undefined && ([',', '_'] as const).some((s) => cur === domainNameOf(x.values, { naming: { scaleSep: s } as CheckPolicy['naming'] }));
  return kept ? cur : domainNameOf(x.values, pol);
}

/** 짝짓기 — 색인으로 후보를 좁혀 rules pairDictRow(같은 결과) */
export function pairWithIndex(idx: DictIndex, kind: DictBatchKindR, itemId: string | null, v: DictRowValuesR): CheckDictEntry | null {
  if (itemId || kind !== 'domain' || v.name) return pairDictRow({ kind, itemId, values: v }, idx.pairCands(itemId, pairNameOf(kind, v, idx.pol))).entry;
  for (const name of domainNames(v, idx.pol)) {
    const hit = pairDictRow({ kind, itemId, values: { ...v, name } }, idx.pairCands(null, name)).entry;
    if (hit) return hit;
  }
  return null;
}

/** 행 칸 이름(DB) — desc는 예약어라 descr */
export const colOf = (f: string) => (f === 'desc' ? 'descr' : f);

/** 저장 행(dict_batch_rows — desc는 descr 칸)의 값 */
export function storedValues(r: Readonly<Record<string, unknown>>): DictRowValuesR {
  const values: Record<string, string> = {};
  for (const f of DICT_ROW_FIELDS) { const v = r[colOf(f)]; if (v != null) values[f] = String(v); }
  return values as DictRowValuesR;
}

/** 저장 행 → 판정 입력(보류 해제 · 이어 간 묶음 — 파일을 다시 읽지 않는다). 고친 값 · 고른 값은 행 칸 그대로, base = 판정 기준본의 같은 버전 값 */
export function storedRowInput(kind: DictBatchKindR, r: Readonly<Record<string, unknown>>, env: { index: DictIndex; cur: ReadonlyMap<string, DictRowCurrent> },
  baseOf: ReadonlyMap<string, { ver: number; values: DictRowValuesR }>): DictRowInput {
  const values = storedValues(r);
  // 도메인 영문약어명(TP4002b-R03 · R05 — rules abbrAfterEdit, 편집 없음): 자동 표시면 지금 분류로 다시 짓고(''), 사람 값 · 표시 없는 옛 행은 저장 값 그대로
  // 되살린 도메인명(F-1390 — 도메인명 유지 표시)은 이름 · 약어를 다시 계산하지 않는다(API 칸 고치기 · 신청 준비와 같은 규칙)
  const keepName = kind === 'domain' && dictNameKept(r.fixed);
  if (kind === 'domain' && !keepName) values.abbr = abbrAfterEdit({ abbr: values.abbr ?? '', mark: dictAbbrMark(r.fixed) }, null).input;
  const itemId = (r.item_id as string | null) ?? null;
  const itemVer = r.item_ver == null ? null : Number(r.item_ver);
  // 새 항목으로 바꾼 행(TP4002b-02)은 이름 + 약어로 다시 짝짓지 않는다
  const e = dictRowNewItem(itemId, r.fixed) ? null : pairWithIndex(env.index, kind, itemId, values);
  const bl = itemId ? baseOf.get(itemId) : undefined;
  // 앞 판정이 자동 병합한 칸은 파일이 안 바꾼 칸 — 저장된 병합 값을 파일 값으로 읽지 않고 지금 사전 값을 따른다(TP3111-01)
  return resumeMerged({
    kind, n: Number(r.n), r: r.r == null ? null : Number(r.r), values, itemId, itemVer, cur: e ? env.cur.get(e.id) ?? null : null, base: bl && bl.ver === itemVer ? bl.values : null,
    choice: (r.choice as DictRowInput['choice']) ?? null, pick: r.pick == null ? null : Number(r.pick), ...(keepName ? { keepName: true } : {}),
    // 저장 도메인명은 적힌 값 그대로 판정(TP4002c-01 — API 칸 고치기 · 업로드 판정과 같은 규칙)
    ...(kind === 'domain' ? { nameAsIs: true } : {}),
  }, r.three);
}

/* ---------- ② 흘려 판정 ---------- */

/**
 * 코드마다 파일(묶음)에 있는 코드값 → rules DictCodeMeta.fileVals(T-P3-G6F1). 신청 목록은 저장 값 + 파일 행 병합이라, 흘려 판정하는 행도
 * 파일이 덮지 않는 저장 값의 검수 기준 위반을 그룹 오류로 본다(rules classifyDictRows와 같은 결과). keys = 행 순번별 코드값 행(빈 칸은 건너뜀)
 */
export function setCodeFileVals(ctx: DictBatchCtx, keys: ReadonlyArray<CodeFileKey | undefined>): void {
  const codes = ctx.codes ?? {};
  // 신청에 들어가는 행만 저장 값을 덮는다(재리뷰 1 · G6F1-01) — 자기 검사(X-ZERO · 규격 · 글자 규칙)에서 오류인 행은 뺀다.
  // 자기 검사만 보려고 그룹 오류는 끈다(저장 값 전부를 덮은 것으로 둔 ctx) — rules classifyDictRow 하나로 판정한다
  const selfCtx = new Map<string, DictBatchCtx>();
  const by = new Map<string, Set<string>>();
  for (const k of keys) {
    const m = k ? codes[k.grp] : undefined;
    if (!k || !m) continue;
    let sc = selfCtx.get(k.grp);
    if (!sc) selfCtx.set(k.grp, (sc = { ...ctx, codes: { [k.grp]: { ...m, fileVals: new Set(m.vals.map((x) => x.v)) } } }));
    const values: DictRowValuesR = { grp: k.grp, v: k.v, nm: k.nm };
    const fileRule = zeroRule('code', values, { numeric: k.numV ? NUM_V : NO_NUM, cur: null, code: m });
    if (classifyDictRow({ kind: 'code', n: 0, r: null, values, fileRule }, sc).st === 'err') continue;
    const s = by.get(k.grp) ?? new Set<string>();
    s.add(k.v);
    by.set(k.grp, s);
  }
  for (const [g, s] of by) codes[g]!.fileVals = s;
}
/** 코드값 파일 행의 (코드, 값, 코드값명) — 보정 값을 덮은 뒤. numV = 코드값 칸이 엑셀 숫자 칸(X-ZERO) */
export interface CodeFileKey { grp: string; v: string; nm: string; numV?: boolean }
const NUM_V: ReadonlySet<string> = new Set(['v']);
const NO_NUM: ReadonlySet<string> = new Set();

/** 같은 항목 ID 행 — 처음 두 행(1차 읽기). firstN = 첫 행 순번 */
export interface DupId { firstN: number; firstR: number | null; secondR: number | null; hasSecond: boolean }
export function collectDupIds(): { add(id: string, n: number, r: number | null): void; map: Map<string, DupId> } {
  const map = new Map<string, DupId>();
  return {
    map,
    add(id, n, r) {
      const t = map.get(id);
      if (!t) map.set(id, { firstN: n, firstR: r, secondR: null, hasSecond: false });
      else if (!t.hasSecond) { t.secondR = r; t.hasSecond = true; }
    },
  };
}

const errJ = (base: DictRowJudgement, rule: string, bad: string, why: string): DictRowJudgement => ({ ...base, st: 'err', rule, bad, why, probs: null });
const baseJ = (x: DictRowInput): DictRowJudgement => ({
  n: x.n, r: x.r, itemId: x.itemId ?? x.cur?.id ?? null, itemVer: x.itemVer ?? null, curVer: x.cur?.ver ?? null, st: 'new', rule: null, bad: null, why: '', probs: null, doc: null,
  waitDoc: null, parts: null, warn: null, word: null, old: null, three: null, cands: null, values: { ...x.values },
});

/**
 * classifyDictRows를 한 행씩 — 같은 판정(시험이 비교). rowCtx = 행마다 넘길 ctx(사전 색인으로 좁힌 dict). 기본은 ctx 그대로.
 * 끝에 missing()으로 기준본에서 빠진 항목 행.
 */
export class DictJudgeStream {
  private readonly names = new Set<string>();
  private readonly codeSeen = new Map<string, { r: number | null; nm: string }>();
  private readonly seen = new Set<string>();
  private maxN = 0;
  constructor(
    private readonly ctx: DictBatchCtx,
    private readonly dup: ReadonlyMap<string, DupId>,
    private readonly rowCtx: (x: DictRowInput) => DictBatchCtx = () => ctx,
  ) {}

  judge(x: DictRowInput): DictRowJudgement {
    this.maxN = Math.max(this.maxN, x.n);
    const sid = x.itemId ?? x.cur?.id;
    if (sid) this.seen.add(sid);
    const twins = x.itemId ? this.dup.get(x.itemId) : undefined;
    let fileRule = x.fileRule ?? null;
    if (!fileRule && twins?.hasSecond) {
      const otherR = twins.firstN === x.n ? twins.secondR : twins.firstR;
      fileRule = { rule: 'X-DUPID', bad: 'id', why: `같은 항목 ID(${x.itemId})가 ${otherR ?? '—'}행에도 있음 — 행 복사?` };
    }
    if (x.kind === 'code') {
      const key = `${(x.values.grp ?? '').trim()}\u0000${(x.values.v ?? '').trim()}`;
      const j = classifyDictRow({ ...x, fileRule }, this.rowCtx(x), this.codeSeen.get(key) ?? null);
      if (j.st !== 'err') this.codeSeen.set(key, { r: x.r, nm: x.values.nm ?? '' });
      return j;
    }
    // rules classifyDictRow가 정하는 이름과 같게 — 이미 있는 항목이 허용 소수점 기호(',' · '_')로 만든 이름이면 그대로(F-1140 · TP6G6B67-01)
    const nameKey = (x.kind === 'domain' ? keptDomainName(x, this.ctx.policy) : (x.values.name ?? '')).trim();
    if (!fileRule && !x.cur && nameKey && this.names.has(nameKey)) return errJ(baseJ(x), 'X-NAMEDUP', 'name', '같이 작성 중인 행과 이름이 겹침');
    const j = classifyDictRow({ ...x, fileRule }, this.rowCtx(x));
    if (nameKey && j.st !== 'err') this.names.add(nameKey);
    return j;
  }

  /**
   * 기준본 범위에서 파일에 없는 항목 — ‘파일에서 빠짐’(순번 이어서 · 파일 행 번호 없음).
   * after = 판정하지 않고 순번만 쓴 파일 행(좁힌 기준본 범위 밖 st out)까지 센 마지막 순번 — 빠짐 행은 그 뒤에서 이어 순번이 겹치지 않는다(F-1271)
   */
  missing(after = 0): DictRowJudgement[] {
    const out: DictRowJudgement[] = [];
    let n = Math.max(this.maxN, after);
    for (const b of this.ctx.baseline ?? []) {
      if (this.seen.has(b.itemId)) continue;
      out.push({ ...baseJ({ kind: 'term', n: ++n, r: null, values: b.values, itemId: b.itemId, itemVer: b.ver }), curVer: b.curVer ?? b.ver, st: 'missing', why: '기준본에 있었는데 파일에 없음' });
    }
    return out;
  }
}

/* ---------- ③ 숨김 열 서명 ---------- */

/** 행 서명 — HMAC-SHA256(키, dictRowSigBody) hex 소문자(편집용 내려받기와 같은 계산) */
export const dictRowSig = (key: string, r: { baselineId: string; itemId: string; ver: number }): string => createHmac('sha256', key).update(dictRowSigBody(r)).digest('hex');

/** 숨김 열 → 믿을 수 있는 항목 ID · 버전(서명이 맞을 때만, 키가 없으면 믿지 않는다) */
export function trustedHidden(v: Readonly<Record<string, string>>, key: string | null): { itemId: string | null; itemVer: number | null } {
  const id = (v._id ?? '').trim(), bl = (v._bl ?? '').trim(), sig = (v._sig ?? '').trim().toLowerCase(), ver = Number((v._ver ?? '').trim());
  if (!key || !id || !bl || !/^[0-9a-f]{64}$/.test(sig) || !Number.isInteger(ver) || ver < 1) return { itemId: null, itemVer: null };
  const want = Buffer.from(dictRowSig(key, { baselineId: bl, itemId: id, ver }), 'hex');
  return timingSafeEqual(want, Buffer.from(sig, 'hex')) ? { itemId: id, itemVer: ver } : { itemId: null, itemVer: null };
}

/* ---------- ④ 앞자리 0(X-ZERO) ---------- */

const stripZeros = (s: string) => s.replace(/(^|[^0-9])0+(?=[0-9])/g, '$1');

/**
 * 엑셀이 앞자리 0을 지운 흔적 — 코드값이 숫자 셀로 저장돼 코드 도메인 길이보다 짧음, 또는 짝지은 항목의 지금 값에서 숫자 앞 0만 빠진 값.
 * 없으면 null.
 */
export function zeroRule(kind: DictBatchKindR, v: DictRowValuesR, o: { numeric: ReadonlySet<string>; cur: DictRowCurrent | null; code: DictCodeMeta | null }): { rule: string; bad: string; why: string } | null {
  if (kind === 'code') {
    const x = (v.v ?? '').trim();
    const len = o.code?.len ?? null;
    if (o.numeric.has('v') && len && /^[0-9]+$/.test(x) && x.length < len) {
      const was = x.padStart(len, '0');
      return { rule: 'X-ZERO', bad: 'v', why: `엑셀이 '${was}'를 숫자 ${x}로 바꾼 흔적` };
    }
    return null;
  }
  if (!o.cur) return null;
  for (const f of DICT_BATCH_CMP_R[kind]) {
    const file = (v[f] ?? '').trim(), now = o.cur.values[f] ?? '';
    if (file && now && file !== now && /(^|[^0-9])0[0-9]/.test(now) && stripZeros(now) === file) return { rule: 'X-ZERO', bad: f, why: `엑셀이 '${now}'를 '${file}'로 바꾼 흔적` };
  }
  return null;
}
