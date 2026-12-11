/**
 * 변경 폼(MD-15 · DX-01 — 목업 openChg 533줄) — 항목의 고칠 수 있는 칸과 지금 값. 바뀐 칸만 신청에 담긴다.
 * 칸 이름은 목업 EDIT_FIELDS(app.js 1100줄). 상세 응답에 없는 칸(적용 범위 · 물리 타입 · 보안 속성 상세)은 계약이 생기면.
 */
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { ENCRYPT_KINDS, ENCRYPT_KIND_NAME, PRIVACY_KINDS, PRIVACY_KIND_NAME, domainSecurityOf, type DictKind, type EncryptKind, type PrivacyKind } from '@neodb/domain';
import { readSecurityText } from '@neodb/rules';
import { codeValueLines, DOM_LABEL, domTextOfItem, VALS_LABEL, valueLinesOfItem } from './codeForm';
import { newRowKey, type BasketRow, type FieldChange } from './basket';

export interface ChgField {
  l: string;
  cur: string;
  /** 여러 줄 입력 · 고르기 */
  /** scope = 적용 범위 고르기(기관 공통 · 시스템 — 목업 SCOPES) */
  /** sys = 코드 대상 시스템 고르기(‘(없음 — 공통 코드)’ · 시스템 — 목업 dictionary.html 541) */
  /** codedom = 코드의 도메인 · 자체 규격 고르기, codevals = 코드값 줄 입력 */
  ui?: 'area' | 'yn' | 'sec' | 'scope' | 'sys' | 'codedom' | 'codevals';
}

export const SYS_LABEL = '대상 시스템';
/** 대상 시스템 선택지 — [값, 글자](목업 openChg 541줄: 빈 값 = 공통 코드) */
export const sysOptions = (systems: ReadonlyArray<{ code: string; name: string }>): Array<[string, string]> => [['', '(없음 — 공통 코드)'], ...systems.map((s): [string, string] => [s.code, s.name])];

export const SCOPE_LABEL = '적용 범위';
/** 적용 범위 ‘기관 공통’의 폼 값(목업 SCOPES ['공통', '기관 공통']) */
export const SCOPE_COMMON = '공통';
/** 적용 범위 선택지 — [값, 글자](목업 app.js 1106줄 SCOPES) */
export const scopeOptions = (systems: ReadonlyArray<{ code: string; name: string }>): Array<[string, string]> => [[SCOPE_COMMON, '기관 공통'], ...systems.map((s): [string, string] => [s.code, s.name])];

const names: Readonly<Record<DictKind, string>> = { word: '단어명', term: '용어명', 'entity-term': '엔터티명', domain: '도메인명', code: '코드명' };

/**
 * 보안 속성(목업 dm-sec · openChg — T-P3-803에서 D-111 구분으로) — 칸 글 하나에 구분 · 암호화를 담는다: ‘고유식별정보 · 암호화(양방향)’.
 * 화면은 둘로 나눠 고르고(SecFields), 바구니 · 표 편집은 글 하나로 들고 다닌다. 옛 글(‘개인정보 · 암호화(단방향)’)도 읽는다(rules readSecurityText).
 */
export const joinSec = (kind: PrivacyKind, enc: EncryptKind): string =>
  [kind === 'none' ? '' : PRIVACY_KIND_NAME[kind], enc === 'none' ? '' : `암호화(${ENCRYPT_KIND_NAME[enc]})`].filter(Boolean).join(' · ') || PRIVACY_KIND_NAME.none;
