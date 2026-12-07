export type SameMode = 'set' | 'pre' | 'suf' | 'rep';
export const applySame = (cur: string, _m: SameMode, _f: string, _v: string) => cur;
export const samePreview = (_l: Array<{ id: string; name: string; cur: string }>, _m: SameMode, _f: string, _v: string) => [] as unknown[];
