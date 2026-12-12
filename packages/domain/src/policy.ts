import { defaultCheckPolicy, type CheckPolicy, type FieldRule, type ModelInputRules, type RuleCharClass, type RuleLevel } from './dict-check.js';

/**
 * 검수 기준(정책 판) 계약(T-P3-301 · SC-43) — 형 · 옛 값 옮기기 · 본문 검증. 순수. 기준: 목업 app.js POLICY_DEFAULT · policyFrom, 31-inspection-policy-v2 §3.
 * 조각 = contract/fragments/rules.openapi.json, 판정 = @neodb/rules policy, 표 = @neodb/db policy.rule_policies(0030).
 *
 * 판: 저장한 적이 없으면 판 3 = 기본값(POLICY_BASE_VER — 지금까지 실제로 검사한 기록의 check_ver. null · 0은 판이 아니라 ‘기록 없음’ · ‘검증 전’). 첫 저장이 판 4, 그 뒤 저장마다 +1.
 */
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null);
/** 저장 값(JSON)의 깊은 복사 */
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 저장된 행이 없을 때의 판 — defaultCheckPolicy().ver. 이 판의 내용(기본값)은 바꾸지 않는다 */
export const POLICY_BASE_VER = 3;
/** 본문 저장 형식 — 내용의 판(ver)과 별개 */
export const POLICY_SCHEMA_VERSION = 2;
export const POLICY_LIMITS = Object.freeze({ len: 4000, special: 64, suffixes: 50, suffixWord: 20, suffixAbbr: 10, minLen: 100, want: 500, why: 1000, limit: 50, limitMax: 200 });

type ModelRules = { name: FieldRule; phys: FieldRule };
/** 정책 본문 — 저장하는 것 전부. 도메인 소수점 기호(scaleSep)는 이름을 만들 때 쓰고, 이름을 읽을 때(parseDomName)는 두 기호를 모두 받는다 */
export interface PolicyBody {
  schemaVersion: typeof POLICY_SCHEMA_VERSION;
  dbms: CheckPolicy['dbms'];
  fields: CheckPolicy['fields'];
  model: { entity: ModelRules; attr: ModelRules; entitySuffix: Array<{ w: string; a: string }>; entitySuffixLvl: RuleLevel };
  naming: CheckPolicy['naming'] & { scaleSep: ',' | '_' };
  modelInput: ModelInputRules;
}

export function defaultPolicyBody(): PolicyBody {
  const { dbms, fields, model, naming, modelInput } = defaultCheckPolicy();
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    dbms,
    fields,
    model: { entity: model.entity!, attr: model.attr!, entitySuffix: model.entitySuffix, entitySuffixLvl: model.entitySuffixLvl },
    naming: { ...naming, scaleSep: ',' },
    modelInput: modelInput!,
  };
}

/** 판정 함수(checkItem · modelCheck · stdJudge …)에 넘기는 모양 — 판 3의 기본 본문이면 defaultCheckPolicy() + 소수점 기호(쉼표) */
export function checkPolicyOf(p: { ver: number; body: PolicyBody }): CheckPolicy {
  const { dbms, fields, model, naming, modelInput } = copy(p.body);
  return { ver: p.ver, dbms, fields, model, naming, modelInput };
}

/** 기본값 위에 저장된 칸을 덮는다 — 없는 칸은 기본값, 있는 칸은 null · [] · 'all'도 그대로(배열은 통째로). 모르는 칸은 버린다 */
function merge(base: Raw, over: unknown): void {
  const o = obj(over);
  if (!o) return;
  for (const k of Object.keys(base)) {
    if (!Object.hasOwn(o, k)) continue;
    const b = obj(base[k]);
    if (b && obj(o[k])) merge(b, o[k]);
    else base[k] = copy(o[k]);
  }
}

/** 모델 입력의 선택 칸(등급) — 기본 본문에 넣지 않아 판 3의 지문이 그대로다 */
const INPUT_OPTIONAL = ['privacyEnc', 'codeGroup'] as const;