/** 방법까지 적은 글(secShowText — ‘암호화(양방향(ARIA))’)의 뒷부분 */
const METHOD_TAIL = /암호화\((양방향|단방향)(?!\)).*$/;
/** 칸 글 → 구분 · 암호화. 뜻을 모르는 글은 일반 개인정보로(약하게 읽지 않는다) */
export const splitSec = (s: string): { kind: PrivacyKind; enc: EncryptKind } => readSecurityText(s.replace(METHOD_TAIL, '암호화($1)')) ?? { kind: 'general', enc: 'none' };
/** 고를 수 있는 글 전부(표 편집의 목록) */
export const SEC_OPTIONS: readonly string[] = PRIVACY_KINDS.flatMap((k) => ENCRYPT_KINDS.map((e) => joinSec(k, e)));
/** 신청 값 · 응답의 보안 칸 → 칸 글(새 칸이 없으면 옛 칸으로) */
export function secTextOf(a: Readonly<Record<string, unknown>>): string {
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const s = domainSecurityOf({ personal: a.personal === true, protectLevel: str(a.protectLevel), encrypted: 'encrypted' in a ? a.encrypted === true : !!str(a.encryptMethod)?.trim(), encryptMethod: str(a.encryptMethod), privacyKind: str(a.privacyKind) });
  return joinSec(s.kind, s.enc);
}
/** 보안 칸 → 방법까지 적은 글(‘암호화(양방향(ARIA))’) — 방법만 바뀐 신청도 전후가 달라 보이게(TP3803-R1-03). splitSec이 그대로 읽는다 */
export function secShowText(a: Readonly<Record<string, unknown>>): string {
  const t = secTextOf(a);
  const m = typeof a.encryptMethod === 'string' ? a.encryptMethod.trim() : '';
  return !m ? t : t.replace(/암호화\((양방향|단방향)\)$/, (_, n: string) => `암호화(${m.startsWith(n) ? m : `${n}(${m})`})`);
}
export const KIND_KEYS: readonly string[] = ['privacyKind', 'personal', 'protectLevel'];
export const ENC_KEYS: readonly string[] = ['encrypted', 'encryptMethod'];
/** 신청한 보안 칸만 골라 낸 원래 값 — 없으면 null */
export function secRaw(after: Readonly<Record<string, unknown>>): Record<string, unknown> | null {
  const got = Object.entries(after).filter(([k]) => KIND_KEYS.includes(k) || ENC_KEYS.includes(k));
  return got.length ? Object.fromEntries(got) : null;
}
/** 신청(after)에 든 쪽(구분 · 암호화)만 — 신청하지 않은 쪽을 ‘없음’으로 읽지 않게(TP3803-03) */
export function secSides(after: Readonly<Record<string, unknown>>): { kind: boolean; enc: boolean } {
  return { kind: KIND_KEYS.some((k) => k in after), enc: ENC_KEYS.some((k) => k in after) };
}
/** 이전 값 → 신청한 쪽만 남긴 칸 글. 보안 칸이 없으면 빈 글 */
export function secBeforeText(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>): string {
  const s = secSides(after);
  const keep = Object.entries(before).filter(([k]) => (s.kind && KIND_KEYS.includes(k)) || (s.enc && ENC_KEYS.includes(k)));
  return keep.length ? secShowText(Object.fromEntries(keep)) : '';
}
/** 칸 글 전후 → 실제로 바뀐 쪽만(TP3803-02). 이전 값을 모르면(빈 글) 둘 다 없던 것으로 본다 */
export function secDelta([before, after]: readonly [string, string]): { kind?: PrivacyKind; enc?: EncryptKind } {
  const b = splitSec(before), a = splitSec(after);
  return { ...(a.kind !== b.kind ? { kind: a.kind } : {}), ...(a.enc !== b.enc ? { enc: a.enc } : {}) };
}
export const SEC_LABEL = '보안 속성';
/** 개인정보 구분이 ‘없음’ — 법정 근거를 적지 않는다(TP3803-04). 서버도 구분 ‘없음’이면 근거를 비운다 */
export const noPrivacy = (sec: string): boolean => splitSec(sec).kind === 'none';
export const NO_BASIS_WHY = '개인정보 구분이 ‘없음’이면 법정 근거를 적지 않습니다 — 구분을 먼저 고르세요';
export const BASIS_LABEL = '법정 근거';
const physOf = (d: DictItemDetail) => {
  const x = d.domain;
  if (!x) return '';
  return x.length == null ? x.dataType : `${x.dataType}(${x.length}${x.scale == null ? '' : `,${x.scale}`})`;
};
const secOf = (d: DictItemDetail) => secTextOf(d.domain?.security ?? {});

