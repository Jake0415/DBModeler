export type IdemState = { key: string; sig: string } | null;
export const idemKeyFor = (_s: IdemState, _sig: string, gen: () => string) => ({ state: null as IdemState, key: gen() });
export const idemOutcome = (_r: { ok: boolean; status: number }): 'done' | 'unclear' => 'done';
export const idemSettle = (_s: IdemState, _o: 'done' | 'unclear'): IdemState => null;
