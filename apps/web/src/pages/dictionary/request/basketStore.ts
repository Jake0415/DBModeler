/**
 * 바구니 저장소(화면용) — 사용자별 브라우저 저장(basket.ts)을 화면 여러 곳(사전 · 직접 등록 · 상단 바 배지)이 같이 본다.
 * 같은 탭은 문서 이벤트, 다른 탭은 storage 이벤트로 따라간다(BH-dictionary-012 · 목업 app.js 1131줄).
 */
import { useCallback, useSyncExternalStore } from 'react';
import { EMPTY_BASKET, basketStorageKey, readBasket, writeBasket, type Basket } from './basket';

const EVT = 'neodb-basket';
const store = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage);

function subscribe(uid: string, cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === basketStorageKey(uid)) cb();
  };
  window.addEventListener('storage', onStorage);
  document.addEventListener(EVT, cb);
  return () => {
    window.removeEventListener('storage', onStorage);
    document.removeEventListener(EVT, cb);
  };
}

/** 같은 저장 글자면 같은 객체(useSyncExternalStore가 매번 다른 값을 받으면 그리기를 되풀이한다) */
const cache = new Map<string, { raw: string | null; b: Basket }>();
export function basketSnapshot(uid: string): Basket {
  const s = store();
  if (!s || !uid) return EMPTY_BASKET;
  const raw = s.getItem(basketStorageKey(uid));
  const c = cache.get(uid);
  if (c && c.raw === raw) return c.b;
  const b = readBasket(s, uid);
  cache.set(uid, { raw, b });
  return b;
}

export function saveBasketNow(uid: string, b: Basket): Basket {
  const s = store();
  if (!s) return b;
  const out = writeBasket(s, uid, b, new Date());
  document.dispatchEvent(new Event(EVT));
  return out;
}

/** 지금 저장된 바구니(다른 탭 · 앞선 저장 포함)에 고침을 적용해 저장 — 응답을 기다린 뒤 쓰는 곳은 이것으로(TP2204-01: 요청 시작 때 바구니를 통째로 쓰지 않음) */
export function updateBasketNow(uid: string, fn: (cur: Basket) => Basket): Basket {
  return saveBasketNow(uid, fn(basketSnapshot(uid)));
}

/**
 * 바구니에서 줄이 빠지는지 지켜보기(빼기 · 비우기 · 신청 — TP6G7C2-RR1-01). 지켜보는 동안 바뀔 때마다(같은 탭 · 다른 탭) 앞 상태와 견주므로
 * 시작 때 바구니가 비어 있어도 ‘담았다가 마지막 줄을 뺀’ 것을 알아챈다. removed()는 지금까지 한 번이라도 줄이 빠졌는지.
 */
export function watchBasketRemoval(uid: string): { removed: () => boolean; stop: () => void } {
  if (typeof window === 'undefined' || typeof document === 'undefined') return { removed: () => false, stop: () => undefined };
  const keysOf = () => new Set(basketSnapshot(uid).items.map((x) => x.key));
  let keys = keysOf();
  let gone = false;
  const check = () => {
    const now = keysOf();
    if ([...keys].some((k) => !now.has(k))) gone = true;
    keys = now;
  };
  const stop = subscribe(uid, check);
  return {
    removed: () => {
      check();
      return gone;
    },
    stop,
  };
}

/** 이 사용자의 바구니 · 통째 저장 · 함수형 고침 */
export function useBasket(uid: string): [Basket, (next: Basket) => void, (fn: (cur: Basket) => Basket) => void] {
  const sub = useCallback((cb: () => void) => subscribe(uid, cb), [uid]);
  const b = useSyncExternalStore(sub, () => basketSnapshot(uid), () => EMPTY_BASKET);
  const save = useCallback((next: Basket) => void saveBasketNow(uid, next), [uid]);
  const update = useCallback((fn: (cur: Basket) => Basket) => void updateBasketNow(uid, fn), [uid]);
  return [b, save, update];
}