export function chgFields(d: DictItemDetail): ChgField[] {
  const nm: ChgField = { l: names[d.kind], cur: d.name };
  const desc: ChgField = { l: '설명', cur: d.description, ui: 'area' };
  const eng: ChgField = { l: '영문명', cur: d.eng };
  const abbr: ChgField = { l: '영문약어명', cur: d.abbr };
  // 적용 범위(F-801 · D-073) — 값은 목업 SCOPES 그대로 ‘공통’ 또는 시스템 코드
  const scope: ChgField = { l: SCOPE_LABEL, cur: d.scope === 'system' && d.targetSystem ? d.targetSystem : SCOPE_COMMON, ui: 'scope' };
  if (d.kind === 'word')
    return [nm, abbr, eng, { l: '형식단어', cur: d.word?.isFormat ? 'Y' : 'N', ui: 'yn' }, scope, desc, { l: '이음동의어', cur: d.synonyms.join(', ') }, { l: '금칙어', cur: d.forbidden.join(', ') }];
  if (d.kind === 'term') return [nm, abbr, { l: '도메인', cur: d.relations.domain?.name ?? '' }, eng, scope, desc];
  if (d.kind === 'entity-term') return [nm, abbr, eng, scope, desc];
  if (d.kind === 'domain') return [nm, { l: '물리 타입', cur: physOf(d) }, { l: '허용 값', cur: d.domain?.allowed ?? '' }, { l: '도메인그룹', cur: d.domain?.group ?? '' }, { l: '보안 속성', cur: secOf(d), ui: 'sec' }, { l: BASIS_LABEL, cur: d.domain?.security?.privacyBasis ?? '' }, scope, desc];
  // 코드(목업 EDIT_FIELDS code — 코드명 · 영문명 · 설명 · 적용 범위 · 대상 시스템, TP3009-03 · R1-01). 대상 시스템만 바꿔도 scope · targetSystem(values.ts)
  // 도메인(또는 자체 규격) · 코드값 — T-P3-903
  return [
    nm,
    eng,
    desc,
    { l: DOM_LABEL, cur: domTextOfItem(d), ui: 'codedom' },
    scope,
    { l: SYS_LABEL, cur: d.scope === 'system' && d.targetSystem ? d.targetSystem : '', ui: 'sys' },
    { l: VALS_LABEL, cur: valueLinesOfItem(d), ui: 'codevals' },
  ];
}

/**
 * 도메인그룹을 바꾼 변경 행에 고른 그룹 id(vals.gid)를 싣는다 — 신청 after.groupId(F-398 · TP3009-04).
 * 그룹 이름을 문맥 그룹에서 못 찾으면 싣지 않는다(서버 칸 groupId가 없으면 그룹은 바뀌지 않는다).
 */
export function withGroupId(r: BasketRow, groups: ReadonlyArray<{ id: string; name: string }>): BasketRow {
  const next = r.chg?.['도메인그룹']?.[1]?.trim();
  if (!next) return r;
  const gid = groups.find((g) => g.name === next)?.id;
  return gid ? { ...r, vals: { ...r.vals, gid } } : r;
}

/** 바구니에 담긴 변경 행의 바뀐 값 → 폼 값(다시 열면 앞서 담은 변경을 그대로 — TP2204-06) */
/** d = 지금 항목 — 보안 속성은 지금 값 위에 바뀐 쪽만 얹는다(구분만 바꾼 행을 다시 열어 암호화가 ‘없음’이 되지 않게 — TP3803-03) */
export function valuesOfRow(r: Pick<BasketRow, 'chg' | 'codeVals'> | undefined, d?: DictItemDetail): Record<string, string> {
  // 코드값은 줄 글로 — 엑셀 일괄에서 온 행은 칸 글이 쉼표로 이은 글이라 codeVals에서 만든다
  const out = Object.fromEntries(Object.entries(r?.chg ?? {}).map(([l, v]) => [l, l === VALS_LABEL && r?.codeVals ? codeValueLines(r) : v[1]]));
  const sec = r?.chg?.[SEC_LABEL];
  if (sec && d?.kind === 'domain') {
    const s = { ...splitSec(secOf(d)), ...secDelta(sec) };
    out[SEC_LABEL] = joinSec(s.kind, s.enc);
  }
  return out;
}

/** 바뀐 칸만 — 값은 앞뒤 공백 제외로 비교 */
export function chgOf(fields: readonly ChgField[], values: Readonly<Record<string, string>>): Record<string, FieldChange> {
  const out: Record<string, FieldChange> = {};
  for (const f of fields) {
    const v = (values[f.l] ?? f.cur).trim();
    if (v !== f.cur.trim()) out[f.l] = [f.cur, v];
  }
  const sec = fields.find((f) => f.ui === 'sec');
  if (sec && noPrivacy(values[sec.l] ?? sec.cur)) delete out[BASIS_LABEL];
  return out;
}

