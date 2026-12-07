/**
 * 신청 제출(approvalsCreate — 목업 dictionary.html 686 ~ 710줄): 사유 검사 · 제목 · 본문 · 실패 해석.
 * 규칙 검사(같은 이름 · 금칙어 · 약어 겹침 · 분해 …)는 화면이 다시 만들지 않는다 — 서버 400 · 409 detail을 항목별로 보여 준다(D-036 · check.ts 포트).
 */
import { APPR_REASON_MAX, APPR_REASON_MIN, DICT_KIND_NAME, type ApiError } from '@neodb/domain';
import type { ApprovalCreate, DictRequestItem } from '@neodb/api-client';
import { failureText } from '../../../session/failure';
import { orderRows, type Basket, type BasketRow } from './basket';

/** 사유 — 앞뒤 공백 제외 1 ~ 1,000자. 통과면 null */
export function checkReason(s: string): string | null {
  const n = s.trim().length;
  if (n < APPR_REASON_MIN) return '신청 사유를 입력해야 올릴 수 있습니다';
  if (n > APPR_REASON_MAX) return `신청 사유는 ${APPR_REASON_MAX.toLocaleString('en-US')}자까지 입력할 수 있습니다`;
  return null;
}

/** 제목 — 종류 먼저(목업 226줄 · 사용성 B6): ‘단어·용어 제출 외 1건 등록’ */
export function requestTitle(rows: readonly BasketRow[]): string {
  const L = orderRows(rows);
  if (!L.length) return '';
  const kinds = [...new Set(L.map((r) => DICT_KIND_NAME[r.kind]))].join('·');
  const act = L.every((r) => r.op === 'change') ? '변경' : L.every((r) => r.op === 'add') ? '등록' : '등록 · 변경';
  return `${kinds} ${L[0]!.name}${L.length > 1 ? ` 외 ${L.length - 1}건` : ''} ${act}`;
}

/** 변경 폼 칸 이름 → 신청 값 칸(after) — 목업 EDIT_FIELDS(app.js 1100줄)의 이름 */
export const FIELD_KEY: Readonly<Record<string, string>> = {
  단어명: 'name',
  용어명: 'name',
  엔터티명: 'name',
  도메인명: 'name',
  영문약어명: 'abbr',
  영문명: 'eng',
  설명: 'description',
  이음동의어: 'synonyms',
  금칙어: 'forbidden',
  형식단어: 'fmt',
  도메인: 'dom',
  '물리 타입': 'dataType',
  '허용 값': 'allowed',
  도메인그룹: 'group',
  '보안 속성': 'security',
};
/** 신규 폼 값 칸 → after 칸 */
const VAL_KEY: Readonly<Record<string, string>> = { desc: 'description', syn: 'synonyms', forbid: 'forbidden', allow: 'allowed', sec: 'security' };


function afterOf(r: BasketRow): Record<string, string> | undefined {
  const o: Record<string, string> = {};
  if (r.op === 'change') {
    for (const [l, [, v]] of Object.entries(r.chg ?? {})) o[FIELD_KEY[l] ?? l] = v;
  } else if (r.op === 'add') {
    for (const [k, v] of Object.entries(r.vals ?? {})) if (v.trim()) o[VAL_KEY[k] ?? k] = v.trim();
  } else if ((r.why ?? '').trim()) o.why = r.why!.trim();
  return Object.keys(o).length ? o : undefined;
}

/** 신청 본문(계약 ApprovalCreate) — 의존 순서, 변경은 바뀐 칸만, 약어 중복 사유는 새 단어에 */
/** dupKeys = 약어 중복 사유를 실을 행(비슷한 약어 경고가 있는 행 — F-374). 없으면 새 단어 모두 */
export function requestBody(rows: readonly BasketRow[], why: string, dupWhy: string, basket: string, dupKeys?: ReadonlySet<string>): ApprovalCreate {
  const dup = dupWhy.trim();
  const items = orderRows(rows).map((r): DictRequestItem => {
    const o: DictRequestItem = { key: r.key, kind: r.kind, op: r.op, name: r.name };
    if (r.op !== 'add') {
      if (r.id !== undefined) o.itemId = r.id;
      if (r.ver !== undefined) o.itemVer = r.ver;
    }
    if (r.op === 'add') {
      if (r.abbr !== undefined) o.abbr = r.abbr;
      if (r.dom) o.dom = r.dom;
      if (r.parts?.length) o.parts = r.parts;
      if (dup && r.kind === 'word' && (!dupKeys || dupKeys.has(r.key))) o.dupReason = dup;
    }
    const a = afterOf(r);
    if (a) o.after = a;
    return o;
  });
  return { type: 'dict', basket, title: requestTitle(rows), why: why.trim(), items };
}

