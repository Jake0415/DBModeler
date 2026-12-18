/**
 * 사전 신청 바구니(MD-13 · DX-02 · 03 · 09) — 사용자별 브라우저 저장(목업 app.js 1126 ~ 1127줄 getBasket · saveBasket — 서버 바구니 계약 없음).
 * 담은 것이 그대로 결재 문서가 된다. 순서는 rules basketOrder(목업 orderItems — 단어 → 도메인 → 용어 → 코드, 그다음 변경 · 미사용 · 삭제).
 */
import type { DictBasketItem, DictCodeValueIn, DictItemOp, DictKind } from '@neodb/domain';
import { DICT_KIND_NAME, DICT_KINDS, DICT_ITEM_OPS } from '@neodb/domain';
import { basketOrder } from '@neodb/rules';
import type { CandMark } from './candLink';
import { SEC_LABEL, secDelta } from './change';

/** 바뀐 칸 — 목업 chg[칸 이름] = [지금, 바꿀 값] */
export type FieldChange = readonly [string, string];

/** 바구니 줄의 종류 — 사전 항목 + 도메인분류(도메인 그룹 · 분류 화면 SC-17이 담는다. 추가 vals = fw · gid · group · desc, 변경 chg = 분류명 · 연결 형식단어 · 도메인그룹 · 설명) */
export type BasketKind = DictKind | 'class';
export const BASKET_KIND_NAME: Readonly<Record<BasketKind, string>> = { ...DICT_KIND_NAME, class: '도메인분류' };

/** 바구니 한 줄 — DictBasketItem(판정 칸) + 화면이 들고 있는 신청 값 */
export interface BasketRow {
  key: string;
  kind: BasketKind;
  op: DictItemOp;
  /** 변경 · 미사용 · 삭제: 대상 항목 ID · 읽을 때 버전 */
  id?: string;
  ver?: number;
  name: string;
  abbr?: string;
  dom?: string;
  parts?: string[];
  dep?: string[];
  /** 신규 값(영문명 eng · 설명 desc · 이음동의어 syn · 금칙어 forbid · 형식단어 fmt · 도메인 group · dataType · len · scale · allow · sec) */
  vals?: Record<string, string>;
  /** 변경: 바꾼 칸만 */
  chg?: Record<string, FieldChange>;
  /** 다시 신청(redo)한 도메인의 원래 신청 보안 칸 — 칸 글로는 못 담는 값(암호화 방법 등)을 그대로 지킨다(TP3803-R1-03) */
  sec?: Record<string, unknown>;
  /** 코드 그룹(kind code)의 코드값 · 순번 — 신청 값 after.values(apps/api apply.sql.ts pickAfter)로 그대로 간다(엑셀 일괄 TP3106-04) */
  codeVals?: Array<Pick<DictCodeValueIn, 'value' | 'meaning' | 'sort'> & Partial<DictCodeValueIn>>;
  /** 사용 중지 · 삭제 사유 */
  why?: string;
  /** 사용 중지 · 삭제: 담을 때 이 항목을 쓰는 모델 컬럼 수(검색 use · 상세 usageTotal) — 용어 삭제 ‘연결 끊김 경고’(FB-4) */
  use?: number;
  /** 어디서 왔나(분해: … · 복사 · 직접 등록) — 바구니 줄 아래 흐린 글 */
  from?: string;
  /**
   * 새 항목 적용 범위(목업 rq-scope · 결정 Q3) — 시스템 코드 · 이름. 없으면 기관 공통.
   * 계약(사전 신청 after)에 단어 · 도메인 · 용어 적용 범위 칸이 없어 지금은 화면(바구니)에만 둔다 — 신청 본문에는 싣지 않는다(G6F03 보고).
   */
  scope?: { code: string; name: string };
  /** ?redo로 돌아온 반려 항목의 반려 사유(목업 it.back — ‘반려되어 돌아옴 · {사유}’) */
  back?: string;
  /** 단어 변경에 따라 자동으로 담긴 용어 변경 행 — 그 단어 항목 ID(목업 it.auto · 단어 행을 빼면 함께 빠짐) */
  auto?: string;
  /** 자동 행: 그 용어가 다른 신청에서 진행 중이면 그 신청번호(볼 수 없으면 ‘다른 신청’) — 상태 ‘{번호} 진행 중’(목업 504줄) */
  pend?: string;
  /** 후보 큐에서 전환해 담은 행의 후보(BH-dictionary-200) */
  cand?: CandMark;
  /** ?redo · 반려 항목 돌려받기로 담긴 행의 원래 문서 번호(목업 back의 문서) */
  backDoc?: string;
}

export interface Basket {
  /** 바구니 묶음 ID — 신청 문서 key(dict:<id>). 같은 바구니 재시도가 같은 본문이 되게 담을 때 한 번 정하고, 신청이 끝나면 비운다 */
  id?: string;
  items: BasketRow[];
  reason: string;
  /** 약어 중복 허용 사유(MD-01 📝) */
  dupWhy: string;
  /** 마지막 저장 시각(ISO) */
  at: string;
}

