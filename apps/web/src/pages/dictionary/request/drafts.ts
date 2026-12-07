import type { Basket, BasketRow } from './basket';
export interface Draft { id: string; name: string; at: string; items: BasketRow[]; reason: string }
export const readDrafts = (_s: Storage, _u: string): Draft[] => [];
export const writeDrafts = (_s: Storage, _u: string, _l: Draft[]) => undefined;
export const addDraft = (l: Draft[], _n: string, _b: Basket, _d: Date, _id: string): Draft[] => l;
export const removeDraft = (l: Draft[], _id: string) => l;
