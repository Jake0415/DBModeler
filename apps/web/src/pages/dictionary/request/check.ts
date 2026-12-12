/**
 * 신청 검사 포트(D-036) — 판정은 @neodb/rules checkItem(T-P2-201b — 목업 app.js 1183줄과 같은 판정 · 문구) 하나로. 화면은 규칙을 다시 만들지 않는다.
 * - 사전 문맥(ctx — 사전 항목 · 열린 신청 · 정책 · 분류 · 타입)이 있으면: checkItem 전체 + decomposeName 분해(ready = true)
 * - 문맥이 아직 없으면(서버 미리 검사 API 202b 연결 전): 정책 필드 규칙(itemRuleProblems — 사전이 필요 없는 칸 규칙)만, 분해는 없음(ready = false).
 *   사전이 필요한 판정(같은 이름 · 금칙어 · 약어 겹침 · 미등록 단어 · 도메인 · 분류)은 빈 사전으로 돌리면 틀린 막음이 나오므로 돌리지 않는다 — 신청 때 서버 재검사가 막는다.
 * 202b가 병합되면 dictionaryCheckItems 결과로 ctx를 채워 rulesCheckPort(ctx)를 넘긴다.
 */
import { defaultCheckPolicy, isPrivacyKind, type CheckDictEntry, type CheckItem, type CheckPolicy, type CheckProblem } from '@neodb/domain';
import { checkItem, decomposeName, itemRuleProblems, josa, openForKind, type CheckCtxInput } from '@neodb/rules';
import { failureSentence } from '../../../session/failure';
import type { BasketRow } from './basket';
import { SEC_LABEL, splitSec } from './change';
import { afterOf } from './values';

export type { CheckProblem };

/** 분해 결과 — 구성 단어 · 결합 약어 · 미등록 단어 */
export interface Analysis {
  parts: Array<{ w: string; abbr?: string; unknown?: boolean; basket?: boolean; ok?: boolean; doc?: string }>;
  abbr: string;
  /** 모든 구성 단어가 사전(승인) · 바구니에 있다 — 미등록 · 승인 전이 없을 때만(목업 withBasket dc.ok) */
  ok: boolean;
  /** 미등록 조각 · 승인 전 단어 */
  unknown: string[];
  pending: string[];
  /** 1음절 분해 의심 */
  sus: boolean;
  /** 엔터티 용어: 끝 분류어와 물리 접미 */
  sfx?: { w: string; a: string };
}

export interface DictCheckPort {
  /** 사전 문맥이 붙었나 — false면 화면은 ‘자동 분석 준비 중’ 안내 */
  readonly ready: boolean;
  check(row: BasketRow, batch: readonly BasketRow[]): CheckProblem[];
  analyze(name: string, kind: 'term' | 'entity-term', batch: readonly BasketRow[]): Analysis | null;
}

/** 사전 문맥 — batch · self는 포트가 채운다 */
export type CheckCtx = Omit<CheckCtxInput, 'batch' | 'self'>;

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);

/** 도메인 규격(타입 · 길이 · 허용값) — 같이 낸 코드의 코드값 검사가 본다(T-P3-902) */
type DomainSpec = Partial<Pick<CheckDictEntry, 'dataType' | 'length' | 'allowed'>>;
/** 신청 값에 실린 규격 칸만. 검사 요청의 형식 상한을 넘는 값은 뺀다 — 한 칸 때문에 묶음 전체가 400이 되지 않게 */
function domainSpecOf(a: Readonly<Record<string, unknown>>): DomainSpec {
  const len = a.length;
  return {
    ...(typeof a.dataType === 'string' && a.dataType.length <= 30 ? { dataType: a.dataType } : {}),
    ...(len === null || (typeof len === 'number' && Number.isInteger(len) && len >= 0 && len <= 2_147_483_647) ? { length: len } : {}),
    ...(typeof a.allowed === 'string' && a.allowed.length <= 4000 ? { allowed: a.allowed } : {}),
  };
}
/**
 * 사전 항목 + 바구니에서 더하거나 바꾸는 도메인의 최종 규격 — 코드값 검사가 지금 사전 값 대신 이것을 본다(서버 batchDomains와 같게).
 * 이름을 바꾸는 도메인은 옛 이름으로 적은 코드도 새 규격.
 */