/** 저장된 값 → 본문(목업 policyFrom) — 없음 = 기본값, v2 = 빠진 칸만 기본값, 옛 모양({ wordAbbr }) = 기본값 + 단어 약어 상한 */
export function policyBodyFrom(raw: unknown): PolicyBody {
  const body = defaultPolicyBody();
  const o = obj(raw);
  if (!o) return body;
  const mi = obj(o.modelInput);
  if (o.schemaVersion === POLICY_SCHEMA_VERSION) {
    merge(body as unknown as Raw, o);
    // 선택 칸 — 기본 본문에 없으므로 따로 옮긴다
    for (const k of INPUT_OPTIONAL) if (oneOf(POLICY_LEVELS, mi?.[k])) body.modelInput[k] = mi![k] as RuleLevel;
  } else {
    if (o.wordAbbr) body.fields.word.abbr.max = Number(o.wordAbbr);
    if (obj(o.modelInput)) merge(body.modelInput as unknown as Raw, o.modelInput);
  }
  return body;
}

/* ---------- 본문 검증 ---------- */

export const POLICY_LEVELS: readonly RuleLevel[] = ['block', 'warn', 'off'];
export const POLICY_CHARS: readonly RuleCharClass[] = ['hangul', 'upper', 'lower', 'digit', 'space'];
export const POLICY_SEPS = ['_', '', '-'] as const;
export const POLICY_SCALE_SEPS = [',', '_'] as const;
export const POLICY_DBMS = ['oracle', 'postgresql'] as const;

/** 규칙이 있는 칸(종류 → 칸) — 사전 4종 + 모델 이름 2종 */
export const POLICY_RULE_FIELDS = Object.freeze({
  word: ['name', 'abbr', 'eng', 'desc'],
  domain: ['name', 'desc'],
  term: ['name', 'abbr', 'desc'],
  code: ['abbr', 'name', 'value', 'valueName'],
  entity: ['name', 'phys'],
  attr: ['name', 'phys'],
} as const);
export type PolicyRuleKind = keyof typeof POLICY_RULE_FIELDS;
export const POLICY_RULE_KINDS = Object.keys(POLICY_RULE_FIELDS) as PolicyRuleKind[];

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
/** 첫 잘못된 칸 경로, 없으면 null */
type Find = string | null;
const isInt = (v: unknown, min: number, max: number): boolean => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const oneOf = (xs: readonly unknown[], v: unknown): boolean => xs.includes(v);

/** 칸이 정확히 keys인지 — 빠짐 · 모르는 칸의 경로 */
function keysOf(v: unknown, at: string, keys: readonly string[]): { o: Raw } | { bad: string } {
  const o = obj(v);
  if (!o) return { bad: at };
  const join = (k: string) => (at === 'body' ? k : `${at}.${k}`);
  const miss = keys.find((k) => !Object.hasOwn(o, k)) ?? Object.keys(o).find((k) => !keys.includes(k));
  return miss === undefined ? { o } : { bad: join(miss) };
}

function ruleBad(v: unknown, at: string): Find {
  const r = keysOf(v, at, ['lvl', 'max', 'min', 'chars', 'special', 'noLeadDigit', 'noDoubleSep', 'noReserved']);
  if ('bad' in r) return r.bad;
  const { o } = r;
  if (!oneOf(POLICY_LEVELS, o.lvl)) return `${at}.lvl`;
  for (const k of ['max', 'min']) if (o[k] !== null && !isInt(o[k], 1, POLICY_LIMITS.len)) return `${at}.${k}`;
  const uniq = (xs: unknown[]) => new Set(xs).size === xs.length;
  if (o.chars !== null && !(Array.isArray(o.chars) && uniq(o.chars) && o.chars.every((c) => oneOf(POLICY_CHARS, c)))) return `${at}.chars`;
  const sym = (c: unknown) => typeof c === 'string' && /^[\p{P}\p{S}]$/u.test(c);
  if (o.special !== 'all' && !(Array.isArray(o.special) && o.special.length <= POLICY_LIMITS.special && uniq(o.special) && o.special.every(sym))) return `${at}.special`;
  for (const k of ['noLeadDigit', 'noDoubleSep', 'noReserved']) if (typeof o[k] !== 'boolean') return `${at}.${k}`;
  return null;
}

