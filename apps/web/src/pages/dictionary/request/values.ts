/**
 * 바구니 행 → 신청 값(after) — 반영(apps/api approvals/apply.sql.ts pickAfter FIELDS) · 신청 검사(dict-check.ctx.ts toCheckItem)가 읽는 칸 이름 · 형식 그대로(D-039 · T-P2-204b).
 * 공통 eng · description(문자열) · synonyms · forbidden(문자열 배열), 단어 isFormat(boolean), 도메인 dataType · length · scale(정수) · allowed · personal · encrypted(boolean) · encryptMethod,
 * 이름 · 약어 · 참조는 name · abbr · dom(변경의 바뀐 뒤 값). 미리 검사(check.ts toCheckItem)도 이 값에서 만든다 — 두 본문이 같은 값을 본다.
 *
 * 서버에 칸이 없는 폼 값(도메인그룹 · 도메인분류)은 보내지 않는다. 보안 속성 · 논리 타입 · 물리 타입 해석은 조정자 답(추천안 채택 — 그룹 · 분류 반영은 followups F-398).
 */
import { isCodeOwnType, type DictKind } from '@neodb/domain';
import { dictDataTypeOfAb, securityAfter } from '@neodb/rules';
import type { BasketRow } from './basket';
import { specOf } from './codeForm';
import { BASIS_LABEL, ENC_KEYS, KIND_KEYS, SEC_LABEL, secDelta, secSides, secTextOf, splitSec } from './change';

export type AfterValues = Record<string, unknown>;

/** 이음동의어 · 금칙어 입력 — 쉼표로 구분(목업 wd-syn ‘쉼표로 구분’), 앞뒤 공백 · 빈 칸 제외 */
export const splitList = (s: string | undefined): string[] =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** 0 이상 정수 문자열 → 수, 아니면 undefined */
const intOf = (s: string | undefined): number | undefined => (/^\d+$/.test((s ?? '').trim()) ? Number((s ?? '').trim()) : undefined);

/** 논리 타입 약어(폼 dm-type) → 사전 dataType 표준 이름(@neodb/rules dictDataTypeOfAb — 반영 · 타입 매핑과 같은 표, F-398 ②) */
export const DATA_TYPE_OF: Readonly<Record<string, string>> = Object.fromEntries(['C', 'V', 'N', 'D', 'T', 'L', 'B'].map((ab) => [ab, dictDataTypeOfAb(ab) ?? ab]));

/** 적용 범위 폼 값(‘공통’ · 시스템 코드 — change.ts scopeOptions) → after.scope · targetSystem(F-801 · D-073) */
export const scopeAfter = (v: string): AfterValues => (v.trim() === '' || v.trim() === '공통' ? { scope: 'common', targetSystem: null } : { scope: 'system', targetSystem: v.trim() });

/** 보안 속성 칸 글 → 새 칸 privacyKind + 옛 칸 personal · encrypted · encryptMethod(@neodb/rules securityAfter — change.ts secTextOf의 역) */
export const secAfter = (s: string): AfterValues => securityAfter(splitSec(s));

/** 물리 타입 표기 ‘VARCHAR(100)’ · ‘NUMERIC(9,2)’ · ‘DATETIME’ → dataType · length · scale. 형식이 다르면 dataType 글 그대로 */
export function physAfter(s: string): AfterValues {
  const v = s.trim();
  const m = /^([A-Za-z][A-Za-z0-9_ ]*?)\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?$/.exec(v);
  if (!m) return { dataType: v };
  return { dataType: m[1]!.trim(), length: m[2] === undefined ? null : Number(m[2]), scale: m[3] === undefined ? null : Number(m[3]) };
}

const NAME_LABELS = new Set(['단어명', '용어명', '엔터티명', '도메인명', '코드명']);

/** 보안 속성 변경 → 실제로 바뀐 쪽(구분 · 암호화)의 칸만(TP3803-02). 이전 값을 모르고 바꿀 값이 ‘없음’이면 둘 다 */
function secChange(before: string, v: string): AfterValues {
  const all = secAfter(v) as { privacyKind: unknown; personal: unknown; encrypted: unknown; encryptMethod: unknown };
  const d = secDelta([before, v]);
  if (!before && !d.kind && !d.enc) return all;
  return { ...(d.kind ? { privacyKind: all.privacyKind, personal: all.personal } : {}), ...(d.enc ? { encrypted: all.encrypted, encryptMethod: all.encryptMethod } : {}) };
}