export function withBasketDomains(dict: readonly CheckDictEntry[], rows: readonly BasketRow[]): CheckDictEntry[] {
  const out = new Map<string, CheckDictEntry>();
  for (const r of rows) {
    if (r.kind !== 'domain' || (r.op !== 'add' && r.op !== 'change')) continue;
    const orig = r.op === 'change' ? dict.find((x) => x.kind === 'domain' && x.id === r.id) : undefined;
    const { name, dataType, length, allowed } = toCheckItem(r);
    const e: CheckDictEntry = {
      ...(orig ?? { abbr: '' }),
      id: r.id ?? `new:${r.key}`, kind: 'domain', name, ver: 1, status: 'active',
      ...(dataType !== undefined ? { dataType } : {}), ...(length !== undefined ? { length } : {}), ...(allowed !== undefined ? { allowed } : {}),
    };
    if (orig && orig.name !== name) out.set(orig.name, { ...e, name: orig.name });
    out.set(name, e);
  }
  return out.size ? [...out.values(), ...dict.filter((x) => x.kind !== 'domain' || !out.has(x.name))] : [...dict];
}

/**
 * 바구니 행 → 검사 입력(CheckItem). 신청 본문과 같은 값(values.ts afterOf — 변경은 바뀐 뒤 값)에서 만든다 — 서버 toCheckItem(dict-check.ctx.ts)이 신청 after를 읽는 방식 그대로.
 * 바뀌지 않은 약어 · 도메인은 지금 값(행 칸)을 싣는다(rules mergedOf). 도메인그룹(dg)은 서버 칸이 없어 신청에는 없고 화면 규칙 검사에만 쓴다.
 */
export function toCheckItem(r: BasketRow): CheckItem & DomainSpec {
  const a = (r.op === 'change' || r.op === 'add' ? afterOf(r) : undefined) ?? {};
  const o: CheckItem & DomainSpec = { key: r.key, kind: r.kind, op: r.op, name: str(a.name)?.trim() || r.name };
  if (r.id) o.id = r.id;
  if (r.kind === 'class') {
    const fw = str(a.fw);
    const group = str(a.groupId);
    const desc = str(a.description);
    return { ...o, ...(fw !== undefined ? { fw } : {}), ...(group !== undefined ? { group } : {}), ...(desc !== undefined ? { desc } : {}) };
  }
  o.abbr = str(a.abbr)?.trim() || (r.abbr ?? '');
  const dom = str(a.dom) ?? r.dom;
  if (dom) o.dom = dom;
  const eng = str(a.eng);
  if (eng !== undefined) o.eng = eng;
  const desc = str(a.description);
  if (desc !== undefined) o.desc = desc;
  const syn = strs(a.synonyms);
  if (syn) o.syn = syn;
  const forbid = strs(a.forbidden);
  if (forbid) o.forbid = forbid;
  if (typeof a.isFormat === 'boolean') o.isFormat = a.isFormat;
  // 적용 범위(F-414 · F-801) — 신청 값 그대로 codeScope · sys(rules가 finalDictScope → dictScopeProblems로 판정), 도메인 전용 타입 판정은 scope = 시스템 코드
  if (a.scope === 'common' || a.scope === 'system') o.codeScope = a.scope;
  if ('targetSystem' in a) o.sys = str(a.targetSystem) ?? '';
  if (r.kind === 'domain' && a.scope) o.scope = a.scope === 'system' ? (str(a.targetSystem) ?? '') : '공통';
  if (r.kind === 'domain') {
    const dg = r.chg?.['도메인그룹']?.[1] ?? r.vals?.group;
    if (dg) o.dg = dg;
    Object.assign(o, domainSpecOf(a));
    // 개인정보 구분 · 암호화(T-P3-803) — 고유식별 · 민감인데 암호화가 없으면 security 칸 경고
    if (isPrivacyKind(a.privacyKind)) o.privacyKind = a.privacyKind;
    if (typeof a.encrypted === 'boolean') o.encrypted = a.encrypted;
    // 변경은 바뀐 쪽만 신청에 실으므로(TP3803-02) 판정은 폼의 최종 값으로 — 이미 암호화된 도메인에 경고하지 않는다
    const sec = r.op === 'change' ? r.chg?.[SEC_LABEL]?.[1] : undefined;
    if (sec !== undefined) {
      const f = splitSec(sec);
      o.privacyKind = f.kind;
      o.encrypted = f.enc !== 'none';
    }
  }
  if (r.kind === 'code') {
    if (r.codeVals?.length) o.vals = r.codeVals.map((x) => ({ v: x.value, nm: x.meaning, ...(x.parentValue ? { parent: x.parentValue } : {}) }));
    if (typeof a.ownType === 'string') o.ownType = a.ownType;
    if (typeof a.ownLength === 'number') o.ownLength = a.ownLength;
  }
  return o;
}