function bodyBad(v: unknown): Find {
  const top = keysOf(v, 'body', ['schemaVersion', 'dbms', 'fields', 'model', 'naming', 'modelInput']);
  if ('bad' in top) return top.bad;
  const { o } = top;
  if (o.schemaVersion !== POLICY_SCHEMA_VERSION) return 'schemaVersion';
  if (!oneOf(POLICY_DBMS, o.dbms)) return 'dbms';
  const groups = (at: string, v2: unknown, kinds: readonly PolicyRuleKind[], rest: readonly string[] = []): Find => {
    const g = keysOf(v2, at, [...kinds, ...rest]);
    if ('bad' in g) return g.bad;
    for (const k of kinds) {
      const fs = keysOf(g.o[k], `${at}.${k}`, POLICY_RULE_FIELDS[k]);
      if ('bad' in fs) return fs.bad;
      for (const f of POLICY_RULE_FIELDS[k]) {
        const b = ruleBad(fs.o[f], `${at}.${k}.${f}`);
        if (b) return b;
      }
    }
    return null;
  };
  const bad = groups('fields', o.fields, ['word', 'domain', 'term', 'code']) ?? groups('model', o.model, ['entity', 'attr'], ['entitySuffix', 'entitySuffixLvl']);
  if (bad) return bad;

  const m = o.model as Raw, sfx = m.entitySuffix, L = POLICY_LIMITS;
  const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.trim() === x && x.length >= 1 && x.length <= max;
  const row = (x: unknown) => {
    const r = keysOf(x, '', ['w', 'a']);
    return !('bad' in r) && text(r.o.w, L.suffixWord) && text(r.o.a, L.suffixAbbr);
  };
  if (!Array.isArray(sfx) || sfx.length > L.suffixes || !sfx.every(row) || new Set(sfx.map((x: { w: string }) => x.w)).size !== sfx.length) return 'model.entitySuffix';
  if (!oneOf(POLICY_LEVELS, m.entitySuffixLvl)) return 'model.entitySuffixLvl';

  const lvls = ['composeLvl', 'endsWithFormatWordLvl', 'splitSuspectLvl'];
  const n = keysOf(o.naming, 'naming', ['sep', ...lvls, 'scaleSep']);
  if ('bad' in n) return n.bad;
  if (!oneOf(POLICY_SEPS, n.o.sep)) return 'naming.sep';
  if (!oneOf(POLICY_SCALE_SEPS, n.o.scaleSep)) return 'naming.scaleSep';
  for (const k of lvls) if (!oneOf(POLICY_LEVELS, n.o[k])) return `naming.${k}`;

  const optional = INPUT_OPTIONAL.filter((k) => !!obj(o.modelInput) && Object.hasOwn(o.modelInput as Raw, k));
  const mi = keysOf(o.modelInput, 'modelInput', ['defEmpty', 'defShort', 'minLen', ...optional]);
  if ('bad' in mi) return mi.bad;
  if (!oneOf(['block', 'warn'], mi.o.defEmpty)) return 'modelInput.defEmpty';
  if (!oneOf(POLICY_LEVELS, mi.o.defShort)) return 'modelInput.defShort';
  for (const k of optional) if (!oneOf(POLICY_LEVELS, mi.o[k])) return `modelInput.${k}`;
  return isInt(mi.o.minLen, 1, L.minLen) ? null : 'modelInput.minLen';
}

/** 저장할 본문 검증 — 모든 칸이 있어야 하고 모르는 칸은 거절. field = 첫 잘못된 칸의 경로(예 fields.word.abbr.max) */
export function checkPolicyBody(v: unknown): Check<PolicyBody> {
  const field = bodyBad(v);
  return field ? { ok: false, field } : { ok: true, value: v as PolicyBody };
}

/* ---------- 요청 본문 ---------- */

/** 저장(PUT /rule-policy) — impactId = 저장 전에 본 영향 미리보기, ack = ‘영향을 확인했습니다’ */
export interface PolicySaveBody { body: PolicyBody; impactId: string; ack: boolean; why: string }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const extra = (o: Raw, keys: readonly string[]): string | undefined => Object.keys(o).find((k) => !keys.includes(k));

export function checkPolicySaveBody(v: unknown): Check<PolicySaveBody> {
  const o = obj(v);
  if (!o) return { ok: false, field: 'body' };
  const x = extra(o, ['body', 'impactId', 'ack', 'why']);
  if (x) return { ok: false, field: x };
  const b = checkPolicyBody(o.body);
  if (!b.ok) return b;
  if (typeof o.impactId !== 'string' || !UUID.test(o.impactId)) return { ok: false, field: 'impactId' };
  const ack = o.ack ?? false, why = o.why ?? '';
  if (typeof ack !== 'boolean') return { ok: false, field: 'ack' };
  if (typeof why !== 'string' || why.length > POLICY_LIMITS.why) return { ok: false, field: 'why' };
  return { ok: true, value: { body: b.value, impactId: o.impactId, ack, why: why.trim() } };
}