/** 바구니 스냅숏 → 보낼 신청 본문 — 그 시점 저장된 바구니 ID · 행 · 사유 그대로(R3-01). 제출이 보내는 본문과 서명은 모두 이 함수의 결과다 */
export type SubmitSnap = Pick<Basket, 'id' | 'items' | 'reason' | 'dupWhy'>;
export const basketRequest = (snap: SubmitSnap, dupKeys?: ReadonlySet<string>): ApprovalCreate => requestBody(snap.items, snap.reason, snap.dupWhy, snap.id ?? '', dupKeys);

/** 본문 서명 = 키를 정렬한 JSON — 같은 값이면 칸 순서와 상관없이 같은 글 */
export const bodySig = (v: ApprovalCreate): string =>
  JSON.stringify(v, (_k, x: unknown) => (isRec(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
/**
 * 제출 서명 = 보낼 본문(basketRequest 결과) 그대로의 정렬된 JSON — 칸을 따로 고르거나 빼지 않는다(R2-02 · R3-01, 바구니 ID 포함).
 * dupKeys(약어 중복 사유를 실을 행)는 검사 결과가 정하므로, 결과가 나오기 전 비교는 생략(= 모든 새 단어 — 사유 글의 변경은 잡는다)하고 본문을 만들 때는 같은 dupKeys로 양쪽을 만든다.
 */
export const requestSig = (snap: SubmitSnap, dupKeys?: ReadonlySet<string>): string => bodySig(basketRequest(snap, dupKeys));

/** 실패 해석 — text = 토스트 · 경고, marks = 항목 키별 표시, field = 칸(why …), retry = 같은 키로 다시 시도, auth = 401(로그인으로) */
export interface SubmitFailure {
  text: string;
  marks: Record<string, string>;
  field?: string;
  retry: boolean;
  auth?: boolean;
}

export const MARK_DUP = '다른 신청이 진행 중';
export const MARK_STALE = '사전이 바뀌었습니다 — 다시 불러오기';
export const FORBIDDEN_TEXT = '사전 신청 권한이 없습니다 — 모델러 · DA만 올릴 수 있습니다';
const STALE_TEXT = '신청하지 않았습니다. 그사이 사전 항목이 바뀌었습니다. 표시한 항목을 빼고 다시 담으세요';
const GAP_TEXT = '신청하지 않았습니다. 다른 DA가 없어 결재가 멈춥니다. 기관 담당자에게 DA 지정을 요청하세요';

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const detailItems = (e: ApiError): string[] => (isRec(e.detail) && Array.isArray(e.detail.items) ? e.detail.items.filter((x): x is string => typeof x === 'string') : []);
const cause = (msg: string) => {
  const p = msg.split(/\.\s+/);
  return p.length >= 3 ? p[1]! : msg;
};

export function submitFailure(status: number, e: ApiError, rows: readonly BasketRow[]): SubmitFailure {
  const marksOf = (keys: string[], m: string) => Object.fromEntries(keys.filter((k) => rows.some((r) => r.key === k)).map((k) => [k, m]));
  if (status === 0 || status >= 500) return { text: failureText('신청', e), marks: {}, retry: true };
  if (status === 401) return { text: '', marks: {}, retry: false, auth: true };
  if (status === 403) return { text: FORBIDDEN_TEXT, marks: {}, retry: false };
  if (status === 409 && e.code === 'CONFLICT_DUPLICATE') {
    const keys = detailItems(e);
    if (!keys.length) return { text: e.message, marks: {}, retry: false, ...(e.field ? { field: e.field } : {}) };
    const names = rows.filter((r) => keys.includes(r.key)).map((r) => r.name);
    return { text: `다른 신청이 먼저 들어왔습니다 — ${names.join(', ')}. 그 항목을 바구니에서 빼고 다시 신청하세요`, marks: marksOf(keys, MARK_DUP), retry: false };
  }
  if (status === 409 && e.code === 'CONFLICT_STALE_REVISION') return { text: STALE_TEXT, marks: marksOf(detailItems(e), MARK_STALE), retry: false };
  if (status === 409 && e.code === 'CONFLICT_STATE') return { text: GAP_TEXT, marks: {}, retry: false };
  if (status === 400) return { text: e.message, marks: marksOf(detailItems(e), cause(e.message)), retry: false, ...(e.field ? { field: e.field } : {}) };
  return { text: failureText('신청', e), marks: {}, retry: false };
}