/**
 * 항목 검사(checkItem)로 볼 수 있는 행 — 도메인분류의 변경 · 사용 중지는 checkItem에 판정이 없다(자기 이름을 ‘같은 이름’으로 막는다).
 * 담을 때 rules classProblems로 봤고(도메인 그룹 · 분류 화면) 신청 때 서버가 다시 본다.
 */
export const checkable = (r: BasketRow): boolean => r.kind !== 'class' || r.op === 'add';

/**
 * 사전 문맥으로 검사 — ctx가 null이면 정책 필드 규칙만(위 설명).
 * saved = 저장된 지금 검수 기준(useCheckPolicy) — 문맥의 기준은 세션에 한 번만 읽은 값이라 이것이 앞선다. 둘 다 없을 때만 기본값
 */
export function rulesCheckPort(ctx0: CheckCtx | null, saved?: CheckPolicy | null): DictCheckPort {
  const pol = saved ?? ctx0?.policy ?? defaultCheckPolicy();
  const ctx = ctx0 && { ...ctx0, policy: pol };
  if (!ctx)
    return {
      ready: false,
      check: (row) => (row.kind === 'class' || row.op === 'retire' || row.op === 'delete' || !row.name.trim() ? [] : itemRuleProblems({ ...toCheckItem(row), kind: row.kind === 'entity-term' ? 'term' : row.kind }, pol)),
      analyze: () => null,
    };
  return {
    ready: true,
    check(row, batch) {
      if (row.op === 'retire' || row.op === 'delete' || !checkable(row)) return [];
      const it = toCheckItem(row);
      const others = batch.filter((b) => b.key !== row.key).map(toCheckItem);
      // TPG6F34-03: 결재 중 항목은 서버와 같은 종류 필터(openForKind)로 — 동명 다른 종류 문서의 신청번호를 고르지 않는다
      const ps = checkItem(it, { ...ctx, ...(it.kind === 'code' ? { dict: withBasketDomains(ctx.dict, batch) } : {}), ...(ctx.open ? { open: openForKind(ctx.open, it.kind) } : {}), batch: others, ...(row.op === 'add' || !row.id ? {} : { self: row.id }) });
      // 코드값을 바꾸지 않는 코드 변경 — 지금 값은 서버가 채워 검사한다. 화면에는 목록이 없으므로 ‘코드값이 없음’으로 막지 않는다
      return it.kind === 'code' && row.op === 'change' && it.vals === undefined ? ps.filter((p) => p.f !== 'vals') : ps;
    },
    analyze(name, kind, batch) {
      const n = name.trim();
      if (!n) return null;
      const sfx = kind === 'entity-term' ? pol.model.entitySuffix.filter((x) => x.w).find((x) => n.endsWith(x.w) && n.length > x.w.length) : undefined;
      const head = sfx ? n.slice(0, -sfx.w.length) : n;
      const words = batch.filter((b) => b.kind === 'word').map(toCheckItem);
      const dc = decomposeName(head, { ...ctx, batch: words }, words);
      const sep = pol.naming.sep;
      const inBatch = new Set(words.map((w) => w.name));
      // 승인 전(결재 중 추가) 단어는 그 신청번호를 붙인다 — 목업 analyse ‘{단어}(승인 전 · {문서})’. 볼 수 없는 문서(doc null)는 번호 없이
      const openDoc = (w: string) => ctx?.open?.find((o) => o.item.kind === 'word' && o.item.name === w && o.doc)?.doc ?? undefined;
      const parts = dc.parts.map((p) => {
        const doc = !p.unknown && p.ok === false ? openDoc(p.w) : undefined;
        return { ...p, ...(inBatch.has(p.w) ? { basket: true } : {}), ...(doc ? { doc } : {}) };
      });
      const unknown = parts.filter((p) => p.unknown).map((p) => p.w);
      const pending = parts.filter((p) => !p.unknown && p.ok === false).map((p) => p.w);
      const abbr = parts.map((p) => p.abbr || '?').join(sep) + (sfx ? sep + sfx.a : '');
      return { parts, abbr, ok: !unknown.length && !pending.length, unknown, pending, sus: dc.sus, ...(sfx ? { sfx: { w: sfx.w, a: sfx.a } } : {}) };
    },
  };
}

