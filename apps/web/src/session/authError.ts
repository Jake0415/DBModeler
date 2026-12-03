// RED 단계 빈 자리 — 구현 전
import type { ApiError } from '@neodb/domain';
export type Failed = { status: number; error: ApiError };
export type LoginFailure = { text: string; field?: 'pw' };
export type ChangeFailure = { stage: 'change'; text: string; field: 'n1' } | { stage: 'login'; text: string };
export const STATE_CHANGED = '계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요';
export function rawCodeOf(_e: ApiError): string | null { return null; }
export function loginFailure(_r?: Failed): LoginFailure { return { text: '' }; }
export function changeFailure(_r?: Failed): ChangeFailure { return { stage: 'change', text: '', field: 'n1' }; }
export function isPwChangeOnly(_status: number, _e: ApiError): boolean { return false; }
