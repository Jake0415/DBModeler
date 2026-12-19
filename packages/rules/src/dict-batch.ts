/**
 * 사전 엑셀 일괄(왕복) 판정 — T-P3-101. 목업 excel-import.html rejudge(343줄) · judgeCode(332줄) · plan(944줄) · buildItems(916줄) ·
 * ux/07-dict-excel-roundtrip E2(왕복 계약 · 결과 분류) · E3(같은 재판정) · 설계 §5.4(행별 판정) · §13.4(같은 checkItem).
 * 순수 계산 — worker(첫 검증 · 다시 검증 · 보류 다시 검증) · api(보정 저장 · 자동 수정 · 찾아 바꾸기 · 신청 직전 재검사) · 화면(미리보기)이 같은 함수를 쓴다.
 *
 * 값 목록은 @neodb/domain(DICT_ROW_STATES · DICT_BATCH_CMP …)과 같다 — worktree 접합 때문에 새 domain 값을 import하지 않고 *_R 사본을 두며
 * 시험(packages/rules/test/dict-batch.test.ts)이 비교한다(header-map HeaderSpec과 같은 이유).
 *
 * 10만 행: 파일 안 겹침(항목 ID · 이름 · 코드값)은 Map으로 한 번에 보고, checkItem에는 같이 작성 중 행(batch)을 넘기지 않는다(행마다 전체 행을 훑지 않게 — 첫 행이 이긴다).
 */
import {
  DICT_BATCH_VERIFY_ROWS_MAX, DICT_ROW_LABELS,
  type CheckDictEntry, type CheckOpenItem, type CheckPolicy, type CheckProblem, type DictBatchVerify, type DictBatchVerifyDiff, type DictBatchVerifyField, type DictItemOp,
} from '@neodb/domain';
import { CODE_NO_SPEC_WHY, codeHasSpec, codeSpecOf, codeValueFits, codeValueProblems, type CodeSpec } from './dict-code.js';
import { checkItem, decomposeName, ruleProblems, scaleSepOf, type CheckCtxInput, type CheckItemP } from './dict-check.js';

/* ---------- domain 사본(시험이 비교) ---------- */

export const DICT_ROW_STATES_R = ['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing'] as const;
export type DictRowStateR = (typeof DICT_ROW_STATES_R)[number];
export const DICT_BATCH_HELD_R = ['waitDiff', 'pre'] as const;
export const DICT_BATCH_FILE_RULES_R = ['X-ZERO', 'X-DUPID'] as const;
export type DictBatchKindR = 'word' | 'domain' | 'term' | 'code';
export type DictRowFieldR = 'name' | 'abbr' | 'eng' | 'dom' | 'dg' | 'type' | 'len' | 'scale' | 'desc' | 'grp' | 'v' | 'nm' | 'ord';
export type DictRowValuesR = Partial<Record<DictRowFieldR, string>>;
export const DICT_BATCH_CMP_R: Readonly<Record<DictBatchKindR, readonly DictRowFieldR[]>> = {
  term: ['name', 'dom', 'desc'],
  word: ['name', 'abbr', 'eng', 'desc'],
  domain: ['name', 'dg', 'type', 'len', 'scale', 'desc'],
  code: ['grp', 'v', 'nm', 'ord'],
};
const LABEL: Readonly<Record<string, string>> = { name: '이름', abbr: '영문약어명', eng: '영문명', dom: '도메인', dg: '도메인그룹', type: '데이터 타입', len: '길이', scale: '소수점 길이', desc: '설명', nm: '코드값명', ord: '순서' };

/* ---------- 규칙 ID(목업 RULE_OF · RULE_FIELD) ---------- */