/** D-036: 사전 문맥(202b 서버 미리 검사)이 붙기 전 기본 — 정책 필드 규칙만 */
export const DEFAULT_CHECK: DictCheckPort = rulesCheckPort(null);

export const blocking = (ps: readonly CheckProblem[]) => ps.filter((p) => p.lvl === 'block');

/**
 * 담기를 막는 첫 문제 → 알림 문구. 진행 중인 다른 신청과 같은 이름이면 목업 add 593줄 문구(그 신청을 열어 보라는 안내)로 —
 * 화면 검사(문맥의 결재 중 항목)든 서버 검사든 같은 글(BH-dictionary-131)
 */
export function addBlockText(name: string, msg: string): string {
  const open = /^([^ ]+)에서 같은 이름을 신청 중$/.exec(msg);
  return open ? `‘${name}’${josa(name, '은/는').slice(name.length)} ${open[1]}에서 신청 중입니다 — 그 신청 내용을 열어 보세요(조회 전용)` : msg;
}
export const warnings = (ps: readonly CheckProblem[]) => ps.filter((p) => p.lvl === 'warn');

/* ---------- 서버 미리 검사(dictionaryCheckItems — POST /api/v1/dictionary/check, T-P2-202b) ----------
 * 서버가 DB에서 ctx를 채워 같은 rules checkItems로 판정한다. 화면은 rules 포트 결과를 바로 보이고(즉시 표시), 서버 결과가 오면 그것으로 바꾼다 —
 * 제출 전에는 서버 결과가 기준(목업 rq-go 686줄 checkDictDoc). 서버가 답하지 못하면(501 · 네트워크 · 5xx) 화면 결과로 진행하고 신청 때 서버 재검사가 막는다.
 */
import type { DictCheckRequest, DictCheckResult } from '@neodb/api-client';

/**
 * 변경 행의 바뀐 칸(F-409 — 계약 DictCheckItem.chg: 신청 값 키). 신청 값(afterOf)의 키 + 서버 칸이 없는 도메인그룹은 group.
 * 주면 서버가 원본 대비 새 위반만 막음으로 본다(신청 검사와 같은 기준). 신규 · 사용 중지 · 삭제는 없음
 */
