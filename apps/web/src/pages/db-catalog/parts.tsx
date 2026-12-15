/** DB 카탈로그 탭들이 함께 쓰는 조각 — 하단 안내 한 줄(BH-db-catalog-033) · 세션 실패 처리 모양 · 접근 거부 판정 · 열람 제한 안내 */
import { NEXT_LINE } from './rules';
import { DbcatError } from './queries';

export type OnFail = (status: number, e: { code: string; message: string; detail?: unknown }) => boolean;

export const Next = () => <div className="caption muted dc-next">{NEXT_LINE}</div>;

/**
 * 403 구분(TP5206-02) — 서버 오류 코드 기준.
 * - 열람 제한: 403이고 detail.reason = 'snapshot'(결재 중 제출 사본 열람 회수 — dbcat-model recheckReview, C2X-01). 볼 권한은 있고 일부만 막힘 → 탭 안 안내.
 * - 볼 권한 없음: 그 밖의 403(FORBIDDEN — dbcat.view 회수 · FORBIDDEN_SCOPE — 조회 범위 밖 · FORBIDDEN_STALE_PERMISSION) → 페이지 접근 거부 화면.
 */
const reasonOf = (e: DbcatError): unknown => (e.error.detail && typeof e.error.detail === 'object' ? (e.error.detail as { reason?: unknown }).reason : undefined);
// ddl outputsPort snapshotDenied와 같은 기준(403 · FORBIDDEN · detail.reason=snapshot)
export const isRestricted = (e: unknown): e is DbcatError => e instanceof DbcatError && e.status === 403 && e.error.code === 'FORBIDDEN' && reasonOf(e) === 'snapshot';
export const isNoView = (e: unknown): boolean => e instanceof DbcatError && e.status === 403 && !isRestricted(e);

/** 열람 제한 403 — 탭은 남기고 탭 안에 서버 안내(볼 권한 없음은 페이지가 dc-gate로 바꾼다) */
export const Restricted = (p: { error: DbcatError }) => (
  <div className="pad" id="dc-deny">
    <div className="empty u-p-32 u-tc">
      <span className="et">{p.error.message}</span>
      <div className="caption muted">결재 중인 제출 사본은 신청자 · 결재 담당자만 열람합니다. 확정본을 기준으로 다시 보거나 Admin에게 요청하세요.</div>
    </div>
  </div>
);
