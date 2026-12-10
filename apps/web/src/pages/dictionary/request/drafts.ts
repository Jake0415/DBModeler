/**
 * 신청 초안(MD-18 · DX-03) — 이름 붙인 바구니 보관 · 불러오기 · 합치기 · 지우기. 사용자별 브라우저 저장
 * (목업 app.js 1258 ~ 1260줄 getDrafts · dictionary.html 713줄 ~ — 서버 초안 계약 없음, 제품 설명의 ‘계정별 서버 저장’은 계약이 생기면).
 */
import type { Basket, BasketRow } from './basket';

export interface Draft {
  id: string;
  name: string;
  /** 보관 시각(ISO) */
  at: string;
  items: BasketRow[];
  reason: string;
  /** 약어 중복 허용 사유(MD-01 📝 — TPG6F34-R1-01). 이 칸이 생기기 전에 보관한 초안에는 없다 */
  dupWhy?: string;
}

/**
 * 바구니에서 사용자가 쓴 글 칸(행 목록 items 밖) — 초안 보관 · 불러오기와 ?redo 자동 보관 판정(redoArchives)이 같은 목록을 쓴다(TPG6F34-R1-01).
 * 바구니에 사용자 입력 칸이 늘면 여기에 더한다(id · at은 시스템 칸).
 */
export const DRAFT_TEXTS = ['reason', 'dupWhy'] as const satisfies ReadonlyArray<keyof Basket>;
type DraftTexts = Record<(typeof DRAFT_TEXTS)[number], string>;
const textsOf = (o: Partial<Record<(typeof DRAFT_TEXTS)[number], unknown>>): DraftTexts =>
  Object.fromEntries(DRAFT_TEXTS.map((k) => [k, typeof o[k] === 'string' ? o[k] : ''])) as DraftTexts;

/** 초안 → 바구니 내용(불러오기) — 행 + 글 칸 전부 */
export const draftBasket = (d: Draft): Pick<Basket, 'items' | (typeof DRAFT_TEXTS)[number]> => ({ items: d.items, ...textsOf(d) });

/** 글 칸이 하나라도 다르면 true(없는 칸 = 빈 글) */
export const textsDiffer = (a: Partial<Record<(typeof DRAFT_TEXTS)[number], unknown>>, b: Partial<Record<(typeof DRAFT_TEXTS)[number], unknown>>): boolean => {
  const x = textsOf(a);
  const y = textsOf(b);
  return DRAFT_TEXTS.some((k) => x[k] !== y[k]);
};

export const draftStorageKey = (uid: string) => `neodb-dict-drafts-${uid}`;
/** 초안 상한 — 오래된 것부터 밀려난다 */
export const DRAFT_MAX = 20;

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readDrafts(storage: Storage, uid: string): Draft[] {
  try {
    const o: unknown = JSON.parse(storage.getItem(draftStorageKey(uid)) ?? '[]');
    return Array.isArray(o) ? o.filter((d): d is Draft => isRec(d) && typeof d.id === 'string' && typeof d.name === 'string' && Array.isArray(d.items)) : [];
  } catch {
    return [];
  }
}

/** 저장하면 true — 저장 공간이 꽉 차는 등으로 못 쓰면 false(부른 쪽이 바구니를 바꾸기 전에 확인한다 — TP2206-01) */
export function writeDrafts(storage: Storage, uid: string, list: readonly Draft[]): boolean {
  try {
    storage.setItem(draftStorageKey(uid), JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** 지금 바구니를 초안으로 — 새 초안이 맨 앞. 이름이 비면 ‘초안 n’ */
export function addDraft(list: readonly Draft[], name: string, b: Basket, now: Date, id: string): Draft[] {
  const nm = name.trim() || `초안 ${list.length + 1}`;
  return [{ id, name: nm, at: now.toISOString(), items: b.items, ...textsOf(b) }, ...list].slice(0, DRAFT_MAX);
}

/** 초안 시각 글자(목업 nowStr — YYYY-MM-DD HH:mm, 이 브라우저 시각) */
export function nowStr(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const removeDraft =(list: readonly Draft[], id: string): Draft[] => list.filter((d) => d.id !== id);