export function chgKeysOf(r: BasketRow): string[] | undefined {
  if (r.op !== 'change') return undefined;
  const keys = Object.keys(afterOf(r) ?? {});
  if (r.chg?.['도메인그룹']) keys.push('group');
  return keys;
}
const checkEntry = (r: BasketRow) => {
  const chg = chgKeysOf(r);
  return chg ? { ...toCheckItem(r), chg } : toCheckItem(r);
};
/** 요청 본문 — 바구니 행 그대로(변경 행은 바뀐 뒤 값 + 바뀐 칸 chg). 검사할 수 없는 행(checkable)은 뺀다 */
export function checkBody(rows: readonly BasketRow[]): DictCheckRequest {
  return { items: rows.filter(checkable).map(checkEntry) as DictCheckRequest['items'] };
}

/** 영문약어명을 기준대로(목업 app.js abbrCase) — 그 칸이 소문자를 허용하지 않을 때만 대문자로(허용 문자 제한이 없으면 그대로) */
export function abbrCase(v: string, pol: CheckPolicy, k: 'word' | 'term' | 'code'): string {
  const chars = pol.fields[k]?.abbr?.chars;
  return chars && !chars.includes('lower') ? v.toUpperCase() : v;
}

/** 1음절 분해 의심 — 자동으로 채우지 않을 때 약어 도움말 · 확인 전 담기 막음(목업 dictionary.html 650 · 662줄, F-798 · MD-06) */
export const SUS_HELP = '1음절 분해 의심 — 자동으로 채우지 않습니다. 분해 결과가 맞으면 눌러 확인하고, 아니면 단어부터 신청하세요';
export const SUS_ADD = '1음절 분해 의심 — 분해 결과를 눌러 확인한 뒤 담으세요(맞지 않으면 단어부터 신청)';
/** 의심 후보를 아직 확인하지 않음(목업 susHold) — 분해가 되고 의심인데, 지금 이름으로 분해 결과를 눌러 확인하지 않았다 */
export const susHoldOf = (a: Analysis | null, name: string, confirmed: string): boolean => !!a && a.ok && a.sus && confirmed !== name;

/**
 * 미리 검사 분해 결과(F-373 — 계약 results[].decomp)의 결합 약어 — 용어 · 엔터티 약어 자동 채움(MD-06 · ST-R05).
 * 모르는 조각이 있으면 null(채우지 않음). 엔터티 용어가 쓴다 — 용어는 1음절 의심을 확인 절차로 거르는 decompAnalysis(F-798 · D-121 ⑥ · G6F5-05)
 */
export function decompAbbr(res: DictCheckResult, key: string): string | null {
  const d = res.results.find((r) => r.key === key)?.decomp;
  return d && !d.unknown.length && d.abbr ? d.abbr : null;
}
/**
 * 미리 검사 분해 결과를 화면 분석 꼴로(G6F5-05) — 사전 문맥이 없을 때도 1음절 의심이면 후보 확인 절차(자동 채움 안 함 · 확인 전 담기 막음)를 쓰려고.
 * 분해가 없으면 null. ok = 모르는 조각이 없고 결합 약어가 있다
 */
export function decompAnalysis(res: DictCheckResult, key: string): Analysis | null {
  const d = res.results.find((r) => r.key === key)?.decomp;
  if (!d) return null;
  return {
    parts: d.parts.map((p) => ({ w: p.w, abbr: p.abbr, ok: p.ok, ...(d.unknown.includes(p.w) ? { unknown: true } : {}) })),
    abbr: d.abbr,
    ok: !d.unknown.length && !!d.abbr,
    unknown: [...d.unknown],
    pending: [],
    sus: d.sus,
  };
}
/**
 * 분해 약어 자동 채움(TP3009-05 — 목업 615 · 649: 이름이 바뀌면 지금 이름의 분해로). 약어 칸이 비었거나 앞서 자동으로 채운 값 그대로면
 * 새 분해 약어로 바꾸고(분해가 없으면 비움 — 옛 약어가 남지 않게), 사람이 고쳐 쓴 약어는 둔다. auto = 다음 비교에 쓸 자동 값
 */