export const EMPTY_BASKET: Basket = Object.freeze({ items: [], reason: '', dupWhy: '', at: '' }) as Basket;

export const basketStorageKey = (uid: string) => `neodb-basket-${uid}`;

/** 동작 이름 — 바구니 배지 · 토스트(목업 actLabel) */
export const OP_LABEL: Readonly<Record<DictItemOp, string>> = { add: '신규', change: '변경', retire: '사용 중지', delete: '삭제' };

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function rowOf(v: unknown): BasketRow | null {
  if (!isRec(v) || typeof v.key !== 'string' || typeof v.name !== 'string') return null;
  if ((v.kind !== 'class' && !(DICT_KINDS as readonly unknown[]).includes(v.kind)) || !(DICT_ITEM_OPS as readonly unknown[]).includes(v.op)) return null;
  return v as unknown as BasketRow;
}

export function readBasket(storage: Storage, uid: string): Basket {
  try {
    const raw = storage.getItem(basketStorageKey(uid));
    if (!raw) return EMPTY_BASKET;
    const o: unknown = JSON.parse(raw);
    if (!isRec(o)) return EMPTY_BASKET;
    const items = Array.isArray(o.items) ? o.items.map(rowOf).filter((x): x is BasketRow => x !== null) : [];
    const b: Basket = { items, reason: str(o.reason), dupWhy: str(o.dupWhy), at: str(o.at) };
    if (typeof o.id === 'string' && o.id) b.id = o.id;
    return b;
  } catch {
    return EMPTY_BASKET;
  }
}

export function writeBasket(storage: Storage, uid: string, b: Basket, now: Date): Basket {
  const out = { ...b, at: now.toISOString() };
  try {
    storage.setItem(basketStorageKey(uid), JSON.stringify(out));
  } catch {
    /* 저장 공간이 꽉 참 — 화면 상태는 그대로 쓴다 */
  }
  return out;
}

/**
 * 이 탭(화면을 읽은 한 번)의 표시 — 무작위 64비트. 다른 탭 · 새로고침 앞뒤의 키와 겹치지 않게 한다.
 * randomUUID는 보안 문맥(https · localhost)에서만 있어 getRandomValues를 쓴다.
 */
const TAB = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join('');
let rowSeq = 0;
/** 바구니 행 키 — 시각 + 탭 표시 + 탭 안의 증가 번호. 같은 ms에 많은 행을 담아도 겹치지 않는다(겹치면 orderRows가 한 행을 잃는다 — F-761) */
export const newRowKey = () => `b${Date.now().toString(36)}${TAB}${(rowSeq++).toString(36)}`;

/** 같은 항목 — 같은 id(도메인분류와 사전 항목은 id 체계가 따로다), 신규끼리는 같은 종류 + 이름(목업 addToBasket) */
export const sameRow = (a: BasketRow, b: BasketRow) => (a.kind === 'class') === (b.kind === 'class') && (a.id ? a.id === b.id : !b.id && a.kind === b.kind && a.name === b.name);

/**
 * 도메인그룹 id(vals.gid — after.groupId)를 새 변경(src)에 맞춘다 — src가 도메인그룹을 바꾸면 src의 gid로(없으면 이전 id를 버린다),
 * 그룹을 건드리지 않으면 row 그대로(R1-02 · F-398)
 */
function withGid(row: BasketRow, src: BasketRow): BasketRow {
  return src.chg?.['도메인그룹'] ? setGid(row, src.vals?.gid) : row;
}
/** vals.gid를 gid로(없으면 뺀다) */
function setGid(row: BasketRow, gid: string | undefined): BasketRow {
  const { gid: _old, ...rest } = row.vals ?? {};
  const vals = gid ? { ...rest, gid } : rest;
  const { vals: _v, ...base } = row;
  return Object.keys(vals).length ? { ...base, vals } : base;
}

/** 기존 변경 행을 폼으로 다시 고침 — 바뀐 칸은 폼 값 전체(next.chg)로 바꾸고 그룹 id도 next 것으로(그룹 변경이 빠졌으면 이전 id도 뺀다 — R1-02). 행 key · 자동 표시 등은 그대로 */
export function replaceChg(row: BasketRow, next: BasketRow): BasketRow {
  // 암호화 방법만 바꾼 행은 폼에 보이지 않으므로(구분 · 방향이 같음) 폼 값에 없어도 지킨다(TP3803-R1-03)
  const sec = row.sec ? row.chg?.[SEC_LABEL] : undefined;
  const keep = sec && !next.chg?.[SEC_LABEL] && !Object.keys(secDelta(sec)).length;
  const chg: Record<string, FieldChange> = { ...(keep ? { [SEC_LABEL]: sec } : {}), ...next.chg };
  // 코드값은 바뀐 칸(코드값)과 한 몸 — 새 폼에서 빠졌으면 함께 뺀다
  const { codeVals: _old, ...base } = row;
  return setGid({ ...base, chg, ...(next.codeVals ? { codeVals: next.codeVals } : {}) }, chg['도메인그룹'] ? next.vals?.gid : undefined);
}

