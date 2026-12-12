/**
 * ?redo=<문서 번호> 다시 신청(목업 dictionary.html 824 ~ 835 · CL10-03) — 반려 · 회수된 내 문서의 항목 · 사유로 바구니를 다시 채운다.
 * 문서 내용은 결재 조회(approvalsGet)로 읽는다. 항목 반려 표시는 버리고 모든 항목을 담는다(목업 delete o.rej). 신청하면 새 신청번호.
 */
import type { ApprovalDetail, ApprovalItem } from '@neodb/api-client';
import type { DictKind } from '@neodb/domain';
import { codeValuesFrom, formatCodeLines } from '@neodb/rules';
import { DOM_LABEL, specText, VALS_LABEL } from './codeForm';
import { newRowKey, type BasketKind, type BasketRow, type FieldChange } from './basket';
import { DATA_TYPE_OF } from './values';
import { BASIS_LABEL, SCOPE_COMMON, SCOPE_LABEL, SEC_LABEL, SEC_OPTIONS, SYS_LABEL, secBeforeText, secRaw, secShowText, secSides, secTextOf } from './change';
import { textsDiffer } from './drafts';

/** 목업 STEP_NAME(app.js 209줄) */
export const REDO_STEP_NAME: Readonly<Record<string, string>> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인', done: '완료', withdrawn: '회수됨', rejected: '반려됨' };

/** 다시 신청할 수 있나 — 내가 올린 사전 문서이고 반려 · 회수로 끝났을 때만 */
// 공통표준 새 판(common) · 엑셀 일괄(batch) 문서는 사전 바구니로 다시 열지 않는다 — 손으로 친 주소도 막는다(F-1228). 각자 공통표준 화면 · 업로드 묶음에서 다시 한다
type RedoDoc = Pick<ApprovalDetail, 'type' | 'req' | 'step'> & { common?: unknown; batch?: unknown };
const otherFlow = (d: { common?: unknown; batch?: unknown }): 'common' | 'batch' | null => (d.common ? 'common' : d.batch ? 'batch' : null);
export const canRedo = (d: RedoDoc, meId: string): boolean =>
  d.type === 'dict' && !otherFlow(d) && d.req === meId && (d.step === 'rejected' || d.step === 'withdrawn');

/** 막힐 때 안내 — 목업 문구 그대로(공통표준 · 엑셀 일괄 문서는 다시 할 곳을 알린다) */
export const redoDenyText = (d: Pick<ApprovalDetail, 'id' | 'step'> & { common?: unknown; batch?: unknown }) => {
  const o = otherFlow(d);
  if (o === 'common') return `${d.id}는 공통표준 새 판 신청이라 여기서 다시 신청할 수 없습니다 — 공통표준 화면에서 원본을 다시 고르세요`;
  if (o === 'batch') return `${d.id}는 엑셀 일괄 신청이라 여기서 다시 신청할 수 없습니다 — 업로드 이력에서 그 묶음을 이어서 고치세요`;
  return `${d.id}는 내가 보완할 수 있는 상태가 아닙니다(${REDO_STEP_NAME[d.step] ?? d.step})`;
};
/** 못 찾음 · 볼 권한 없음(404) — 사전 상세(BH-dictionary-060)와 같은 꼴 */
export const redoMissingText = (id: string) => `${id} 문서를 찾을 수 없거나 볼 권한이 없습니다`;

/** 띠 — ‘<번호> 보완해서 다시 신청’ · 상태 · 마지막 의견 */
export interface RedoBanner {
  id: string;
  stepName: string;
  why: string;
}
export function redoBanner(d: Pick<ApprovalDetail, 'id' | 'step' | 'history'>): RedoBanner {
  const last = d.history[d.history.length - 1];
  return { id: d.id, stepName: REDO_STEP_NAME[d.step] ?? d.step, why: last?.why ?? '' };
}

const s = (v: unknown): string => (v == null ? '' : Array.isArray(v) ? v.map(String).join(', ') : typeof v === 'boolean' ? (v ? 'Y' : 'N') : String(v));
const NAME_LABEL: Readonly<Record<DictKind, string>> = { word: '단어명', term: '용어명', 'entity-term': '엔터티명', domain: '도메인명', code: '코드명' };
const TYPE_LETTER = Object.fromEntries(Object.entries(DATA_TYPE_OF).map(([k, v]) => [v, k]));

/** 보안 칸이 있나(새 칸 privacyKind — T-P3-803 · 옛 칸) */
const hasSec = (a: Record<string, unknown>) => secSides(a).kind || secSides(a).enc;
const physText = (a: Record<string, unknown>) => (a.length == null ? s(a.dataType) : `${s(a.dataType)}(${s(a.length)}${a.scale == null ? '' : `,${s(a.scale)}`})`);

