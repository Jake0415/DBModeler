/** DB 카탈로그 탭들이 함께 쓰는 조각 — 하단 안내 한 줄(BH-db-catalog-033) · 세션 실패 처리 모양 */
import { NEXT_LINE } from './rules';

export type OnFail = (status: number, e: { code: string; message: string; detail?: unknown }) => boolean;

export const Next = () => <div className="caption muted dc-next">{NEXT_LINE}</div>;