/**
 * 다시 신청한 도메인의 보안 칸(TP3803-R1-03) — raw = 원래 신청의 칸 · 값. 지금 칸 글(v)이 원래 신청과 같은 쪽(구분 · 암호화)은 원래 칸 · 원래 값 그대로,
 * 그 뒤 고친 쪽(d에 있음)만 새 값
 */
function secKept(raw: Record<string, unknown>, v: string, d: ReturnType<typeof secDelta>): AfterValues {
  const now = splitSec(v), was = splitSec(secTextOf(raw)), side = secSides(raw);
  const full = secAfter(v);
  const pick = (o: Record<string, unknown>, keys: readonly string[]): AfterValues => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));
  return {
    ...(side.kind && now.kind === was.kind ? pick(raw, KIND_KEYS) : d.kind ? pick(full, KIND_KEYS) : {}),
    ...(side.enc && now.enc === was.enc ? pick(raw, ENC_KEYS) : d.enc ? pick(full, ENC_KEYS) : {}),
  };
}

/** 변경 폼 칸 하나(목업 EDIT_FIELDS 칸 이름 · 바뀐 뒤 값 · 지금 값) → after 칸. 서버에 칸이 없는 것(도메인그룹)은 빈 객체 */
export function fieldAfter(label: string, v: string, before = ''): AfterValues {
  if (NAME_LABELS.has(label)) return { name: v };
  switch (label) {
    case '영문약어명':
      return { abbr: v };
    case '영문명':
      return { eng: v };
    case '설명':
      return { description: v };
    case '이음동의어':
      return { synonyms: splitList(v) };
    case '금칙어':
      return { forbidden: splitList(v) };
    case '형식단어':
      return { isFormat: v.trim() === 'Y' };
    case '도메인':
      return { dom: v };
    case '물리 타입':
      return physAfter(v);
    case '허용 값':
      return { allowed: v };
    case SEC_LABEL:
      return secChange(before, v);
    case BASIS_LABEL:
      return { privacyBasis: v.trim() || null };
    case '적용 범위':
    case '대상 시스템':
      // 대상 시스템(코드 — 빈 값 = 공통 코드)도 같은 scope · targetSystem(D-073 · R1-01)
      return scopeAfter(v);
    default:
      return {};
  }
}

/** 신규 폼 값(forms.ts vals — 빈 값은 이미 빠짐) → after 칸 */
function addAfter(kind: DictKind, vals: Readonly<Record<string, string>>): AfterValues {
  const o: AfterValues = {};
  const v = (k: string) => (vals[k] ?? '').trim();
  if (v('eng')) o.eng = v('eng');
  if (v('desc')) o.description = v('desc');
  if (kind === 'word') {
    if (v('fmt')) o.isFormat = v('fmt') === 'Y';
    const syn = splitList(vals.syn);
    const forbid = splitList(vals.forbid);
    if (syn.length) o.synonyms = syn;
    if (forbid.length) o.forbidden = forbid;
  }
  if (kind === 'domain') {
    const ty = v('dataType');
    if (ty) o.dataType = dictDataTypeOfAb(ty) ?? ty;
    // 도메인 그룹 id(문맥 그룹 — 폼이 담을 때 gid로 싣는다, F-398). 분류 id는 문맥(DictCheckClass)에 id가 없어 아직 보내지 않는다
    if (v('gid')) o.groupId = v('gid');
    const len = intOf(vals.len);
    const sc = intOf(vals.scale);
    if (len !== undefined) o.length = len;
    if (sc !== undefined) o.scale = sc;
    if (v('allow')) o.allowed = v('allow');
    if (v('sec')) Object.assign(o, secAfter(v('sec')));
    if (v('basis')) o.privacyBasis = v('basis');
  }
  if (kind === 'code') {
    if (v('ctype')) o.codeType = v('ctype');
    // 도메인 없이 자체 규격(MD-30)
    const ownLength = intOf(vals.ownLen);
    if (isCodeOwnType(v('ownType')) && ownLength) Object.assign(o, { ownType: v('ownType'), ownLength });
  }
  return o;
}