/** 변경 after → 폼 칸(values.ts fieldAfter의 역). before에 같은 칸이 있으면 지금 값으로 */
function chgOf(kind: DictKind, before: Record<string, unknown>, after: Record<string, unknown>): Record<string, FieldChange> {
  const out: Record<string, FieldChange> = {};
  const put = (l: string, b: string, v: string) => (out[l] = [b, v]);
  const one: Readonly<Record<string, string>> = { name: NAME_LABEL[kind], abbr: '영문약어명', eng: '영문명', description: '설명', synonyms: '이음동의어', forbidden: '금칙어', isFormat: '형식단어', dom: '도메인', allowed: '허용 값' };
  for (const [k, l] of Object.entries(one)) if (k in after) put(l, s(before[k]), s(after[k]));
  if ('dataType' in after || 'length' in after || 'scale' in after) put('물리 타입', 'dataType' in before ? physText(before) : '', physText(after));
  if (hasSec(after)) put(SEC_LABEL, secBeforeText(before, after), secShowText(after));
  if ('privacyBasis' in after) put(BASIS_LABEL, s(before.privacyBasis), s(after.privacyBasis));
  // 적용 범위 · 대상 시스템(코드값 — values.ts scopeAfter의 역, TP3006-02). 코드는 대상 시스템 칸(빈 값 = 공통 코드), 나머지는 적용 범위(‘공통’)
  if ('scope' in after || 'targetSystem' in after) {
    const has = (o: Record<string, unknown>) => 'scope' in o || 'targetSystem' in o;
    put(kind === 'code' ? SYS_LABEL : SCOPE_LABEL, has(before) ? scopeText(kind, before) : '', scopeText(kind, after));
  }
  // 도메인 그룹 id(F-398 — values.ts afterOf가 vals.gid로 싣는다. 칸 글은 id 그대로 — 한글 이름은 F-1057)
  // 코드의 규격 · 코드값(values.ts의 역)
  if (kind === 'code') {
    const spec = (o: Record<string, unknown>) => (o.ownType ? specText(s(o.ownType), s(o.ownLength)) : s(o.dom));
    if (after.ownType) put(DOM_LABEL, spec(before), spec(after));
    const text = (o: Record<string, unknown>) => formatCodeLines(codeValsOf(o) ?? []);
    if (codeValsOf(after)) put(VALS_LABEL, text(before), text(after));
  }
  if ('groupId' in after) put('도메인그룹', s(before.groupId), s(after.groupId));
  return out;
}

/** 신청 값의 코드값 목록 — 없거나 모양이 틀리면 null */
function codeValsOf(a: Record<string, unknown>) {
  const r = codeValuesFrom(a.values);
  return r.ok ? r.values : null;
}

/** 저장값 scope · targetSystem → 폼 값(change.ts scopeOptions · sysOptions 값) */
function scopeText(kind: DictKind, a: Record<string, unknown>): string {
  if (a.scope === 'system' && a.targetSystem) return s(a.targetSystem);
  return kind === 'code' ? '' : SCOPE_COMMON;
}

/** 신규 after → 폼 값(values.ts addAfter의 역 — forms.ts vals 칸 이름) */
function valsOf(after: Record<string, unknown>): Record<string, string> {
  const o: Record<string, string> = {};
  const put = (k: string, v: unknown) => {
    const t = s(v);
    if (t) o[k] = t;
  };
  put('eng', after.eng);
  put('desc', after.description);
  put('syn', after.synonyms);
  put('forbid', after.forbidden);
  if (typeof after.isFormat === 'boolean') o.fmt = after.isFormat ? 'Y' : 'N';
  if (after.dataType != null) o.dataType = TYPE_LETTER[s(after.dataType)] ?? s(after.dataType);
  put('len', after.length);
  put('scale', after.scale);
  put('allow', after.allowed);
  const sec = secTextOf(after);
  if (sec !== SEC_OPTIONS[0]) o.sec = sec;
  put('basis', after.privacyBasis);
  put('gid', after.groupId);
  put('ctype', after.codeType);
  put('ownType', after.ownType);
  put('ownLen', after.ownLength);
  return o;
}

/**
 * 도메인분류 항목 → 행 칸(values.ts classAfter의 역). 그룹은 id 그대로 — 바구니가 이름으로 바꿔 보인다.
 * 사용 중지 사유는 신청 값이 아니라 항목의 why 칸이다
 */
const CLASS_LABEL = { name: '분류명', fw: '연결 형식단어', groupId: '도메인그룹', description: '설명' } as const;
function classPart(it: ApprovalItem): Pick<BasketRow, 'vals' | 'chg' | 'why'> {
  const a = (it.after ?? {}) as Record<string, unknown>;
  const b = (it.before ?? {}) as Record<string, unknown>;
  if (it.op === 'add') return { vals: { fw: s(a.fw), gid: s(a.groupId), desc: s(a.description) } };
  if (it.op !== 'change') return { why: s(it.why) };
  const chg: Record<string, FieldChange> = {};
  for (const [k, l] of Object.entries(CLASS_LABEL)) if (k in a) chg[l] = [s(b[k]), s(a[k])];
  return { chg, ...(a.groupId ? { vals: { gid: s(a.groupId) } } : {}) };
}