/**
 * 순번만 바꿔 담은 코드값 변경(줄 글은 같다 — 표 화면)을 폼에서 다시 열어도 잃지 않게 바뀐 칸에 남긴다.
 * 코드값 칸을 고치지 않고 그대로 둔 때만(고쳤으면 chgOf가 본다).
 */
export function withSortOnly(changed: Record<string, FieldChange>, values: Readonly<Record<string, string>>, row: Pick<BasketRow, 'chg' | 'codeVals'> | undefined): Record<string, FieldChange> {
  const was = row?.chg?.[VALS_LABEL];
  if (!was || !row?.codeVals || changed[VALS_LABEL] || values[VALS_LABEL]?.trim() !== codeValueLines(row)) return changed;
  return { ...changed, [VALS_LABEL]: was };
}

/** 대상 항목 → 바구니 행(변경 · 사용 중지 · 삭제). 지금 약어 · 도메인도 싣는다 — 검사(rules checkItem)는 바뀌지 않은 칸을 지금 값으로 본다(목업 mergedOf) */
export function opRow(
  d: Pick<DictSearchItem, 'id' | 'kind' | 'name' | 'ver'> & { abbr?: string; domainName?: string | null; use?: number; usageTotal?: number },
  op: 'change' | 'retire' | 'delete',
  chg?: Record<string, FieldChange>,
): BasketRow {
  const r: BasketRow = { key: newRowKey(), kind: d.kind, op, id: d.id, ver: d.ver, name: d.name };
  if (d.abbr) r.abbr = d.abbr;
  if (d.domainName) r.dom = d.domainName;
  if (op === 'change') r.chg = chg ?? {};
  else {
    r.why = '';
    const use = d.use ?? d.usageTotal;
    if (use !== undefined) r.use = use;
  }
  return r;
}

/**
 * 모델에서 쓰는 용어를 삭제로 담은 행 — ‘연결 끊김 경고 · 사용처 n곳’(목업 dictionary.html 502줄 · FB-4).
 * 목업은 ‘작업본 n곳 · 결재 중 n건 · 확정본 n버전’으로 나누지만 계약에 나눔이 없어 사용처 수만(F-802 · D-091 덧붙임 13)
 */
export const delWarn = (r: Pick<BasketRow, 'op' | 'kind' | 'use'>): string | null => (r.op === 'delete' && r.kind === 'term' && (r.use ?? 0) > 0 ? `연결 끊김 경고 · 사용처 ${r.use}곳` : null);

/** 같은 값 일괄 변경에서 고를 수 있는 칸 — 검색 결과 줄에 지금 값이 있는 칸만(설명 · 영문약어명) */
export function sameFields(L: ReadonlyArray<Pick<DictSearchItem, 'kind'>>): string[] {
  if (!L.length) return [];
  return L.every((x) => x.kind !== 'domain') ? ['설명', '영문약어명'] : ['설명'];
}
export const sameCur = (x: Pick<DictSearchItem, 'description' | 'abbr'>, f: string) => (f === '영문약어명' ? x.abbr : x.description);

/**
 * 같은 값 일괄 변경에서 고를 수 있는 칸 — 고른 항목 상세의 편집 칸(chgFields — 목업 EDIT_FIELDS)의 교집합, 첫 항목 칸 순서(BH-dictionary-069).
 * 적용 범위는 계약에 칸이 없어 아직 없다(F-801 · D-091 덧붙임 13).
 */
export function sameFieldsOf(L: readonly DictItemDetail[]): string[] {
  if (!L.length) return [];
  const sets = L.map((d) => new Set(chgFields(d).map((x) => x.l)));
  // 코드의 규격 · 코드값은 항목마다 달라 같은 값으로 한꺼번에 바꾸지 않는다
  const own = (l: string) => l === VALS_LABEL || (l === DOM_LABEL && L.some((d) => d.kind === 'code'));
  return chgFields(L[0]!).map((x) => x.l).filter((l) => sets.every((s) => s.has(l)) && !own(l));
}
/** 그 칸의 지금 값(상세 기준) */
export const sameCurOf = (d: DictItemDetail, f: string): string => chgFields(d).find((x) => x.l === f)?.cur ?? '';