const RULE_OF: ReadonlyArray<readonly [RegExp, string]> = [
  [/허용되지 않은 문자/, 'P-CHARS'], [/숫자로 시작할 수 없음|특수문자 \S+ 연속|예약어/, 'P-FORM'], [/미등록 단어/, 'T-UNKWORD'], [/공백/, 'T-SPACE'],
  [/용어 영문약어명 \d+자 — \d+자 초과/, 'T-ABBRLEN'], [/단어 약어 조합/, 'T-ABBR'], [/이름이 비어/, 'X-EMPTY'], [/같은 이름|새 이름 '|이름과 겹침|이름이 겹침/, 'X-NAMEDUP'],
  [/^약어 .+ 씀$/, 'W-DUPABBR'], [/자 초과/, 'W-ABBRLEN'], [/영문약어명이 비어|대문자/, 'W-ABBRFMT'], [/도메인 '.+'이 사전에 없음|도메인이 비어/, 'D-NOTFOUND'],
  [/도메인명은|타입은|소수점|도메인분류|그룹은/, 'D-NAMERULE'], [/공통 표준은/, 'X-COMMON'], [/금칙어/, 'X-FORBID'], [/신청 중/, 'X-OPEN'],
];
const RULE_FIELD: Readonly<Record<string, string>> = {
  'T-UNKWORD': 'name', 'T-SPACE': 'name', 'T-ABBRLEN': 'name', 'T-ABBR': 'name', 'X-EMPTY': 'name', 'X-NAMEDUP': 'name', 'W-DUPABBR': 'abbr', 'W-ABBRLEN': 'abbr',
  'W-ABBRFMT': 'abbr', 'D-NOTFOUND': 'dom', 'D-NAMERULE': 'name', 'X-FORBID': 'name', 'X-DUPID': 'id',
};
/** 공용 검사 문구 → 규칙 ID(모르면 X-CHECK) */
export const dictBatchRuleOf = (msg: string): string => (RULE_OF.find(([re]) => re.test(msg)) ?? [null, 'X-CHECK'])[1];
/** 규칙의 대표 칸 */
export const dictRowRuleField = (rule: string): string | undefined => RULE_FIELD[rule];

/* ---------- 도메인 칸 ---------- */

/** 길이 · 소수점 두 열 → ‘18,2’(소수점 없으면 길이만) */
export const domainLen = (len: string | undefined, scale: string | undefined): string => (scale && scale.trim() ? `${(len ?? '').trim()},${scale.trim()}` : (len ?? '').trim());
/** 도메인명 = 분류 + 타입 + 길이(목업 derive — 계산 칸). 소수점 기호는 정책(pol)의 것, 없으면 쉼표 */
export const domainNameOf = (v: DictRowValuesR, pol?: Pick<CheckPolicy, 'naming'>): string =>
  `${(v.dg ?? '').trim()}${(v.type ?? '').trim()}${(v.len ?? '').trim()}${v.scale?.trim() ? scaleSepOf(pol) + v.scale.trim() : ''}`;
/** 허용 소수점 기호(정책 naming.scaleSep 값) */
const SCALE_SEPS = [',', '_'] as const;
/** 행의 도메인명 — 이미 있는 항목이 허용 기호(',' · '_') 중 하나로 만든 같은 이름이면 그 이름 그대로(소수점 기호를 바꾸거나 되돌려도 이미 있는 이름은 고치지 않는다 — 31 §6 Q3 · F-1140) */
const rowDomainName = (v: DictRowValuesR, cur: string | undefined, pol: CheckPolicy | undefined): string =>
  (cur !== undefined && SCALE_SEPS.some((s) => cur === domainNameOf(v, { naming: { scaleSep: s } as CheckPolicy['naming'] })) ? cur : domainNameOf(v, pol));
/** 적힌 도메인명의 분류 부분(TP4002c-01) — 끝이 타입 + 길이[소수점]이면 그 앞, 아니면 '' */
export const domainNamePrefix = (name: string, v: DictRowValuesR, pol: CheckPolicy | undefined): string => {
  const tails = [domainNameOf({ ...v, dg: '' }), domainNameOf({ ...v, dg: '' }, pol)].filter(Boolean);
  const t = tails.find((x) => name.endsWith(x));
  return t ? name.slice(0, -t.length) : '';
};

/**
 * 행의 도메인 영문약어명(F-1351 · BH-excel-import-075 — 목업 derive · 사전 CD_C2 · AMT_N15 · QTY_N5) — 끝 _{타입}{길이}[_소수점]은 분류 + 타입 + 길이를 따른다.
 * 이미 있는 항목이고 도메인명이 같으면 사전 약어 그대로. 아니면 있는 약어(사전 · 파일)의 끝만 바꾸고, 약어가 없으면 분류(도메인 그룹) 단어 약어 + 끝.
 * 분류 단어가 사전에 없으면 지어내지 않는다(있던 값 그대로).
 */
const DOM_TAIL = /_[A-Z][\d,_]*$/;
function rowDomainAbbr(v: DictRowValuesR, cur: DictRowCurrent | null, dict: CheckCtxInput['dict']): string {
  if (cur && (cur.values.name ?? '') === (v.name ?? '')) return cur.values.abbr ?? '';
  const type = (v.type ?? '').trim();
  const tail = type ? `_${type}${(v.len ?? '').trim()}${v.scale?.trim() ? '_' + v.scale.trim() : ''}` : '';
  const base = ((v.abbr ?? '').trim() || (cur?.values.abbr ?? '').trim());
  if (!tail) return base;
  if (base) return DOM_TAIL.test(base) ? base.replace(DOM_TAIL, tail) : base;
  const dg = (v.dg ?? '').trim();
  const w = dg ? dict.find((x) => x.kind === 'word' && x.name === dg && live(x)) : undefined;
  return w?.abbr ? w.abbr + tail : '';
}

/* ---------- 짝짓기(07 E2) ---------- */

const live = (x: CheckDictEntry) => x.ver > 0 && x.status !== 'archived';
/** ① 항목 ID(같은 종류 · 살아 있는 항목) → ② ID가 없으면 이름 + 약어 정확 일치(도메인은 이름, 코드는 코드 이름) → 없으면 신규. 꼴이 맞지 않는 ID는 짝을 찾지 않는다 */
export function pairDictRow(row: { kind: DictBatchKindR; itemId?: string | null; values: DictRowValuesR }, dict: readonly CheckDictEntry[]): { by: 'id' | 'nameAbbr' | null; entry: CheckDictEntry | null } {
  if (row.itemId) {
    const e = dict.find((x) => x.id === row.itemId && x.kind === row.kind && live(x));
    return e ? { by: 'id', entry: e } : { by: null, entry: null };
  }
  const name = (row.kind === 'code' ? row.values.grp : row.kind === 'domain' ? row.values.name || domainNameOf(row.values) : row.values.name)?.trim() ?? '';
  const abbr = (row.values.abbr ?? '').trim();
  const e = dict.find((x) => x.kind === row.kind && live(x) && x.name === name && (row.kind === 'domain' || row.kind === 'code' || x.abbr === abbr));
  return e ? { by: 'nameAbbr', entry: e } : { by: null, entry: null };
}

/* ---------- 3방향 비교(07 E2 버전 충돌) ---------- */

/** 칸마다: 파일이 안 바꾼 칸은 현재 값, 시스템이 안 바꾼(또는 같은 값으로 바꾼) 칸은 파일 값, 둘 다 다르게 바꾼 칸은 clash(기본 현재 값 유지) */
export function threeWay(base: DictRowValuesR, cur: DictRowValuesR, file: DictRowValuesR, fields: readonly string[]): { merged: DictRowValuesR; clash: DictRowFieldR[] } {
  const g = (o: DictRowValuesR, f: string) => (o as Record<string, string | undefined>)[f] ?? '';
  const merged: Record<string, string> = {};
  const clash: DictRowFieldR[] = [];
  for (const f of fields) {
    const b = g(base, f), c = g(cur, f), x = g(file, f);
    if (x === b) merged[f] = c;
    else if (c === b || c === x) merged[f] = x;
    else {
      merged[f] = c;
      clash.push(f as DictRowFieldR);
    }
  }
  return { merged, clash };
}

/* ---------- 자동 병합 기록(TP3111-01) ---------- */

/** 3방향 비교 한 칸 */
export interface DictThreeR { field: DictRowFieldR; base: string; cur: string; file: string }
/**
 * 3방향 비교에서 파일이 안 바꿔 현재 사전 값으로 채운 칸은 행 값 칸이 병합 값으로 덮인다. 그 값을 다음 판정이 ‘파일 값’으로 읽으면
 * 사전이 되돌아왔을 때 아무도 안 고친 칸이 변경이 된다 — 그래서 병합한 칸을 행의 three 칸(jsonb)에 auto 표시로 함께 저장하고,
 * 다음 판정 앞에서 resumeMerged로 되살린다. 충돌 칸(auto 없음)만 화면 · 응답의 three다(unpackThree).
 */
export function packThree(j: { three: DictThreeR[] | null; merged?: readonly DictThreeR[] }): Array<Record<string, string>> | null {
  const out: Array<Record<string, string>> = [...(j.three ?? []).map((x) => ({ ...x })), ...(j.merged ?? []).map((x) => ({ ...x, auto: '1' }))];
  return out.length ? out : null;
}
/** 저장한 three 칸 → 충돌 칸(three) · 자동 병합한 칸(merged) */
export function unpackThree(col: unknown): { three: DictThreeR[] | null; merged: DictThreeR[] } {
  const all = Array.isArray(col) ? (col as Array<Record<string, string>>) : [];
  const one = (x: Record<string, string>): DictThreeR => ({ field: x.field as DictRowFieldR, base: x.base ?? '', cur: x.cur ?? '', file: x.file ?? '' });
  const three = all.filter((x) => !x.auto).map(one);
  return { three: three.length ? three : null, merged: all.filter((x) => x.auto).map(one) };
}
/** 자동 병합한 칸 중 사람이 그 뒤 고치지 않은 것(행 값 = 병합 값) */
export const liveMerged = (values: DictRowValuesR, col: unknown): DictThreeR[] => unpackThree(col).merged.filter((m) => (values[m.field] ?? '') === m.cur);
/** 저장한 행의 병합 값을 파일 값으로 되돌린 값 */
export function fileValuesOf(values: DictRowValuesR, col: unknown): DictRowValuesR {
  const out: DictRowValuesR = { ...values };
  for (const m of liveMerged(values, col)) out[m.field] = m.file;
  return out;
}
/** 저장한 행으로 만든 판정 입력 — 자동 병합한 칸은 파일이 안 바꾼 칸이므로 지금 사전 값을 따른다(짝지은 항목이 없으면 파일 값). cur를 채운 뒤 부른다 */
export function resumeMerged(input: DictRowInput, col: unknown): DictRowInput {
  const live = liveMerged(input.values, col);
  if (!live.length) return input;
  const cur = input.cur;
  if (!cur) return { ...input, values: fileValuesOf(input.values, col) };
  const merged = live.map((m) => ({ ...m, cur: cur.values[m.field] ?? '' }));
  const values: DictRowValuesR = { ...input.values };
  for (const m of merged) values[m.field] = m.cur;
  return { ...input, values, merged };
}

/* ---------- 분해 후보(MD-09) ---------- */

export interface DecomposeCandidate {
  parts: string[];
  abbr: string;
  /** 1음절 분해 의심(명 · 자 제외) */
  sus: boolean;
  /** 결재 중(승인 전) 단어 */
  pending: string[];
}
const CANDS_MAX = 5;
const SEARCH_MAX = 64;
/**
 * 이름을 아는 단어로 끝까지 나누는 방법들 — 앞에서 가장 긴 단어 순(decomposeName과 같은 첫 후보) + 같은 조각 수 이하의 다른 나눔.
 * 더 잘게 쪼갠 나눔(일자 → 일 + 자)은 후보가 아니다. 모르는 글자가 남으면 빈 배열(미등록 단어는 decomposeName이 말한다). 최대 5개.
 */
export function decomposeCandidates(name: string, ctx: CheckCtxInput): DecomposeCandidate[] {
  const words = new Map<string, { abbr: string; ok: boolean }>();
  for (const x of ctx.dict) if (x.kind === 'word' && live(x)) words.set(x.name, { abbr: x.abbr, ok: x.status === 'active' });
  for (const o of ctx.open ?? []) if (o.item.kind === 'word' && (o.item.op ?? 'add') === 'add' && !words.has(o.item.name)) words.set(o.item.name, { abbr: o.item.abbr ?? '', ok: false });
  const keys = [...words.keys()].sort((a, b) => b.length - a.length);
  const all: string[][] = [];
  let tried = 0;
  const walk = (i: number, acc: string[]) => {
    if (all.length >= SEARCH_MAX || tried++ > SEARCH_MAX * 64) return;
    if (i === name.length) {
      all.push([...acc]);
      return;
    }
    for (const k of keys) if (name.startsWith(k, i)) walk(i + k.length, [...acc, k]);
  };
  walk(0, []);
  if (!all.length) return [];
  const max = all[0]!.length;
  const sep = ctx.policy?.naming.sep ?? '_';
  return all
    .filter((p) => p.length <= max)
    .slice(0, CANDS_MAX)
    .map((parts) => ({
      parts,
      abbr: parts.map((w) => words.get(w)!.abbr).join(sep),
      sus: parts.some((w) => w.length === 1 && w !== '명' && w !== '자'),
      pending: parts.filter((w) => !words.get(w)!.ok),
    }));
}
const candText = (c: DecomposeCandidate) => `${c.parts.join('+')} · ${c.abbr}`;

/* ---------- 행 판정 ---------- */

/** 현재 사전 항목(짝지은 것) — 서버가 전체 값을 읽어 넘긴다 */
export interface DictRowCurrent {
  id: string;
  ver: number;
  values: DictRowValuesR;
}
export interface DictRowInput {
  kind: DictBatchKindR;
  /** 묶음 안 순번 · 파일 행 번호 */
  n: number;
  r: number | null;
  /** 파일 값(보정 값을 덮은 뒤) */
  values: DictRowValuesR;
  /** 숨김 열(서명이 맞을 때만 — 07 E1) */
  itemId?: string | null;
  itemVer?: number | null;
  /** 짝지은 현재 항목(pairDictRow) · 내려받은 버전의 값(버전 충돌 3방향 — 이력에서) */
  cur?: DictRowCurrent | null;
  base?: DictRowValuesR | null;
  choice?: 'keep' | 'file' | 'unuse' | null;
  /** 앞 판정에서 자동 병합한 칸(resumeMerged — 값은 이미 지금 사전 값) */
  merged?: readonly DictThreeR[];
  /** MD-09 고른 후보 번호 */
  pick?: number | null;
  /** 파일 규칙(X-ZERO · X-DUPID) — 그 칸을 고칠 때까지 남는다 */
  fileRule?: { rule: string; bad: string; why: string } | null;
  /**
   * 도메인 영문약어명이 자동 계산 값인가(TP4002b-03 · R03 · R05 · F-1351 · D-131 ①) — 보정 기록의 자동 표시(abbrAfterEdit · dictAbbrMark)로 정한다(문자열 비교 안 함).
   * true면 지금 값을 버리고 분류 · 타입 · 길이로 처음부터 다시 짓는다(분류 단어가 없으면 짓지 않는다). 없거나 false면 사람이 넣은 약어 — 앞부분을 지키고 끝만 바꾼다.
   */
  abbrAuto?: boolean;
  /**
   * 도메인명을 다시 계산하지 않고 지금 값을 그대로 판정한다(F-1390 — 수정 제안 적용의 실행 취소가 편집 전 이름을 되살릴 때만, abbrAfterEdit name).
   * 판정(checkItem)이 이름 규칙(D-NAMERULE)을 다시 본다. 다음 편집 · 다시 검증은 늘 다시 계산한다.
   */
  keepName?: boolean;
  /**
   * 도메인명을 적힌 값 그대로 판정한다(TP4002c-01 — 목업 excel-import.html 412 · 723: 파일의 도메인명은 분류+타입+길이와 맞는지만 확인).
   * 비어 있으면 계산하고, 계산 값과 다르면 덮어쓰지 않고 D-NAMERULE ‘도메인명 ‘{이름}’ ≠ 분류+타입+길이 ‘{계산}’’. 쉼표 소수점 꼴(정책 기호만 다름)은 계산 값으로 바꾼다(31 §6 Q3).
   * 구성 칸(분류 · 타입 · 길이 · 소수점)을 싣는 편집은 넘기지 않는다 — 그때는 다시 계산한다(목업 derive). keepName도 같은 판정.
   */
  nameAsIs?: boolean;
  /**
   * 같이 신청하는 다른 행의 검사 항목(dictRowItem — TP4002b-01 · BH-excel-import-123). 결재 재검사에서 막힌 행을 다시 판정할 때만 넘긴다 —
   * 결재 재검사(checkItems)처럼 이 행들과의 겹침(약어 · 이름)도 막음으로 본다. 없으면 행 하나만 본다(파일 안 같은 이름은 classifyDictRows가 따로).
   */
  peers?: readonly CheckItemP[];
}

/**
 * 새 항목으로 바꾼 행(TP4002b-02 · BH-excel-import-087 ‘ID 지우고 새 항목으로’) — 항목 ID가 없고 보정 기록(fixed)에 지운 파일 ID(id 칸)가 남은 행.
 * 이 행은 이름 + 약어로 사전 항목과 다시 짝짓지 않는다(지운 ID를 되붙이지 않는다). fixed.id = '' 은 파일에 ID가 없던 행에 기존 항목 ID를 붙인 것(088).
 */
export const dictRowNewItem = (itemId: string | null | undefined, fixed: unknown): boolean => {
  if (itemId) return false;
  const id = fixed && typeof fixed === 'object' ? (fixed as Record<string, unknown>).id : undefined;
  return typeof id === 'string' && id !== '';
};

/**
 * 보정 기록(fixed)의 내부 표시(TP4002b-R02 · R03) — 칸 이름이 아니라 '@'로 시작한다. 화면 · 응답(fixed) · 보정본 변경점에는 싣지 않는다(dictFixedCells).
 *  - '@abbr' = 'manual': 수정 2의 사람 약어 표시 — 읽기만(옛 행 호환). 수정 3부터는 자동 표시 '@abbrAuto'(dictAbbrMark · abbrAfterEdit)로 정한다.
 *  - '@088' = '1': 기존 항목 변경으로(088) 붙인 항목 ID — 파일 ID로 돌아와 fixed.id가 없어도 되돌리기(itemId: null)를 받는다.
 */
export const DICT_FIX_ABBR = '@abbr';
export const DICT_FIX_088 = '@088';
/** 087로 지운 파일 항목 ID의 버전(F-1390) — 실행 취소로 원래 ID(fixed.id)를 다시 붙일 때 함께 되살린다 */
export const DICT_FIX_ID_VER = '@idVer';
/**
 * 도메인명 유지 표시(F-1390) — 수정 제안 적용을 실행 취소해 되살린 편집 전 이름(계산 값과 다를 수 있음)을 다시 계산하지 않는다(rules DictRowInput.keepName).
 * API 칸 고치기 · 신청 준비(전체 재판정) · worker 다시 검증이 같이 본다. 구성 칸(분류 · 타입 · 길이 · 소수점)을 싣는 편집(수정 제안 적용 포함)이 지운다.
 */
export const DICT_FIX_NAME_KEEP = '@nameKeep';
export const dictNameKept = (fixed: unknown): boolean => fixRec(fixed)[DICT_FIX_NAME_KEEP] === '1';
/** 도메인명을 이루는 칸 — 이 칸을 싣는 편집은 이름을 다시 계산한다 */
export const DICT_DOMAIN_NAME_PARTS = ['dg', 'type', 'len', 'scale'] as const;
const fixRec = (fixed: unknown): Record<string, unknown> => (fixed && typeof fixed === 'object' ? (fixed as Record<string, unknown>) : {});
export const dictAbbrManual = (fixed: unknown): boolean => fixRec(fixed)[DICT_FIX_ABBR] === 'manual';
export const dictRow088 = (fixed: unknown): boolean => fixRec(fixed)[DICT_FIX_088] === '1';
/** 보정 기록에서 고친 칸만(내부 표시 '@…' 빼고) — 남는 칸이 없으면 null */
export function dictFixedCells<T extends Record<string, string>>(fixed: T | null | undefined): T | null {
  if (!fixed) return null;
  const out = Object.fromEntries(Object.entries(fixed).filter(([k]) => !k.startsWith('@'))) as T;
  return Object.keys(out).length ? out : null;
}
/**
 * 도메인 영문약어명의 자동 표시(TP4002b-R03 · R05 — 수정 3 원인 점검). 보정 기록(fixed)의 내부 표시:
 *  - '@abbrAuto' = '1': 서버가 분류 · 타입 · 길이로 지은 약어 — 분류 · 타입 · 길이를 바꾸거나 다시 검증하면 처음부터 다시 짓는다.
 *                  '0': 사람이 넣은 약어(자동 값과 같은 문자열이어도) — 앞부분을 지키고 끝(_{타입}{길이})만 바꾼다.
 *  - 보정 기록이 없는 행 = 처음 판정 그대로 → 자동(도메인 파일 양식에는 영문약어명 열이 없다 — 약어는 늘 서버가 지은 값).
 *  - 표시 없이 보정 기록만 있는 행(수정 3 이전 옛 행 · 수정 2의 사람 표시 '@abbr') → 사람 값으로 본다(약어를 그대로 둔다).
 *  - '@abbrPrev': 편집 전 상태(약어 값 + 표시)의 기록 — 최근 DICT_ABBR_PREV_MAX(= 화면 되돌리기 상한 DICT_BATCH_UNDO_MAX)개, JSON [[값, 1|0], …]. 실행 취소(source undo)가 앞 값을 보내면
 *    그 값의 편집 전 표시를 함께 되돌린다(화면은 표시를 몰라도 된다).
 *    기록 칸은 화면 되돌리기 작업과 짝지어 쓴다(TP4002b-R06 수정 5) — 화면이 되돌리기 기록에 넣는 편집(dictEditUndoable)만 한 칸을 쓰고,
 *    화면 이력에 남지 않는 저장(바뀌는 것이 없는 저장 · 사용 중지 사유)은 칸을 쓰지 않는다. 그래서 화면에 남은 작업이 50개면 서버 기록도 그 50개를 모두 되돌린다.
 *    이름만 다시 계산된 편집(수정 제안 적용 — T-P4-002c · F-1390)은 칸에 편집 전 도메인명도 남긴다([값, 1|0, 이름]) — 되돌리면 이름 · 약어를 그대로 되살린다(다시 짓지 않음).
 *    약어를 싣지 않는 되돌리기(새 항목으로 · 후보 · 선택)는 맨 끝 칸이 지금 상태와 같으면 그 칸을 비운다 — 그 작업이 쓴 칸이다(화면 기록과 짝).
 */
export const DICT_FIX_ABBR_AUTO = '@abbrAuto';
export const DICT_FIX_ABBR_PREV = '@abbrPrev';
/** 엑셀 일괄 결과 검토 화면의 되돌리기 기록 상한(목업 excel-import.html — 최근 50개). 서버의 편집 전 상태 기록(@abbrPrev)도 같은 값(TP4002b-R06) */
export const DICT_BATCH_UNDO_MAX = 50;
export const DICT_ABBR_PREV_MAX = DICT_BATCH_UNDO_MAX;
export interface DictAbbrState {
  abbr: string;
  auto: boolean;
  /** 편집 전 도메인명 — 이름만 다시 계산된 편집(수정 제안 적용)의 칸에만(F-1390) */
  name?: string;
  /** 편집 전 도메인명 유지 상태(@nameKeep 또는 적힌 이름 그대로 판정한 D-NAMERULE 행 — TP4002c-03). 되돌리면 그대로 돌려준다 */
  keep?: boolean;
  /** 편집 전 상태 덩어리(TP4002c-R04 — 이름 · 구성 칸 · 이름 유지 상태, 약어는 abbr). 결재 대기 행 되돌리기는 이 덩어리와 정확히 같을 때만 받는다(dictUndoRestores) */
  snap?: DictDomainSnap;
}
/** 도메인 행의 편집 전 상태 덩어리 — 도메인명 · 구성 칸(분류 · 타입 · 길이 · 소수점) · 이름 유지 상태(TP4002c-R04) */
export interface DictDomainSnap { name: string; dg: string; type: string; len: string; scale: string; keep: boolean }
/** 행 값 · 이름 유지 상태 → 편집 전 상태 덩어리 */
export const dictDomainSnap = (v: DictRowValuesR, keep: boolean): DictDomainSnap => ({
  name: v.name ?? '', dg: v.dg ?? '', type: v.type ?? '', len: v.len ?? '', scale: v.scale ?? '', keep,
});
const SNAP_PARTS = ['dg', 'type', 'len', 'scale'] as const;
const sameSnap = (a: DictDomainSnap | undefined, b: DictDomainSnap | undefined): boolean =>
  a === b || (!!a && !!b && a.name === b.name && a.keep === b.keep && SNAP_PARTS.every((k) => a[k] === b[k]));
/**
 * 결재 대기 행의 되돌리기가 맨 끝 기록 칸(그 행의 마지막 화면 작업 — 편집 전 상태 덩어리)을 정확히 되살리는가(TP4002c-R04 · R03 — 조정자 원인 점검 수정 3).
 * 일부 칸 비교 규칙을 늘리지 않고 한 덩어리로 본다: 보낸 칸은 이름 · 약어 · 구성 칸만, 보낸 값과(안 보낸 칸은 지금 값과) 덩어리가 모두 같아야 한다.
 *  - 이름: 보내면 덩어리 이름 · 기록 칸 이름(되살릴 이름)과 같아야 한다. 안 보내면 다시 계산하므로 덩어리의 이름 유지 상태가 꺼져 있어야 한다.
 *  - 덩어리가 없는 칸(수정 3 이전 옛 기록) · 기록이 없으면 받지 않는다.
 */
export function dictUndoRestores(top: DictAbbrState | undefined, cur: DictRowValuesR, sent: Record<string, string | undefined>): boolean {
  const s = top?.snap;
  if (!top || !s) return false;
  if (!Object.keys(sent).every((k) => k === 'name' || k === 'abbr' || (SNAP_PARTS as readonly string[]).includes(k))) return false;
  const at = (k: 'abbr' | (typeof SNAP_PARTS)[number]) => (k in sent ? sent[k] ?? '' : (cur as Record<string, string | undefined>)[k] ?? '');
  if (at('abbr') !== top.abbr || !SNAP_PARTS.every((k) => at(k) === s[k])) return false;
  return 'name' in sent ? (sent.name ?? '') === s.name && top.name === s.name && !!top.keep === s.keep : !s.keep;
}
export interface DictAbbrMark { auto: boolean; prev: DictAbbrState[] }
/** 이번 편집 — abbr = 보낸 영문약어명 칸(안 보냈으면 없음), undo = 실행 취소(앞 값을 다시 보냄). null = 편집 없음(다시 검증 · 함께 다시 판정) */
export interface DictAbbrEdit {
  abbr?: string | undefined;
  undo: boolean;
  /** 화면 되돌리기 기록에 남는 편집인가(dictEditUndoable — TP4002b-R06 수정 5). false면 편집 전 상태 기록(@abbrPrev)에 칸을 쓰지 않는다. 없으면 남는 편집 */
  rec?: boolean;
  /** 남는 편집의 편집 전 도메인명 — 이름만 다시 계산된 편집(수정 제안 적용 — F-1390)일 때 칸에 함께 남긴다 */
  prevName?: string;
  /** 남는 편집의 편집 전 도메인명 유지 상태(TP4002c-03 — prevName과 함께) */
  prevKeep?: boolean;
  /** 남는 편집의 편집 전 상태 덩어리(TP4002c-R04 — 기록 칸에 함께 남긴다) */
  prevSnap?: DictDomainSnap;
  /** 실행 취소로 되살릴 도메인명(계산 칸 — F-1390). 기록에 그 이름의 칸이 있을 때만 되살린다(결과 name) */
  name?: string;
  /** 실행 취소가 맨 끝 기록 칸(편집 전 상태 덩어리)과 정확히 같은가(dictUndoRestores — TP4002c-R05). 그러면 검증에 쓴 그 칸을 꺼낸다 */
  restores?: boolean;
}
/**
 * 화면 되돌리기 기록에 남는 편집인가(TP4002b-R06 수정 5 — 서버 기록 칸을 화면 작업과 짝짓는 규칙). 화면(inverseEdit)이 되돌릴 본문을 만드는 편집만:
 * 값 칸을 실제로 바꿈 · 후보(pick) · 선택(choice)을 바꿈 · 기존 항목 ID를 붙임(088 기존 항목 변경으로).
 * 남지 않는 저장 = 바뀌는 값이 없는 저장 — 다시 계산한 이름 제안 · 자동 수정(구성 칸 지금 값을 다시 보냄), 087 새 항목으로(항목 ID 지우기), 사용 중지 사유.
 * 목업(excel-import.html undo)은 작업 전 화면 전체를 되살리므로, 그 저장이 약어 상태를 바꾸지 않는 한 앞 작업을 되돌린 값은 같다.
 */
export function dictEditUndoable(e: { valuesChanged: boolean; pickChanged?: boolean; choiceChanged?: boolean; itemIdTo?: string | null | undefined; nameChanged?: boolean }): boolean {
  return e.valuesChanged || !!e.pickChanged || !!e.choiceChanged || !!e.nameChanged || e.itemIdTo === null || (typeof e.itemIdTo === 'string' && e.itemIdTo !== '');
}

/** 기록 칸 다섯째 = 편집 전 상태 덩어리 [이름, 분류, 타입, 길이, 소수점, 1|0](TP4002c-R04) */
const snapOf = (x: unknown): { snap?: DictDomainSnap } =>
  Array.isArray(x) && x.length === 6 && x.slice(0, 5).every((v) => typeof v === 'string')
    ? { snap: { name: x[0] as string, dg: x[1] as string, type: x[2] as string, len: x[3] as string, scale: x[4] as string, keep: x[5] === 1 } }
    : {};
const prevOf = (raw: unknown): DictAbbrState[] => {
  if (typeof raw !== 'string') return [];
  try {
    const a = JSON.parse(raw) as unknown;
    return Array.isArray(a)
      ? a.filter((x): x is [string, number, unknown?, unknown?, unknown?] => Array.isArray(x) && typeof x[0] === 'string')
        .map((x) => ({ abbr: x[0], auto: x[1] === 1, ...(typeof x[2] === 'string' ? { name: x[2] } : {}), ...(x[3] === 1 ? { keep: true } : {}), ...snapOf(x[4]) }))
      : [];
  } catch { return []; }
};
/** 보정 기록 → 자동 표시 · 편집 전 상태 기록 */
export function dictAbbrMark(fixed: unknown): DictAbbrMark {
  const f = fixRec(fixed);
  const has = Object.keys(f).length > 0;
  return { auto: has ? f[DICT_FIX_ABBR_AUTO] === '1' : true, prev: prevOf(f[DICT_FIX_ABBR_PREV]) };
}
/**
 * 편집 하나 뒤 영문약어명(한 규칙 — API 칸 고치기 · worker 다시 검증이 같이 쓴다). prev = 편집 전 저장 약어 + 표시.
 * input = 판정(classifyDictRow)에 넣을 약어 — '' 이면 서버가 분류 · 타입 · 길이로 처음부터 짓는다(자동). mark = 편집 뒤 표시 · 기록.
 *  - 편집 없음(null): 표시 그대로 — 자동이면 다시 짓고, 아니면 저장 값.
 *  - 약어 칸을 보냄: 값이 있으면 사람 값(자동 값과 같아도), 비우면 자동. 실행 취소면 기록에서 가장 최근의 같은 값을 찾아 그 표시로(없으면 사람 값).
 *  - 약어 칸을 안 보냄(분류 · 타입 · 길이 등): 표시 그대로.
 *  - 실행 취소가 아닌 편집은 편집 전 상태를 기록에 쌓는다(바로 앞과 같으면 겹쳐 쌓지 않는다). 화면 되돌리기 기록에 남지 않는 편집(rec false)은 쌓지 않는다(R06 수정 5).
 */
export function abbrAfterEdit(prev: { abbr: string; mark: DictAbbrMark }, edit: DictAbbrEdit | null): { input: string; mark: DictAbbrMark; name?: string; keep?: boolean } {
  const was: DictAbbrState = { abbr: prev.abbr, auto: prev.mark.auto };
  const out = (abbr: string, auto: boolean, hist: DictAbbrState[]) => ({ input: auto ? '' : abbr, mark: { auto, prev: hist } });
  if (!edit) return out(was.abbr, was.auto, [...prev.mark.prev]);
  if (edit.undo) {
    const hist = [...prev.mark.prev];
    // 이름만 다시 계산된 편집(제안 적용)의 되돌리기(F-1390) — 그 이름의 가장 최근 칸을 꺼내 이름 · 약어 · 표시를 그대로(input = 저장 약어, 다시 짓지 않음)
    if (edit.name !== undefined) {
      let k = hist.length - 1;
      while (k >= 0 && hist[k]!.name !== edit.name) k -= 1;
      if (k < 0) return out(was.abbr, was.auto, hist);
      const s = hist.splice(k, 1)[0]!;
      return { input: s.abbr, mark: { auto: s.auto, prev: hist }, name: s.name!, ...(s.keep ? { keep: true } : {}) };
    }
    if (edit.abbr === undefined) {
      // 약어를 싣지 않는 작업(새 항목으로 · 후보 · 선택)의 되돌리기 — 맨 끝 칸이 지금 상태와 같으면 그 작업이 쓴 칸이라 비운다(화면 기록과 짝)
      //   덩어리와 정확히 같은 되돌리기(restores — 약어가 그대로인 분류 편집 등, TP4002c-R05)는 이름이 남은 칸이어도 검증에 쓴 그 칸을 꺼낸다
      //   칸을 꺼내면 그 칸이 담은 편집 전 상태(약어 · 자동 표시) 전체를 행에 되돌린다(TP4002c-R06 — 사람 값으로 바꾼 자동 약어 문자열도 자동으로)
      const top = hist[hist.length - 1];
      if (top && (edit.restores || (top.name === undefined && top.abbr === was.abbr && top.auto === was.auto))) {
        hist.pop();
        return out(top.abbr, top.auto, hist);
      }
      return out(was.abbr, was.auto, hist);
    }
    let i = hist.length - 1;
    while (i >= 0 && hist[i]!.abbr !== edit.abbr) i -= 1;
    const auto = i >= 0 ? hist[i]!.auto : !edit.abbr.trim();
    if (i >= 0) hist.splice(i, 1);
    return out(edit.abbr, auto, hist);
  }
  const top = prev.mark.prev[prev.mark.prev.length - 1];
  const rec: DictAbbrState = {
    ...(edit.prevName !== undefined ? { ...was, name: edit.prevName, ...(edit.prevKeep ? { keep: true } : {}) } : was),
    ...(edit.prevSnap ? { snap: { ...edit.prevSnap } } : {}),
  };
  const same = top && top.abbr === rec.abbr && top.auto === rec.auto && top.name === rec.name && !!top.keep === !!rec.keep && sameSnap(top.snap, rec.snap);
  const hist = edit.rec === false || same ? [...prev.mark.prev] : [...prev.mark.prev, rec].slice(-DICT_ABBR_PREV_MAX);
  if (edit.abbr === undefined) return out(was.abbr, was.auto, hist);
  return out(edit.abbr, !edit.abbr.trim(), hist);
}
/** 보정 기록에 표시 · 기록을 쓴다(수정 2의 사람 표시 '@abbr'는 지운다) — 새 객체 */
export function dictAbbrMarkSet<T extends Record<string, string>>(fixed: T, mark: DictAbbrMark): T {
  const out: Record<string, string> = { ...fixed, [DICT_FIX_ABBR_AUTO]: mark.auto ? '1' : '0' };
  delete out[DICT_FIX_ABBR];
  const cell = (s: DictAbbrState): unknown[] => {
    const base = s.name !== undefined ? (s.keep ? [s.abbr, s.auto ? 1 : 0, s.name, 1] : [s.abbr, s.auto ? 1 : 0, s.name]) : [s.abbr, s.auto ? 1 : 0];
    if (!s.snap) return base;
    // 덩어리가 있으면 다섯째 칸(TP4002c-R04) — 이름 · 유지 자리는 비워도 null · 0으로 채운다
    return [s.abbr, s.auto ? 1 : 0, s.name ?? null, s.name !== undefined && s.keep ? 1 : 0, [s.snap.name, s.snap.dg, s.snap.type, s.snap.len, s.snap.scale, s.snap.keep ? 1 : 0]];
  };
  if (mark.prev.length) out[DICT_FIX_ABBR_PREV] = JSON.stringify(mark.prev.map(cell));
  else delete out[DICT_FIX_ABBR_PREV];
  return out as T;
}

export interface DictCodeMeta {
  /** 사전에 있는 코드면 ID */
  id: string | null;
  /** 코드 도메인 길이(끝 숫자) · 도메인 이름 */
  len: number | null;
  dom?: string;
  /** 도메인의 타입 · 허용값 원문, 도메인이 없으면 코드의 자체 규격 — 신청 검사와 같은 규격을 만든다(없으면 길이만 꼭 맞게 본다) */
  dataType?: string;
  allowed?: string;
  ownType?: string | null;
  ownLength?: number | null;
  vals: ReadonlyArray<{ v: string; nm: string; ord: number }>;
  /**
   * 이 묶음(파일)에 있는 이 코드의 코드값(T-P3-G6F1) — 신청 목록은 저장 값 + 파일 행 병합이라 파일에 있는 값은 저장 값을 덮는다.
   * 흘려 판정(worker · API)이 채운다. 없으면 판정하는 행의 값만 덮는 것으로 본다(classifyDictRows는 행에서 스스로 만든다).
   */
  fileVals?: ReadonlySet<string>;
}
export interface DictBatchCtx extends CheckCtxInput {
  /** 결재 중 항목 + 문서 ID(domain CheckOpenItem.docId — 보류 해제용, 볼 수 없는 문서도. worktree 접합 때문에 여기서 한 번 더 적는다) */
  open?: ReadonlyArray<CheckOpenItem & { docId?: string }>;
  /** 코드값 파일: 코드 이름 → 사전의 코드 */
  codes?: Readonly<Record<string, DictCodeMeta>>;
  /**
   * 기준본 범위(서버 내려받기 기록) — 파일에 없는 항목은 ‘파일에서 빠짐’. ver = 기준본(내려받은) 버전, curVer = 지금 사전 버전(미사용 신청의 기대 버전 — TP3101-03,
   * 없으면 ver).
   */
  baseline?: ReadonlyArray<{ itemId: string; ver: number; curVer?: number | null; values: DictRowValuesR }>;
  /**
   * 같은 항목 ID의 수정 예약(TP3101-01 — dict.item_reservations res = edit: 결재 진행 중인 변경 · 미사용 · 삭제, 자기 묶음 문서는 뺀다). 키 = 항목 ID.
   * docId = 그 문서 ID(보류 해제용 — 항상), doc = 화면 신청번호(판정하는 사람이 볼 수 있을 때만 — canUserSeeDoc, 아니면 null).
   */
  edits?: Readonly<Record<string, { docId: string; doc: string | null }>>;
}
export interface DictRowJudgement {
  n: number;
  r: number | null;
  itemId: string | null;
  /** 기준본(파일 숨김 열) 버전 — 3방향 비교 · 화면 ‘V2 → V3’ */
  itemVer: number | null;
  /** 신청에 쓰는 현재 사전 버전(TP3101-03 — 결재 기대 버전). 짝지은 항목이 없으면 null */
  curVer: number | null;
  st: DictRowStateR;
  rule: string | null;
  bad: string | null;
  why: string;
  probs: string[] | null;
  /** 화면 신청번호(볼 수 있는 문서만) */
  doc: string | null;
  /** 보류 해제용 문서 ID(dict_batch_holds.wait_doc — 볼 수 없는 문서도, TP3101-01). 결재 대기 · 선행 승인 외에는 null */
  waitDoc: string | null;
  /** 용어: 판정에 쓴 분해(고른 후보 또는 기본 분해 — 결재 항목 parts, TP3101-02). 분해하지 않았으면 null */
  parts: string[] | null;
  warn: string | null;
  /** 선행 승인 단어 */
  word: string | null;
  old: DictRowValuesR | null;
  three: DictThreeR[] | null;
  /** 자동 병합한 칸(파일 값 → 현재 값) — 저장은 packThree로 three 칸에 함께(TP3111-01) */
  merged?: DictThreeR[];
  cands: string[] | null;
  /** 판정 뒤 값(용어 약어 · 도메인명 계산, 버전 충돌 병합) */
  values: DictRowValuesR;
  /**
   * X-NAMEDUP이 사전의 같은 이름 항목 때문이면 그 항목 ID(BH-excel-import-088 ‘기존 항목({ID}) 변경으로’ — F-1324, 목업 setErr dupOf).
   * 파일 안 겹침 · 그 밖 오류는 없음(칸 자체가 없거나 null)
   */
  dupOf?: string | null;
}

/** checkItem 같은 이름 문구(dict-check ‘같은 이름이 사전에 있음({id}) — 변경으로’)에서 항목 ID */
const SAME_NAME_RE = /^같은 이름이 사전에 있음\((.+)\) — 변경으로$/;

const NOT_BLOCK = /승인 전 단어|구성 단어 미승인/;
const gridF = (kind: DictBatchKindR, f: string | undefined): string | null => (!f ? null : kind === 'term' && f === 'abbr' ? 'name' : f);

/** 행 값 → 결재 검사 항목(재검사 짝 peers용 — rowItem과 같은 모양, 항목 ID는 넣지 않는다) */
export const dictRowItem = (kind: DictBatchKindR, v: DictRowValuesR, parts: string[] | null = null): CheckItemP => rowItem(kind, v, null, parts);

/** 행 값 → 결재 검사 항목(목업 rowItem) */
function rowItem(kind: DictBatchKindR, v: DictRowValuesR, cur: DictRowCurrent | null, parts: string[] | null): CheckItemP {
  const base: CheckItemP = { kind, name: (v.name ?? '').trim(), abbr: (v.abbr ?? '').trim(), desc: v.desc ?? '' };
  if (cur) Object.assign(base, { op: 'change', id: cur.id });
  if (kind === 'term') base.dom = (v.dom ?? '').trim();
  if (kind === 'term' && parts) base.parts = parts;
  if (kind === 'word') base.eng = v.eng ?? '';
  return base;
}

/** 코드의 저장 값 → Map(한 번만 — 한 그룹에 몰린 10만 행이 행마다 값 목록을 훑지 않게, TP3101-05) */
const VALS = new WeakMap<DictCodeMeta, Map<string, { v: string; nm: string; ord: number }>>();
function storedVals(meta: DictCodeMeta): Map<string, { v: string; nm: string; ord: number }> {
  let m = VALS.get(meta);
  if (!m) VALS.set(meta, (m = new Map(meta.vals.map((x) => [x.v, x] as const))));
  return m;
}

/** 사전 코드의 규격 — 10만 행이 같은 코드여도 한 번만 만든다 */
const SPECS = new WeakMap<DictCodeMeta, { spec: CodeSpec | null }>();
function metaSpec(m: DictCodeMeta): CodeSpec | null {
  let hit = SPECS.get(m);
  if (!hit) {
    const spec = m.dom || m.ownType
      ? codeSpecOf({ dom: m.dom, domain: { dataType: m.dataType, length: m.len, allowed: m.allowed }, ownType: m.ownType, ownLength: m.ownLength })
      : m.len ? ({ label: '도메인', length: m.len, fit: 'exact', allowed: null } satisfies CodeSpec) : null;
    SPECS.set(m, (hit = { spec }));
  }
  return hit.spec;
}

/** 저장 값 중 검수 기준 글자 규칙에서 막히는 것(코드 · 기준 판마다 한 번 — 3만 행이 한 그룹이어도 값 목록을 한 번만 훑는다) */
const STORED_BLOCKS = new WeakMap<DictCodeMeta, { pol: CheckPolicy; list: Array<{ v: string; msg: string }> }>();
function storedRuleBlocks(meta: DictCodeMeta, pol: CheckPolicy): Array<{ v: string; msg: string }> {
  const hit = STORED_BLOCKS.get(meta);
  if (hit && hit.pol === pol) return hit.list;
  const list = meta.vals.flatMap((x) => [...ruleProblems('code', 'value', x.v, pol), ...ruleProblems('code', 'valueName', x.nm, pol)]
    .filter((p) => p.lvl === 'block').map((p) => ({ v: x.v, msg: p.msg })));
  STORED_BLOCKS.set(meta, { pol, list });
  return list;
}

/**
 * 코드값 행 자기 검사(파일 규칙 · 없는 코드 · 규격 · 글자 규칙 — 코드 그룹 오류 · 같은 값 겹침 전까지). 오류면 판정, 통과면 null.
 * 이 검사를 통과한 행만 신청 목록(dictBatchPlan → toRequestItems)에 들어가 저장 값을 덮는다 — classifyDictRows의 fileVals도 이 행들로만(재리뷰 1 · G6F1-01)
 */
function codeSelfErr(input: DictRowInput, ctx: DictBatchCtx, out: DictRowJudgement): DictRowJudgement | null {
  if (input.fileRule) return err(out, input.fileRule.rule, input.fileRule.bad, input.fileRule.why);
  const v = (input.values.v ?? '').trim();
  const nm = input.values.nm ?? '';
  const meta = ctx.codes?.[(input.values.grp ?? '').trim()];
  // 엑셀에는 영문 코드명 열이 없어 새 코드 그룹은 신청할 수 없다 — 신청에서 막히기 전에 검증에서 알린다(T-P3-111)
  if (!meta?.id) return err(out, 'X-CHECK', 'grp', '사전에 없는 코드입니다 — 새 코드는 [표준 신청]에서 먼저 신청하세요');
  // 무규격 코드(도메인 · 자체 규격 · 길이 모두 없음)에 값을 더하거나 이름을 바꾸는 행은 막는다 — 사전 표와 같은 문구(F-1205 · F-1184). 바뀐 것 없는 행은 그대로 동일
  if (!codeHasSpec(meta)) {
    const was = storedVals(meta).get(v);
    if (!was || String(was.nm) !== nm) return err(out, 'X-CHECK', 'grp', CODE_NO_SPEC_WHY);
  }
  // 신청 검사(checkItem)와 같은 규격 · 같은 함수(T-P3-901). 꼭 맞는 길이의 문구만 목업 글을 쓴다
  const spec = metaSpec(meta);
  const bad = codeValueProblems([{ v, nm }], spec)[0];
  if (bad && v && spec && !codeValueFits(v, spec))
    return err(out, 'CV-LEN', 'v', spec.fit === 'exact' ? `코드값 '${v}'는 ${v.length}자리 — ${meta.dom ? `도메인 ${meta.dom}은` : '도메인 길이는'} ${spec.length}자리` : bad);
  // 이름을 채워도 남는 문제면 값 칸, 아니면 이름 칸
  if (bad) return err(out, 'X-CHECK', bad === codeValueProblems([{ v, nm: '-' }], spec)[0] ? 'v' : 'nm', bad);
  // 검수 기준 글자 규칙(코드값 · 코드값명) — 신청 검사(checkItem → itemRuleProblems)와 같은 함수 · 같은 문구. 막는 것(차단)만 오류로 — 신청에서 400이 나기 전에 미리보기에서(T-P3-G6F1)
  const pol = ctx.policy;
  const rb = pol ? [...ruleProblems('code', 'value', v, pol), ...ruleProblems('code', 'valueName', nm, pol)].filter((p) => p.lvl === 'block') : [];
  if (rb.length) {
    const msgs = rb.map((p) => p.msg);
    return err(out, dictBatchRuleOf(msgs[0]!), rb[0]!.field === 'value' ? 'v' : 'nm', msgs[0]! + (msgs.length > 1 ? ` 외 ${msgs.length - 1}건` : ''), msgs);
  }
  return null;
}

function judgeCode(input: DictRowInput, ctx: DictBatchCtx, dupOf: { r: number | null; nm: string } | null, out: DictRowJudgement): DictRowJudgement {
  const self = codeSelfErr(input, ctx, out);
  if (self) return self;
  const v = (input.values.v ?? '').trim();
  const nm = input.values.nm ?? '';
  const meta = ctx.codes![(input.values.grp ?? '').trim()]!;
  const pol = ctx.policy;
  // 신청 목록은 저장 값 + 파일 행 병합(신청 검사 fillCodeValues · toRequestItems) — 파일이 덮지 않는 저장 값이 막히면 이 코드의 신청은 400이다.
  // 검증에서 같은 규칙 · 같은 차단 수준으로 보고 코드 그룹 칸 오류로 드러낸다(07 E3 · T-P3-G6F1)
  const off = pol ? storedRuleBlocks(meta, pol).filter((x) => x.v !== v && !meta.fileVals?.has(x.v)) : [];
  if (off.length) {
    const msgs = off.map((x) => `기존 코드값 '${x.v}'(파일에 없음) — ${x.msg}`);
    return err(out, dictBatchRuleOf(off[0]!.msg), 'grp', msgs[0]! + (msgs.length > 1 ? ` 외 ${msgs.length - 1}건` : ''), msgs);
  }
  if (dupOf) return err(out, 'CV-DUP', 'v', `코드값 '${v}'가 ${dupOf.r ?? '—'}행(${dupOf.nm})에도 있음 — 한 코드 안에서 한 번만`);
  const stored = storedVals(meta).get(v);
  // 검수 기준 경고(lvl warn — 코드값 · 코드값명 글자 규칙)는 막지 않고 행 warn에(F-1264-02) — 신청 때 ackWarn으로 확인. 바뀐 것 없음(same)은 신청하지 않아 싣지 않는다
  const warns = pol ? [...ruleProblems('code', 'value', v, pol), ...ruleProblems('code', 'valueName', nm, pol)].filter((p) => p.lvl === 'warn') : [];
  const warn = warns.length ? warns.map((p) => p.msg).join(' · ') : null;
  if (stored && String(stored.nm) !== nm) return { ...out, st: 'chg', old: { nm: stored.nm }, why: '코드값명 변경', warn };
  return { ...out, st: stored ? 'same' : 'new', why: stored ? '바뀐 것 없음(현재 사전과 같음)' : '새 코드값', warn: stored ? null : warn };
}

function err(out: DictRowJudgement, rule: string, bad: string | null, why: string, probs?: string[]): DictRowJudgement {
  return { ...out, st: 'err', rule, bad, why, probs: probs && probs.length > 1 ? probs : null };
}

/**
 * 행 하나 판정(목업 rejudge) — 파일 규칙 → (코드값) → 용어 분해(후보 여러 개면 후보 선택 · 미등록 단어 오류 · 약어 계산) → 버전 충돌(3방향) →
 * 같은 값이면 동일 → 신규 단어 · 도메인이 다른 신청에 진행 중이면 결재 대기 → 결재 재검사와 같은 checkItem(막음 = 오류, 같은 항목 신청 중 = 보류) →
 * 승인 전 단어 = 선행 승인 → 신규 · 변경(경고는 신청 때 확인).
 */
export function classifyDictRow(input: DictRowInput, ctx: DictBatchCtx, codeDup: { r: number | null; nm: string } | null = null): DictRowJudgement {
  const kind = input.kind;
  const cur = input.cur ?? null;
  const values: DictRowValuesR = { ...input.values };
  const out: DictRowJudgement = {
    n: input.n, r: input.r, itemId: input.itemId ?? cur?.id ?? null, itemVer: input.itemVer ?? null, curVer: cur?.ver ?? null, st: 'new', rule: null, bad: null, why: '',
    probs: null, doc: null, waitDoc: null, parts: null, warn: null, word: null, old: null, three: null, cands: null, values,
    ...(input.merged?.length ? { merged: [...input.merged] } : {}),
  };
  if (input.fileRule) return err(out, input.fileRule.rule, input.fileRule.bad, input.fileRule.why);
  if (kind === 'code') return judgeCode(input, ctx, codeDup, out);
  if (kind === 'domain') {
    const calc = rowDomainName(values, cur?.values.name, ctx.policy);
    const given = (values.name ?? '').trim();
    // 적힌 이름 그대로 판정(TP4002c-01 — 목업 412 · 723) — 이미 있는 항목의 지금 이름 · 쉼표 소수점 꼴(31 §6 Q3)은 계산 값과 같은 것으로 본다
    const asIs = (!!input.keepName || !!input.nameAsIs) && !!given && given !== domainNameOf(values) && !(cur && given === (cur.values.name ?? ''));
    values.name = input.keepName && values.name ? values.name : asIs ? given : calc;
    // 자동 계산 약어(TP4002b-03 · R03) — 바뀐 분류 단어로 처음부터 다시 짓는다
    if (input.abbrAuto) values.abbr = '';
    // 적힌 이름이 계산 값과 다르면 약어도 그 이름을 따른다(목업 5행 건수N5 · CNT_N5) — 이름에서 끝(타입 · 길이)을 뗀 앞부분을 분류 단어로 본다
    values.abbr = rowDomainAbbr(asIs && given !== calc ? { ...values, dg: domainNamePrefix(given, values, ctx.policy) } : values, cur, ctx.dict);
    if (asIs && given !== calc) return err(out, 'D-NAMERULE', 'name', `도메인명 '${given}' ≠ 분류+타입+길이 '${calc}'`);
  }
  const name = (values.name ?? '').trim();

  // 용어 약어는 계산 값 — 이름이 저장된 것과 다르면 다시 나눈다. 쓴 분해는 결재 항목 parts로 실어 결재 재검사(checkItem)가 같은 분해로 판정한다(TP3101-02)
  let pend: string | null = null;
  if (kind === 'term' && name && (!cur || name !== cur.values.name)) {
    const cs = decomposeCandidates(name, ctx);
    if (cs.length > 1) {
      const c = input.pick != null ? cs[input.pick] : undefined;
      if (!c) return { ...out, st: 'pick', cands: cs.map(candText), why: `분해 후보 ${cs.length}개(MD-09)` };
      values.abbr = c.abbr;
      pend = c.pending[0] ?? null;
      out.parts = [...c.parts];
    } else {
      const dc = decomposeName(name, ctx, []);
      // 공백은 단어가 아니다 — 공백만인 조각은 미등록 단어로 세지 않고(이름 칸 규칙 T-SPACE가 사유), 조각 앞뒤 공백도 뺀다(F-1352 · BH-excel-import-076: ‘미등록 단어:   ’ 빈 단어명)
      const unk = dc.parts.filter((p) => p.unknown).map((p) => p.w.trim()).filter(Boolean);
      if (unk.length) return err(out, 'T-UNKWORD', 'name', `미등록 단어: ${unk.join(', ')} — 단어부터 등록하세요`);
      values.abbr = dc.parts.map((p) => p.abbr ?? '').join(ctx.policy?.naming.sep ?? '_');
      pend = dc.parts.find((p) => !p.ok)?.w ?? null;
      out.parts = dc.parts.map((p) => p.w);
    }
  } else if (kind === 'term' && cur) values.abbr = cur.values.abbr ?? '';

  /** 버전 충돌에서 파일 값을 고른 행의 문구 — 검사를 통과하면 분류는 충돌 그대로(신청은 dictBatchPlan이 choice로 넣는다) */
  let picked: string | null = null;
  if (cur) {
    const fields = kind === 'term' ? [...DICT_BATCH_CMP_R.term, 'abbr' as const] : DICT_BATCH_CMP_R[kind];
    if (input.itemVer != null && input.itemVer < cur.ver && input.base) {
      const { merged, clash } = threeWay(input.base, cur.values, values, fields);
      if (clash.length) {
        // 파일 값을 골라도 3방향 값은 남긴다 — 고른 뒤에도 선택을 바꿀 수 있다(목업 670 · 698, T-P3-111)
        out.three = clash.map((f) => ({ field: f, base: input.base![f] ?? '', cur: cur.values[f] ?? '', file: values[f] ?? '' }));
        const why = `내려받은 뒤 ${clash.map((f) => LABEL[f] ?? f).join('·')} 변경(V${input.itemVer} → V${cur.ver})`;
        if (input.choice !== 'file') return { ...out, st: 'conflict', why };
        picked = `${why} — 파일 값으로 변경 신청`;
      }
      for (const f of fields) {
        if (clash.includes(f)) continue;
        const was = values[f] ?? '';
        const now = merged[f] ?? '';
        if (now !== was) out.merged = [...(out.merged ?? []).filter((m) => m.field !== f), { field: f, base: input.base[f] ?? '', cur: now, file: was }];
        values[f] = now;
      }
    }
    const old: DictRowValuesR = {};
    for (const f of fields) if ((values[f] ?? '') !== (cur.values[f] ?? '')) old[f] = cur.values[f] ?? '';
    if (!Object.keys(old).length) return { ...out, st: 'same', why: '바뀐 것 없음(파일 값 = 현재 사전)' };
    out.old = old;
  }

  // 신규 단어 · 도메인의 이름이 다른 신청에 진행 중 — 결재 재검사의 ‘신청 중’ 대신 결재 대기(목업 rejudge)
  if (!cur && kind !== 'term') {
    const o = (ctx.open ?? []).find((x) => x.item.kind === kind && x.item.name === name && (x.item.op ?? 'add') === 'add');
    if (o) {
      const same = !o.item.abbr || o.item.abbr === (values.abbr ?? '');
      const why = `${o.doc ?? '다른 신청'} 진행 중(${same ? '같은 내용' : `다른 내용: ${o.item.abbr}`})${same ? '' : ' — 고친 값 보류'}`;
      return { ...out, st: same ? 'waitSame' : 'waitDiff', doc: o.doc, waitDoc: same ? null : (o.docId ?? o.doc), why };
    }
  }

  // 엑셀 문맥(groupRef) — 도메인그룹 칸이 그룹 이름뿐이어도 통과(F-1205 · TP6G7C1-RR1-01). 그 묶음의 신청 · 반영 재검사도 같은 문맥으로 본다(api item-check)
  const probs: CheckProblem[] = checkItem(rowItem(kind, values, cur, out.parts), { ...ctx, groupRef: true, batch: input.peers ?? [], ...(cur ? { self: cur.id } : {}) });
  const blocks = probs.filter((p) => p.lvl === 'block' && !NOT_BLOCK.test(p.msg));
  // 같은 항목 ID를 다른 신청이 고치는 중(수정 예약) — 결재 때 예약 충돌로 막히는 대신 보류(목업 rejudge 371 · 07 E2). 다른 막는 문제가 있으면 오류에 함께
  const ed = cur ? ctx.edits?.[cur.id] : undefined;
  if (ed && !blocks.length) return { ...out, st: 'waitDiff', doc: ed.doc, waitDoc: ed.docId, why: `${ed.doc ?? '다른 신청'} 진행 중(같은 항목의 다른 변경) — 고친 값 보류` };
  if (blocks.length) {
    const msgs = blocks.map((p) => p.msg);
    if (ed) msgs.push(ed.doc ? `${ed.doc}에서 같은 항목을 신청 중` : '같은 항목으로 다른 신청이 진행 중입니다');
    const rule = dictBatchRuleOf(msgs[0]!);
    const res = err(out, rule, gridF(kind, blocks[0]!.f ?? RULE_FIELD[rule]), msgs[0]! + (msgs.length > 1 ? ` 외 ${msgs.length - 1}건` : ''), msgs);
    const dup = rule === 'X-NAMEDUP' && !cur ? SAME_NAME_RE.exec(msgs[0]!)?.[1] : undefined;
    return dup ? { ...res, dupOf: dup } : res;
  }
  if (pend) {
    const o = (ctx.open ?? []).find((x) => x.item.kind === 'word' && x.item.name === pend);
    const doc = o?.doc ?? null;
    return { ...out, st: 'pre', word: pend, doc, waitDoc: o ? (o.docId ?? o.doc) : null, why: `단어 ‘${pend}’ 승인 후 재검증${doc ? `(${doc})` : ''}` };
  }
  const warns = probs.filter((p) => p.lvl === 'warn' && !NOT_BLOCK.test(p.msg));
  const res: DictRowJudgement = { ...out, st: picked ? 'conflict' : cur ? 'chg' : 'new', why: picked ?? (cur ? '변경' : '신규') };
  if (warns.length) {
    res.warn = warns.map((p) => p.msg).join(' · ');
    if (warns.some((p) => /비슷한 약어/.test(p.msg))) res.rule = 'W-SIMABBR';
    res.why += ' · 경고 있음(신청 시 확인)';
  }
  return res;
}

/**
 * 파일 전체 판정 — 같은 항목 ID 두 행(둘 다 X-DUPID) · 파일 안 같은 이름(뒤 행 X-NAMEDUP) · 코드 안 같은 값(뒤 행 CV-DUP)을 Map으로 보고
 * 행마다 classifyDictRow, 끝에 기준본 범위에서 빠진 항목을 ‘파일에서 빠짐’ 행으로 붙인다(순번 이어서 · 파일 행 번호 없음).
 */
export function classifyDictRows(rows: readonly DictRowInput[], ctx0: DictBatchCtx): DictRowJudgement[] {
  // 코드값 파일: 코드마다 신청에 들어가는 파일 값(fileVals — 자기 검사를 통과한 행만 저장 값을 덮는다, T-P3-G6F1 · 재리뷰 1 01).
  // 코드값은 X-DUPID가 없고(T-P3-117) 같은 값 겹침은 첫 행이 덮으므로 행의 fileRule만 본다
  let ctx = ctx0;
  if (ctx0.codes && rows.some((x) => x.kind === 'code')) {
    const fv = new Map<string, Set<string>>();
    for (const x of rows) if (x.kind === 'code' && !codeSelfErr(x, ctx0, classifyBase(x))) { const g = (x.values.grp ?? '').trim(); (fv.get(g) ?? fv.set(g, new Set()).get(g)!).add((x.values.v ?? '').trim()); }
    ctx = { ...ctx0, codes: Object.fromEntries(Object.entries(ctx0.codes).map(([g, m]) => [g, fv.has(g) ? { ...m, fileVals: new Set([...(m.fileVals ?? []), ...fv.get(g)!]) } : m])) };
  }
  // 항목 ID별 처음 두 행만(TP3101-05 — 같은 ID가 10만 번 반복돼도 누적 배열을 복사하지 않는다). 첫 행은 둘째 행을, 나머지는 첫 행을 가리킨다
  const byId = new Map<string, { first: DictRowInput; second: DictRowInput | null }>();
  for (const x of rows) {
    // F-1178: 코드값 행은 X-DUPID가 없다(한 코드의 여러 값 행이 같은 항목 ID를 쓴다 — 겹침은 CV-DUP)
    if (!x.itemId || x.kind === 'code') continue;
    const t = byId.get(x.itemId);
    if (!t) byId.set(x.itemId, { first: x, second: null });
    else if (!t.second) t.second = x;
  }
  const names = new Set<string>();
  const codeSeen = new Map<string, { r: number | null; nm: string }>();
  const out: DictRowJudgement[] = [];
  for (const x of rows) {
    const twins = x.itemId ? byId.get(x.itemId) ?? null : null;
    let fileRule = x.fileRule ?? null;
    if (!fileRule && twins?.second) {
      const other = twins.first === x ? twins.second : twins.first;
      fileRule = { rule: 'X-DUPID', bad: 'id', why: `같은 항목 ID(${x.itemId})가 ${other.r ?? '—'}행에도 있음 — 행 복사?` };
    }
    if (x.kind === 'code') {
      const key = `${(x.values.grp ?? '').trim()}\u0000${(x.values.v ?? '').trim()}`;
      const j = classifyDictRow({ ...x, fileRule }, ctx, codeSeen.get(key) ?? null);
      if (j.st !== 'err') codeSeen.set(key, { r: x.r, nm: x.values.nm ?? '' });
      out.push(j);
      continue;
    }
    const nameKey = (x.kind === 'domain' ? rowDomainName(x.values, x.cur?.values.name, ctx.policy) : (x.values.name ?? '')).trim();
    if (!fileRule && !x.cur && nameKey && names.has(nameKey)) {
      out.push(err({ ...classifyBase(x), values: { ...x.values } }, 'X-NAMEDUP', 'name', '같이 작성 중인 행과 이름이 겹침'));
      continue;
    }
    const j = classifyDictRow({ ...x, fileRule }, ctx);
    if (nameKey && j.st !== 'err') names.add(nameKey);
    out.push(j);
  }
  const seen = new Set(rows.map((x) => x.itemId ?? x.cur?.id).filter(Boolean));
  let n = rows.reduce((m, x) => Math.max(m, x.n), 0);
  for (const b of ctx.baseline ?? []) {
    if (seen.has(b.itemId)) continue;
    out.push({
      ...classifyBase({ kind: 'term', n: ++n, r: null, values: b.values, itemId: b.itemId, itemVer: b.ver }), curVer: b.curVer ?? b.ver, st: 'missing', why: '기준본에 있었는데 파일에 없음',
      values: { ...b.values },
    });
  }
  return out;
}
const classifyBase = (x: DictRowInput): DictRowJudgement => ({
  n: x.n, r: x.r, itemId: x.itemId ?? x.cur?.id ?? null, itemVer: x.itemVer ?? null, curVer: x.cur?.ver ?? null, st: 'new', rule: null, bad: null, why: '', probs: null, doc: null,
  waitDoc: null, parts: null, warn: null, word: null, old: null, three: null, cands: null, values: x.values,
});

/* ---------- 집계 · 신청 계획 · 결재 항목 ---------- */

export function dictBatchCounts(rows: ReadonlyArray<{ st: DictRowStateR }>): Record<DictRowStateR, number> {
  const c = Object.fromEntries(DICT_ROW_STATES_R.map((s) => [s, 0])) as Record<DictRowStateR, number>;
  for (const x of rows) c[x.st]++;
  return c;
}

export interface DictPlanRow {
  n: number;
  r: number | null;
  st: DictRowStateR;
  itemId: string | null;
  itemVer: number | null;
  /** 신청 기대 버전(판정 DictRowJudgement.curVer — 기준본 버전 itemVer가 아니다, TP3101-03). 변경 · 미사용 항목의 ver */
  curVer: number | null;
  /** 용어: 판정에 쓴 분해(DictRowJudgement.parts) — 결재 항목 parts */
  parts?: readonly string[] | null;
  values: DictRowValuesR;
  choice: 'keep' | 'file' | 'unuse' | null;
  pick: number | null;
  unuseWhy: string | null;
}
export interface DictBatchPlan<T extends DictPlanRow = DictPlanRow> {
  /** 신청 — 신규 · 변경 · 고른 후보 · 파일 값을 고른 충돌 */
  sub: T[];
  /** 미사용 신청 — 파일에서 빠짐 + 미사용 선택(사유 필요) */
  unuse: T[];
  /** 보류 — 다른 내용 결재 중 · 선행 승인 */
  hold: T[];
  /** 제외 — 오류 · 고르지 않은 후보 · 동일 · 같은 내용 결재 중 · 현재 값 유지 충돌 · 무시한 빠짐 */
  ex: T[];
  err: number;
  pickLeft: number;
  unuseNoWhy: number;
}
/** 신청 계획(목업 plan 944줄) */
export function dictBatchPlan<T extends DictPlanRow>(rows: readonly T[]): DictBatchPlan<T> {
  const sub: T[] = [], unuse: T[] = [], hold: T[] = [], ex: T[] = [];
  for (const x of rows) {
    if (x.st === 'new' || x.st === 'chg' || (x.st === 'conflict' && x.choice === 'file') || (x.st === 'pick' && x.pick != null)) sub.push(x);
    else if (x.st === 'missing' && x.choice === 'unuse') unuse.push(x);
    else if (x.st === 'waitDiff' || x.st === 'pre') hold.push(x);
    else ex.push(x);
  }
  return {
    sub, unuse, hold, ex,
    err: ex.filter((x) => x.st === 'err').length,
    pickLeft: ex.filter((x) => x.st === 'pick').length,
    unuseNoWhy: unuse.filter((x) => !(x.unuseWhy ?? '').trim()).length,
  };
}
/** 결재 문서의 행 숫자(domain DictBatchDocSub) */
export function dictBatchDocSub(p: DictBatchPlan): { new: number; chg: number; pick: number; conflict: number; unuse: number; hold: number; ex: number } {
  const c = (st: DictRowStateR) => p.sub.filter((x) => x.st === st).length;
  return { new: c('new'), chg: c('chg'), pick: c('pick'), conflict: c('conflict'), unuse: p.unuse.length, hold: p.hold.length, ex: p.ex.length };
}

/** 엑셀 일괄 결재 항목 — 키 = 파일 행(r<행>) · 코드는 code:<코드 이름>. 코드 변경의 값 목록 병합(저장 값 + 파일 행)은 서버가 반영 때 한다 */
export interface DictBatchItem {
  key: string;
  kind: DictBatchKindR;
  op: DictItemOp;
  id?: string;
  ver?: number;
  name: string;
  abbr?: string;
  eng?: string;
  dom?: string;
  desc?: string;
  /** 미사용 사유 */
  why?: string;
  vals?: Array<{ v: string; nm: string; ord: number }>;
  /** 용어: 판정에 쓴 분해(TP3101-02 — 결재 재검사 checkItem이 같은 분해로 판정, 결재 항목 parts와 같은 칸) */
  parts?: string[];
  /** 이 항목이 된 파일 행 */
  rows: number[];
}
/**
 * 결재 항목(목업 buildItems 916줄) — 묶음 하나 = 결재 문서 하나(batch_part 0). 그 문서 안에서 단어 · 도메인 · 용어는 행 하나 = 항목 하나,
 * 코드값은 코드 그룹 하나 = 항목 하나(목업 957 ‘결재 항목 n건 — 코드 그룹 하나가 결재 항목 하나’ — TP3101-04). 변경 · 미사용의 ver = 현재 버전(curVer, TP3101-03).
 */
export function dictBatchItems(kind: DictBatchKindR, p: DictBatchPlan, codeIds: Readonly<Record<string, { id: string; ver: number }>> = {}): DictBatchItem[] {
  if (kind === 'code') {
    // 그룹 항목에 제자리 추가(TP3101-05 — 한 그룹에 10만 행이 몰려도 배열을 복사하지 않는다)
    const groups = new Map<string, DictBatchItem>();
    for (const x of p.sub) {
      const g = (x.values.grp ?? '').trim();
      let it = groups.get(g);
      if (!it) {
        const id = codeIds[g];
        it = { key: itemKeyOf(kind, x), kind, op: id ? 'change' : 'add', name: g, vals: [], rows: [] };
        if (id) Object.assign(it, { id: id.id, ver: id.ver });
        groups.set(g, it);
      }
      it.vals!.push({ v: x.values.v ?? '', nm: x.values.nm ?? '', ord: Number(x.values.ord ?? 0) || 0 });
      if (x.r != null) it.rows.push(x.r);
    }
    return [...groups.values()];
  }
  const one = (x: DictPlanRow, op: DictItemOp): DictBatchItem => {
    const v = x.values;
    const it: DictBatchItem = { key: itemKeyOf(kind, x), kind, op, name: (v.name ?? '').trim(), rows: x.r == null ? [] : [x.r] };
    if (op !== 'add' && x.itemId) Object.assign(it, { id: x.itemId, ver: x.curVer ?? undefined });
    if (v.abbr) it.abbr = v.abbr;
    if (kind === 'word' && v.eng) it.eng = v.eng;
    if (kind === 'term' && v.dom) it.dom = v.dom;
    if (kind === 'term' && x.parts?.length && op !== 'retire') it.parts = [...x.parts];
    if (v.desc) it.desc = v.desc;
    return it;
  };
  const changed = (x: DictPlanRow) => !!x.itemId && (x.st === 'chg' || x.st === 'conflict');
  return [...p.sub.map((x) => one(x, changed(x) ? 'change' : 'add')), ...p.unuse.map((x) => ({ ...one(x, 'retire'), why: x.unuseWhy ?? '' }))];
}

/* ---------- 왕복 확인(T-P3-117 · 목업 verifyId) ---------- */

/** 실제로 신청해 반영된 제출 행 하나 */
export interface DictVerifySent {
  n: number;
  r: number | null;
  /** 결재 항목 키(dictBatchItems와 같다) — 신규 행의 사전 id는 이 키의 doc_items에서 찾는다 */
  key: string;
  itemId: string | null;
  /** 사용 중지를 신청한 행 */
  retire: boolean;
  /** 올린 값(보정 · 병합 뒤) */
  values: DictRowValuesR;
  /** 이 행이 낸 칸 — 이 칸만 견준다(사용 중지 행은 없음) */
  fields: readonly DictRowFieldR[];
}
/** current = 지금 사전 — null이면 사전에 없음(삭제 보관 포함). 코드값 행은 그 값 한 줄(코드 · 값이 없거나 사용 중지면 null) */
export type DictVerifyRow = Omit<DictVerifySent, 'key'> & { current: { itemId: string; retired: boolean; values: DictRowValuesR } | null };

const itemKeyOf = (kind: DictBatchKindR, x: DictPlanRow): string => (kind === 'code' ? `code:${(x.values.grp ?? '').trim()}` : `r${x.r ?? `n${x.n}`}`);

/**
 * 왕복 확인이 볼 행 — 묶음의 행에서 신청한 것(dictBatchPlan의 sub · unuse) 중 결재 항목이 반영된(applied = 마지막 문서의 status applied 항목 키) 것만.
 * 낸 칸: 변경은 바뀐 칸(행의 old), 신규는 채운 칸, 코드값은 거기에 함께 신청한 순서. 문서의 after(반영 뒤 행 · 병합한 코드값 목록)는 올리지 않은 값까지 담겨 있어 쓰지 않는다.
 */
export function dictVerifySent(kind: DictBatchKindR, rows: ReadonlyArray<DictPlanRow & { old: DictRowValuesR | null }>, applied: ReadonlySet<string>): DictVerifySent[] {
  const p = dictBatchPlan(rows);
  const all: readonly DictRowFieldR[] = [...DICT_BATCH_CMP_R[kind], ...(kind === 'term' || kind === 'word' ? (['abbr'] as const) : [])];
  const sentOf = (x: (typeof rows)[number]): DictRowFieldR[] => {
    const fs = x.old ? (Object.keys(x.old) as DictRowFieldR[]) : [...new Set(all)].filter((f) => (x.values[f] ?? '').trim());
    // 코드값의 순서는 이름만 바꾼 행도 함께 신청된다 — 0이 아닌 숫자일 때만(dictBatchItems ord)
    return kind === 'code' ? [...fs.filter((f) => f !== 'ord'), ...(Number(x.values.ord) ? (['ord'] as const) : [])] : fs;
  };
  const one = (x: (typeof rows)[number], retire: boolean): DictVerifySent => ({
    n: x.n, r: x.r, key: itemKeyOf(kind, x), itemId: x.itemId, retire, values: x.values, fields: retire ? [] : sentOf(x),
  });
  return [...p.sub.map((x) => one(x, false)), ...p.unuse.map((x) => one(x, true))].filter((x) => applied.has(x.key));
}

/** 반영본 확인 — 반영된 행(dictVerifySent)이 낸 칸을 지금 사전과 견준다. 나중 신청이 바꾼 값도 다름이다. diff 0이면 왕복 완료 */
export function dictBatchVerify(kind: DictBatchKindR, rows: readonly DictVerifyRow[]): DictBatchVerify {
  const diffs = rows.flatMap((x): DictBatchVerifyDiff[] => {
    const v = x.values, c = x.current;
    const fields: DictBatchVerifyField[] = [];
    const why: string[] = [];
    if (!c) why.push('사전에 없음');
    else if (x.retire !== c.retired) why.push(`사용상태: 반영본 ${x.retire ? '사용 중지' : '사용'} · 현재 ${c.retired ? '사용 중지' : '사용'}`);
    if (c && !x.retire)
      for (const field of x.fields) {
        const file = (v[field] ?? '').trim(), cur = (c.values[field] ?? '').trim();
        if (file === cur || (field === 'ord' && cur && Number(file) === Number(cur))) continue;
        const label = DICT_ROW_LABELS[kind][field] ?? field;
        fields.push({ field, label, file, cur });
        why.push(`${label}: 반영본 ${file || '(빈 값)'} · 현재 ${cur || '(빈 값)'}`);
      }
    if (!why.length) return [];
    const name = (kind === 'code' ? `${v.grp ?? ''} ${v.v ?? ''}` : (v.name ?? '')).trim();
    return [{ n: x.n, r: x.r, itemId: c?.itemId ?? x.itemId, name, fields, why: `반영본과 다름 — ${why.join(' / ')}` }];
  });
  return { total: rows.length, diff: diffs.length, rows: diffs.slice(0, DICT_BATCH_VERIFY_ROWS_MAX) };
}