/** 영향 미리보기(POST /rule-policy/impacts) */
export function checkPolicyImpactBody(v: unknown): Check<{ body: PolicyBody }> {
  const o = obj(v);
  if (!o) return { ok: false, field: 'body' };
  const x = extra(o, ['body']);
  if (x) return { ok: false, field: x };
  const b = checkPolicyBody(o.body);
  return b.ok ? { ok: true, value: { body: b.value } } : b;
}

/* ---------- 변경 제안 ---------- */

/** 상태 — 목업: 검토 대기 · 반영 · 거절. ‘반영’은 DA가 규칙을 고친 뒤 표시하는 것이고 규칙을 바꾸지 않는다 */
export const POLICY_PROPOSAL_STATES = ['open', 'applied', 'rejected'] as const;
export type PolicyProposalState = (typeof POLICY_PROPOSAL_STATES)[number];
export const POLICY_PROPOSAL_STATE_NAME: Readonly<Record<PolicyProposalState, string>> = { open: '검토 대기', applied: '반영', rejected: '거절' };
/** 화면 번호 — 목업 PP-001 */
export const policyProposalNo = (id: number): string => `PP-${String(id).padStart(3, '0')}`;

/**
 * 표준 제외 규칙 이름 패턴(T-P3-056 · BH-standardize-035) — 제안만 받는 칸. 목업 rules.html ‘표준 제외 규칙 › 속성 · 컬럼 › 이름 패턴’.
 * 규칙 칸(POLICY_RULE_FIELDS)이 아니다 — 규칙 표 · 변경 비교는 이 칸을 돌지 않는다. DA가 [설정 › 표준 제외 규칙]에서 검토한다.
 */
export const POLICY_NA_FIELD = 'naPattern';
/** 제안할 수 있는 칸 — 규칙 칸 + 속성 종류의 표준 제외 규칙 이름 패턴 */
export const policyProposalFields = (k: PolicyRuleKind): readonly string[] => (k === 'attr' ? [...POLICY_RULE_FIELDS.attr, POLICY_NA_FIELD] : POLICY_RULE_FIELDS[k]);

export interface PolicyProposalBody { k: PolicyRuleKind; f: string; want: string; why: string }
export function checkPolicyProposalBody(v: unknown): Check<PolicyProposalBody> {
  const o = obj(v);
  if (!o) return { ok: false, field: 'body' };
  const x = extra(o, ['k', 'f', 'want', 'why']);
  if (x) return { ok: false, field: x };
  const k = POLICY_RULE_KINDS.find((y) => y === o.k);
  if (!k) return { ok: false, field: 'k' };
  if (!oneOf(policyProposalFields(k), o.f)) return { ok: false, field: 'f' };
  for (const c of ['want', 'why'] as const) {
    const t = o[c];
    if (typeof t !== 'string' || !t.trim() || t.length > POLICY_LIMITS[c]) return { ok: false, field: c };
  }
  return { ok: true, value: { k, f: o.f as string, want: (o.want as string).trim(), why: (o.why as string).trim() } };
}
export function checkPolicyDecideBody(v: unknown): Check<{ state: 'applied' | 'rejected' }> {
  const o = obj(v);
  if (!o) return { ok: false, field: 'state' };
  const x = extra(o, ['state']);
  if (x) return { ok: false, field: x };
  return o.state === 'applied' || o.state === 'rejected' ? { ok: true, value: { state: o.state } } : { ok: false, field: 'state' };
}

/* ---------- 충돌 · 감사 ---------- */

/** 409 CONFLICT_STATE detail.reason — conflicts 설정 충돌(막음) · same 바뀐 것 없음 · impact 미리보기가 없음 · 안 끝남 · 다른 본문 · ack 확인 표시 필요 · decided 이미 처리한 제안 */
export const POLICY_CONFLICTS = ['conflicts', 'same', 'impact', 'ack', 'decided'] as const;
export type PolicyConflictReason = (typeof POLICY_CONFLICTS)[number];

/** 감사 act — 목업 rules.html */
export const POLICY_AUDIT_ACTS = { save: (ver: number) => `검수 기준 v${ver}`, propose: '검수 기준 변경 제안', decide: (s: PolicyProposalState) => `검수 기준 제안 ${POLICY_PROPOSAL_STATE_NAME[s]}` } as const;
export const POLICY_AUDIT_TARGET = '검수 기준';
/** 저장 뒤 토스트(BH-rules-036) */
export const policySavedText = (ver: number): string => `검수 기준 v${ver}로 저장했습니다 — 다음 신청 · 검사부터 적용합니다 · 감사 로그에 남았습니다`;
