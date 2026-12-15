/** DB 카탈로그 탭들이 함께 쓰는 조각 — 하단 안내 한 줄(BH-db-catalog-033) · 세션 실패 처리 모양 · 접근 거부 안내 */
import { NEXT_LINE, NO_VIEW_HEAD, NO_VIEW_WHY } from './rules';
import { DbcatError } from './queries';

export type OnFail = (status: number, e: { code: string; message: string; detail?: unknown }) => boolean;

export const Next = () => <div className="caption muted dc-next">{NEXT_LINE}</div>;

/** 서버가 카탈로그 접근을 거부함(403 — 권한 회수 · 조회 범위 밖) */
export const isDenied = (e: unknown): boolean => e instanceof DbcatError && e.status === 403;

/** 탭 조회가 403이면 탭 · 도구 모음 대신 이 안내(목업 dc-gate 문구 — 계약 §1 dbcat.view, TP5206-02) */
export const Denied = () => (
  <div className="pad" id="dc-deny">
    <div className="empty u-p-32 u-tc">
      <span className="et">{NO_VIEW_HEAD}</span>
      <div className="caption muted">{NO_VIEW_WHY}</div>
    </div>
  </div>
);