/** 같은 저장값(after.scope · targetSystem — values.ts scopeAfter)을 바꾸는 칸 짝(D-073 · R1-01) */
const SCOPE_PAIR = ['적용 범위', '대상 시스템'] as const;

/**
 * 변경 두 번 합치기 — 칸별로 뒤 값이 이긴다. 적용 범위 · 대상 시스템은 같은 저장값이라 뒤 변경이 둘 중 하나라도 고르면
 * 앞 변경의 짝 칸은 버린다(나중에 고른 값이 이긴다 — 목업 dictionary.html 764 ~ 765 · TP3009-R2-01)
 */
function mergeChg(prev: BasketRow['chg'], next: BasketRow['chg']): BasketRow['chg'] {
  const base = { ...prev };
  if (SCOPE_PAIR.some((l) => next?.[l])) for (const l of SCOPE_PAIR) delete base[l];
  return { ...base, ...next };
}

/** 담기 — 같은 항목은 건너뛰고, 같은 항목 변경 두 번은 칸별로 합친다(뒤 값이 이김) */
export function addRows(b: Basket, rows: readonly BasketRow[]): { basket: Basket; added: number; skipped: number; merged: number } {
  const items = b.items.map((x) => ({ ...x }));
  let added = 0;
  let skipped = 0;
  let merged = 0;
  for (const r of rows) {
    const same = items.find((x) => sameRow(r, x));
    if (same && r.id && same.op === 'change' && r.op === 'change') {
      // 코드 그룹의 코드값 · 순번은 바뀐 칸(코드값)과 한 몸 — 뒤 변경이 코드값을 가지면 함께 이긴다(DX-16 · TP3106-R1-01)
      const codeVals = r.codeVals ?? same.codeVals;
      items[items.indexOf(same)] = withGid({ ...same, chg: mergeChg(same.chg, r.chg), ...(r.sec ? { sec: r.sec } : {}), ...(codeVals ? { codeVals: codeVals.map((v) => ({ ...v })) } : {}) }, r);
      merged++;
    } else if (same) skipped++;
    else {
      items.push({ ...r });
      added++;
    }
  }
  return { basket: { ...b, items }, added, skipped, merged };
}

export const removeRow = (b: Basket, key: string): Basket => ({ ...b, items: b.items.filter((x) => x.key !== key) });

const toItem = (r: BasketRow & { kind: DictKind }): DictBasketItem => {
  const o: DictBasketItem = { key: r.key, kind: r.kind, op: r.op, name: r.name };
  if (r.id !== undefined) o.id = r.id;
  if (r.ver !== undefined) o.ver = r.ver;
  if (r.abbr !== undefined) o.abbr = r.abbr;
  if (r.dom !== undefined) o.dom = r.dom;
  if (r.parts !== undefined) o.parts = r.parts;
  return o;
};

/** 의존 순서 — rules basketOrder로 정렬하고 dep를 채운다. 화면 칸(vals · chg · why …)은 그대로. 새 도메인분류는 새 단어 다음 · 도메인 앞(목업 orderItems) */
export function orderRows(rows: readonly BasketRow[]): BasketRow[] {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const out = basketOrder(rows.filter((r): r is BasketRow & { kind: DictKind } => r.kind !== 'class').map(toItem)).map((o) => {
    const { dep: _old, ...r } = byKey.get(o.key)!;
    return o.dep ? { ...r, dep: o.dep } : r;
  });
  if (out.length === rows.length) return out;
  const adds = out.filter((r) => r.op === 'add');
  return [...adds.filter((r) => r.kind === 'word'), ...rows.filter((r) => r.kind === 'class' && r.op === 'add'), ...adds.filter((r) => r.kind !== 'word'), ...rows.filter((r) => r.op !== 'add')];
}

/** 규격이 없는 코드 — 새 코드에 도메인도 자체 규격도 없거나, 변경이 도메인을 비운다(F-1184) */
const codeNoSpec = (r: BasketRow): boolean =>
  r.kind === 'code' && (r.op === 'add' ? !r.dom?.trim() && !(r.vals?.ownType && r.vals.ownLen) : r.op === 'change' && r.chg?.['도메인'] !== undefined && !r.chg['도메인'][1].trim());

/** 신청을 막는 이유(목업 queueBlock) — 없으면 null. 규칙 검사(checkItem)는 포트(check.ts — D-036) */
export function basketBlock(rows: readonly BasketRow[]): string | null {
  if (!rows.length) return '바구니가 비어 있습니다';
  if (rows.some((r) => r.op === 'change' && !Object.keys(r.chg ?? {}).length)) return '변경 행에 바꾼 칸이 없습니다 — [고치기]로 값을 바꾸세요';
  if (rows.some((r) => (r.op === 'retire' || r.op === 'delete') && !(r.why ?? '').trim())) return '사용 중지 · 삭제 사유를 입력하세요';
  const noSpec = rows.find(codeNoSpec);
  if (noSpec) return `코드 ‘${noSpec.name}’에 도메인도 자체 규격(타입 · 길이)도 없습니다 — [고치기]로 정하세요`;
  return null;
}