export function autoAbbr(cur: string, prevAuto: string, next: string | null): { abbr: string; auto: string } {
  if (cur.trim() && cur !== prevAuto) return { abbr: cur, auto: prevAuto };
  return { abbr: next ?? '', auto: next ?? '' };
}
/**
 * 이름이 바뀌는 그 자리에서 이전 자동 약어를 비운다(R1-04 — 목업 656 tm-name input: 약어 빈칸 · ‘분석 중…’). 사람이 고쳐 쓴 약어는 둔다.
 * 분해 응답이 오면 autoAbbr가 지금 이름의 약어로 다시 채운다 — 그 전에 [바구니에 담기]해도 이전 이름의 약어로 검사하지 않는다
 */
export function renameAbbr(cur: string, prevAuto: string): { abbr: string; auto: string } {
  return prevAuto && cur === prevAuto ? { abbr: '', auto: '' } : { abbr: cur, auto: prevAuto };
}
/** 같은 바구니면 같은 서명 — 서버 결과가 지금 바구니의 것인지 가린다. 행 사유(why) · 판(ver)까지 넣어 제출 직전 비교에도 쓴다(R1-02) */
export const checkSig = (rows: readonly BasketRow[]): string => JSON.stringify(rows.map((r) => [checkEntry(r), r.why ?? '', r.ver ?? null]));

/** 계약 꼴 — 필수 칸만(선택 칸은 있어도 없어도 된다) */
export type ResultShape =
  | 'string'
  | 'integer'
  | 'boolean'
  | { readonly enum: readonly string[] }
  | { readonly array: ResultShape }
  | { readonly obj: Readonly<Record<string, ResultShape>> };
/**
 * DictCheckResult 계약(dict-changes OpenAPI)의 필수 칸 전부 — 결과 policyVer · blocking · results[], 항목 key · problems[], 문제 f · lvl · msg(R3-02).
 * 웹은 계약 JSON을 싣지 않으므로 손 목록이다 — dict-request-fix4 시험이 OpenAPI required를 따라가 만든 꼴과 같은지 대조한다(계약에 필수 칸이 늘면 시험이 깨진다).
 */
export const CHECK_RESULT_SHAPE: ResultShape = {
  obj: {
    policyVer: 'integer',
    blocking: 'boolean',
    results: { array: { obj: { key: 'string', problems: { array: { obj: { f: 'string', msg: 'string', lvl: { enum: ['block', 'warn'] } } } } } } },
  },
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function fits(v: unknown, s: ResultShape): boolean {
  if (s === 'string') return typeof v === 'string';
  if (s === 'integer') return Number.isInteger(v);
  if (s === 'boolean') return typeof v === 'boolean';
  if ('enum' in s) return typeof v === 'string' && s.enum.includes(v);
  if ('array' in s) return Array.isArray(v) && v.every((x) => fits(x, s.array));
  return isObj(v) && Object.entries(s.obj).every(([k, c]) => k in v && fits(v[k], c));
}
/** 2xx 응답 본문이 계약 필수 칸을 모두 갖춘 검사 결과인지(CHECK_RESULT_SHAPE). 아니면 null(막음 — 일시 장애가 아니다) */
export function readCheckResult(data: unknown): DictCheckResult | null {
  return fits(data, CHECK_RESULT_SHAPE) ? (data as DictCheckResult) : null;
}
/** 제출 때 사전 검사 답을 받지 못함(네트워크 · 5xx) — 올리지 않는다(TP3054-02). 마법사 바로 신청과 같은 문구 */
export const CHECK_FAIL_HEAD = '신청하지 않았습니다 — 사전 검사를 하지 못했습니다';
export const CHECK_FAIL_TEXT = failureSentence(CHECK_FAIL_HEAD);
export const CHECK_READ_FAIL ='검사 결과를 읽지 못했습니다 — 다시 시도하세요';

/** 서버 결과 → 항목 키별 문제 */
export function problemsByKey(res: DictCheckResult): Record<string, CheckProblem[]> {
  return Object.fromEntries(res.results.map((r) => [r.key, r.problems as CheckProblem[]]));
}
