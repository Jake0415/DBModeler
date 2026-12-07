import type { DictItemOp, DictKind } from '@neodb/domain';
export interface BasketRow { key: string; kind: DictKind; op: DictItemOp; id?: string; ver?: number; name: string; abbr?: string; dom?: string; parts?: string[]; dep?: string[]; vals?: Record<string, string>; chg?: Record<string, readonly [string, string]>; why?: string; from?: string }
export interface Basket { items: BasketRow[]; reason: string; dupWhy: string; at: string }
export const EMPTY_BASKET: Basket = { items: [], reason: '', dupWhy: '', at: '' };
export const basketStorageKey = (_u: string) => 'x';
export const readBasket = (_s: Storage, _u: string): Basket => EMPTY_BASKET;
export const writeBasket = (_s: Storage, _u: string, b: Basket, _n: Date): Basket => b;
export const addRows = (b: Basket, _r: BasketRow[]) => ({ basket: b, added: 0, skipped: 0, merged: 0 });
export const removeRow = (b: Basket, _k: string) => b;
export const orderRows = (r: BasketRow[]) => r;
export const basketBlock = (_r: BasketRow[]): string | null => null;
