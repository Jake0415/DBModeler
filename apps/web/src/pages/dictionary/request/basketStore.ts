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

/** 이 사용자의 바구니와 저장 함수 */
export function useBasket(uid: string): [Basket, (next: Basket) => void] {
  const sub = useCallback((cb: () => void) => subscribe(uid, cb), [uid]);
  const b = useSyncExternalStore(sub, () => basketSnapshot(uid), () => EMPTY_BASKET);
  const save = useCallback((next: Basket) => void saveBasketNow(uid, next), [uid]);
  return [b, save];
}