/** 도메인분류 행 → 신청 값(계약 ClassFields) — 추가는 네 칸 모두, 변경은 바뀐 칸만, 사용 중지는 없음(사유는 항목 칸) */
function classAfter(r: BasketRow): AfterValues | undefined {
  const v = r.vals ?? {};
  if (r.op === 'add') return { name: r.name, fw: v.fw ?? '', groupId: v.gid ?? '', description: v.desc ?? '' };
  if (r.op !== 'change') return undefined;
  const c = r.chg ?? {};
  const o: AfterValues = {};
  if (c['분류명']) o.name = c['분류명'][1];
  if (c['연결 형식단어']) o.fw = c['연결 형식단어'][1];
  if (c['도메인그룹'] && v.gid) o.groupId = v.gid;
  if (c['설명']) o.description = c['설명'][1];
  return o;
}

/** 코드값 한 줄 — 상위 값 · 미사용 · 유효기간은 있을 때만(유효기간 칸이 없으면 서버가 지금 값을 그대로 둔다) */
function codeValueAfter(v: NonNullable<BasketRow['codeVals']>[number]): AfterValues {
  const o: AfterValues = { value: v.value, meaning: v.meaning, sort: v.sort };
  if (v.parentValue) o.parentValue = v.parentValue;
  if (v.status === 'retired') o.status = 'retired';
  if (v.validFrom !== undefined) o.validFrom = v.validFrom;
  if (v.validTo !== undefined) o.validTo = v.validTo;
  return o;
}

/** 행 → 신청 값. 변경은 바뀐 칸만(빈 값으로 바꾼 칸도 — 지우기), 신규는 빈 값 제외, 사용 중지 · 삭제는 사유(why — 서버는 모르는 칸이라 반영하지 않고 신청 기록에 남는다) */
export function afterOf(r: BasketRow): AfterValues | undefined {
  if (r.kind === 'class') return classAfter(r);
  let o: AfterValues = {};
  if (r.op === 'change') {
    for (const [l, [b, v]] of Object.entries(r.chg ?? {})) o = { ...o, ...(l === SEC_LABEL && r.sec ? secKept(r.sec, v, secDelta([b, v])) : fieldAfter(l, v, b)) };
    // 한 폼에서 적용 범위와 대상 시스템을 함께 바꾸면 대상 시스템이 정한다(목업: 시스템 코드의 그 시스템 — R1-01).
    // 변경을 합칠 때는 basket.ts mergeChg가 앞 변경의 짝 칸을 버려 나중에 고른 값만 남긴다(R2-01)
    const sys = r.chg?.['대상 시스템'];
    if (sys) o = { ...o, ...scopeAfter(sys[1]) };
    // 도메인그룹 변경 — 고른 그룹 id(change.ts withGroupId가 vals.gid에 싣는다, F-398 · TP3009-04)
    if (r.chg?.['도메인그룹'] && r.vals?.gid) o.groupId = r.vals.gid;
    // 코드의 규격(MD-30) — 자체 규격이면 도메인을 비우고, 도메인을 고르면 자체 규격 두 칸을 null로 함께 보낸다
    const dom = r.kind === 'code' ? r.chg?.['도메인']?.[1] : undefined;
    if (dom !== undefined) {
      const own = specOf(dom);
      o = { ...o, ...(own ? { dom: '', ...own } : { dom, ownType: null, ownLength: null }) };
    }
  } else if (r.op === 'add') {
    o = addAfter(r.kind, r.vals ?? {});
    if (r.sec) {
      const sec = r.vals?.sec ?? '';
      for (const k of [...KIND_KEYS, ...ENC_KEYS]) delete o[k];
      o = { ...o, ...secKept(r.sec, sec, splitSec(sec)) };
    }
    // 새 항목 적용 범위(rq-scope) — 시스템이면 scope=system · targetSystem, 기관 공통이면 scope=common · targetSystem=null을 명시(D-073 · TP3009-09)
    o = { ...o, ...scopeAfter(r.scope?.code ?? '') };
  } else if ((r.why ?? '').trim()) o.why = r.why!.trim();
  // 코드 그룹의 코드값 · 순번(신규 · 변경) — 반영 pickAfter가 읽는 values: [{ value, meaning, sort }]
  if (r.kind === 'code' && (r.op === 'add' || r.op === 'change') && r.codeVals?.length) o.values = r.codeVals.map(codeValueAfter);
  return Object.keys(o).length ? o : undefined;
}
