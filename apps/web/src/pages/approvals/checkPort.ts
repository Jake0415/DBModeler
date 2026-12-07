/**
 * 신청 항목 검사 포트(D-036) — 검사 결과 탭 · 요약 줄 ‘검사 실패 n건’ · 항목 거르기 ‘검사 실패’가 부르는 곳을 여기 하나로 모은다.
 * 검사 규칙(@neodb/rules checkItem)은 계약 작업 T-P2-201b가 만든다. 201b가 병합되면 `git merge origin/main` 뒤 dictCheck를 rules checkItem으로 붙인다.
 * 그 전에는 null(검사 규칙 없음) — 화면은 ‘검사 제외 · 검사 규칙 준비 중’으로 그리고, 승인 때 재검사는 서버(202 · 203)가 한다.
 */
import type { ApprovalDetail } from '@neodb/api-client';

export interface ItemCheck {
  /** 막는 문제(있으면 실패) */
  problems: string[];
  /** 경고(노랑, BH-approvals-082) */
  warns: string[];
}

/** 문서 항목마다 검사 결과(항목 순서 그대로) — null = 검사 규칙이 아직 없음 */
export type DictCheckPort = (doc: ApprovalDetail, rejected: ReadonlySet<string>) => ItemCheck[] | null;

// D-036: T-P2-201b 병합 뒤 rules checkItem으로 바꾼다
export const dictCheck: DictCheckPort = () => null;
