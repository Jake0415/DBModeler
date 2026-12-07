import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CheckCtxInput } from '@neodb/rules';
import type { CheckDictEntry, CheckItem, CheckPolicy, CheckProblem } from '@neodb/domain';

/**
 * 목업 판정 원본 실행기(T-P2-201b 대조 시험용) — docs/ux/mockups/assets/app.js에서 checkItem과 그것이 부르는 함수의 **원본 소스**를 잘라
 * 가짜 window(사전 · 정책 · 열린 신청 · 분류 · 타입을 ctx에서 돌려줌) 위에서 그대로 돌린다. 옮겨 쓴 사본이 아니라 목업 줄 자체가 기준이다.
 * 바꾸는 것은 데이터 모양뿐(@neodb/domain 입력 → 목업 상태 모양): 종류 entity-term → entity · 상태 active/retired/archived → 사용/미사용/삭제 보관 · 형식단어 → 'Y'.
 */
const APP = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url)), 'utf8');
const LINES = APP.split('\n');

/** 두 칸 들여쓴 문장 하나(시작 표시 줄 + 네 칸 이상 들여쓴 이어지는 줄 + 닫는 `  }` 줄) */
function grab(marker: string): string {
  const start = LINES.findIndex((l) => l.startsWith(`  ${marker}`));
  if (start < 0) throw new Error(`목업 app.js에서 찾지 못함: ${marker}`);
  const out = [LINES[start]!];
  for (let i = start + 1; i < LINES.length; i++) {
    const l = LINES[i]!;
    if (/^ {4,}\S/.test(l)) out.push(l);
    else {
      if (/^ {2}\}/.test(l)) out.push(l);
      break;
    }
  }
  return out.join('\n');
}

const MARKERS = [
  'const RULE = ',
  'const PHYS = ',
  'window.POLICY_DEFAULT = ',
  'window.josa = ',
  'window.POL_FIELD = ',
  'window.POL_CHARS = ',
  'const isSym = ',
  'window.polRule = ',
  'window.ruleCharsText = ',
  'const RESERVED = ',
  'window.isReserved = ',
  'window.ruleProblems = ',
  'window.itemRuleProblems = ',
  'window.polSep = ',
  'window.entitySuffixes = ',
  'window.entitySuffixRe = ',
  'const opOf = ',
  'const FIELD = ',
  'window.mergedOf = ',
  'window.typeOf = ',
  'window.parseDomName = ',
  'window.formatWords = ',
  'window.classOfFw = ',
  'let WIX = ',
  'function wordIndex() ',
  'window.decompose = ',
  'window.knownDomains = ',
  'window.checkItem = ',
];
export const MOCKUP_SOURCE = MARKERS.map(grab).join('\n');

type W = Record<string, unknown>;
const ST = { active: '사용', retired: '미사용', archived: '삭제 보관' } as const;
const ACT = { add: '추가', change: '변경', retire: '미사용', delete: '삭제' } as const;
const K = (k: string) => (k === 'entity-term' ? 'entity' : k);

const mockEntry = (x: CheckDictEntry) => ({ id: x.id, k: K(x.kind), name: x.name, abbr: x.abbr, ver: x.ver, st: ST[x.status], syn: x.syn ?? [], forbid: x.forbid ?? [], fmt: x.isFormat ? 'Y' : 'N', cls: x.cls });
/** 변경 행은 목업 바구니처럼 chg { 칸 이름: [전, 후] }(목업 mergedOf가 읽는 모양)도 싣는다 — 사전에 있는 대상만 */
export function mockItem(it: CheckItem, dict: readonly CheckDictEntry[] = []): W {
  const o: W = { k: K(it.kind), name: it.name };
  const d = it.op === 'change' && it.id ? dict.find((x) => x.id === it.id) : undefined;
  if (d) {
    const chg: Record<string, [string, string]> = {};
    if (it.name !== d.name) chg['단어명'] = [d.name, it.name];
    if ((it.abbr ?? '') !== d.abbr) chg['영문약어명'] = [d.abbr, it.abbr ?? ''];
    o.chg = chg;
  }
  if (it.op) o.act = ACT[it.op];
  if (it.id) o.id = it.id;
  for (const f of ['abbr', 'eng', 'desc', 'dom', 'cls', 'syn', 'forbid', 'dg', 'fw', 'group', 'vals', 'sys'] as const) if (it[f] !== undefined) o[f] = it[f];
  if (it.isFormat) o.fmt = 'Y';
  if (it.kind === 'domain' && it.scope !== undefined) o.scope = it.scope;
  if (it.kind === 'code' && it.codeScope) o.scope = it.codeScope === 'system' ? '시스템' : '공통';
  return o;
}

/** 목업 checkItem(it, { batch, self })을 ctx 데이터 위에서 돌린다. 정책(ctx.policy)이 있으면 목업 기본 정책 대신(같은 모양) */
export function mockupCheck(item: CheckItem, ctx: CheckCtxInput, policy: CheckPolicy | undefined = ctx.policy): CheckProblem[] {
  const w: W = {};
  w.window = w;
  w.store = { get: () => String(Math.random()) }; // wordIndex 캐시를 매번 새로
  w.COMMON_WORDS = {}; // 공통 단어는 ctx.dict 항목으로 넣는다
  w.getDict = () => ctx.dict.map(mockEntry);
  w.openItems = () => (ctx.open ?? []).map((o) => ({ doc: o.doc, it: mockItem(o.item, ctx.dict) }));
  w.getGroups = () => ({
    classes: (ctx.classes ?? []).map((c) => ({ name: c.name, fw: c.fw, group: c.group, st: c.active ? '사용' : '미사용' })),
    groups: (ctx.groups ?? []).map((g) => ({ id: g.id, name: g.name, st: g.active ? '사용' : '미사용' })),
  });
  w.getTypes = () => (ctx.types ?? []).map((t) => ({ ab: t.ab, n: t.n, arg: t.arg, st: t.active ? '사용' : '중지', scope: t.scope }));
  w.sysNameOf = (v: string) => ctx.sysName?.[v] ?? v;
  new Function('W', `with (W) {\n${MOCKUP_SOURCE}\n}`)(w);
  const POLICY_DEFAULT = w.POLICY_DEFAULT as () => W;
  w.getPolicy = () => (policy ? JSON.parse(JSON.stringify(policy)) : Object.assign(POLICY_DEFAULT(), { ver: 3 }));
  const mi = mockItem(item, ctx.dict);
  const batch = (ctx.batch ?? []).map((b) => (b === item ? mi : mockItem(b, ctx.dict)));
  return (w.checkItem as (it: W, c: W) => CheckProblem[])(mi, { batch, self: ctx.self });
}
