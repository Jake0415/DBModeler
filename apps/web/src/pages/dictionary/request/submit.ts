import type { ApiError } from '@neodb/domain';
import type { BasketRow } from './basket';
export const checkReason = (_s: string): string | null => null;
export const requestTitle = (_r: BasketRow[]) => '';
export const requestBody = (_r: BasketRow[], why: string, _d: string, basket: string) => ({ type: 'dict' as const, basket, title: '', why, items: [] as Array<Record<string, unknown>> });
export const submitFailure = (_s: number, _e: ApiError, _r: BasketRow[]) => ({ text: '', marks: {} as Record<string, string>, retry: false, field: undefined as string | undefined });