/** 문서 항목 → 바구니 행(새 행 키 — 신청하면 새 문서) */
/** rejWhy = 반려된 문서의 반려 의견(회수 문서는 빈 값) — 항목에 따로 반려 사유가 없으면 모든 항목 줄의 ‘반려되어 돌아옴 · {사유}’(BH-dictionary-175)에 쓴다. 문서 전체 반려는 항목 상태가 바뀌지 않는다 */
/** docId = 돌려받은 문서 — 행에 남겨 ?redo 때 ‘그 문서 항목뿐인 바구니’를 가린다(목업 back에 문서 번호가 든 것과 같은 몫) */
export function redoRows(items: readonly ApprovalItem[], rejWhy = '', docId?: string): BasketRow[] {
  return [...items]
    .sort((a, b) => a.seq - b.seq)
    .map((it) => {
      const after = (it.after ?? {}) as Record<string, unknown>;
      const r: BasketRow = { key: newRowKey(), kind: it.kind, op: it.op, name: it.name };
      if (it.abbr) r.abbr = it.abbr;
      if (it.op !== 'add') {
        if (it.itemId) r.id = it.itemId;
        if (it.itemVer != null) r.ver = it.itemVer;
      }
      if ((it.kind as BasketKind) === 'class') Object.assign(r, classPart(it));
      else if (it.op === 'add') {
        if (typeof after.dom === 'string' && after.dom) r.dom = after.dom;
        if (Array.isArray(after.parts) && after.parts.length) r.parts = after.parts.map(String);
        const v = valsOf(after);
        if (Object.keys(v).length) r.vals = v;
        // 새 항목 적용 범위 · 코드 대상 시스템(TP3006-02) — 시스템이면 그 코드(이름은 모르므로 코드 그대로), 공통이면 칸 없음(afterOf가 common을 싣는다)
        if (after.scope === 'system' && typeof after.targetSystem === 'string' && after.targetSystem) r.scope = { code: after.targetSystem, name: after.targetSystem };
      } else if (it.op === 'change') {
        r.chg = chgOf(it.kind as DictKind, (it.before ?? {}) as Record<string, unknown>, after);
        if (typeof after.groupId === 'string' && after.groupId) r.vals = { gid: after.groupId };
      } else r.why = s(after.why);
      const cv = it.kind === 'code' && (it.op === 'add' || it.op === 'change') ? codeValsOf(after) : null;
      if (cv) r.codeVals = cv;
      const sec = it.kind === 'domain' && (it.op === 'add' || it.op === 'change') ? secRaw(after) : null;
      if (sec) r.sec = sec;
      const back = it.rejectWhy || rejWhy;
      if (back) r.back = back;
      if (docId) r.backDoc = docId;
      return r;
    });
}

/**
 * ?redo로 그 문서를 열 때 지금 바구니를 초안으로 보관하나 — 바구니가 비었거나 모두 그 문서에서 돌아온 행이면 보관하지 않는다
 * (목업 dictionary.html 828 ~ 829줄 — ‘이미 돌아온 항목을 초안으로 보관하면 중복만 생긴다’, BH-dictionary-201)
 */
/** 행 내용 비교용 — 행 키 · 화면이 스스로 채우는 칸(pend · use · from)은 뺀다. 칸 순서와 상관없이 같은 글이 되게 키를 정렬한다 */
const VOLATILE = new Set(['key', 'pend', 'use', 'from']);
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, canon(x)]),
    );
  return v;
}
export const rowText = (r: BasketRow) => JSON.stringify(canon(Object.fromEntries(Object.entries(r).filter(([k]) => !VOLATILE.has(k)))));

/**
 * TPG6F34-01: 예외는 ‘중복 초안 방지’뿐이다 — 바구니가 그 문서에서 돌아온 내용 그대로(행 · 신청 사유 · 중복 허용 사유가 원본과 같음)일 때만 보관하지 않는다.
 * 돌려받은 뒤 사유나 행을 하나라도 고쳤으면 다시 열 때 덮어쓰기 전에 초안으로 보관한다(데이터 잃음 방지).
 * orig = 그 문서로 다시 만든 바구니(redoRows · d.why)
 */
export function redoArchives(cur: { items: readonly BasketRow[]; reason: string; dupWhy?: string }, docId: string, orig: { items: readonly BasketRow[]; reason: string }): boolean {
  if (cur.items.length === 0) return false;
  if (!cur.items.every((r) => r.backDoc === docId)) return true;
  // 글 칸은 초안이 보관하는 목록(DRAFT_TEXTS) 그대로 비교한다 — 원본에 없는 칸(중복 허용 사유)은 빈 글(TPG6F34-R1-01)
  if (textsDiffer(cur, orig)) return true;
  if (cur.items.length !== orig.items.length) return true;
  return cur.items.some((r, i) => rowText(r) !== rowText(orig.items[i]!));
}
