/**
 * 모델 검증 규칙 포트(D-036 방식 — checkPort.ts 선례). 머리 배지 · 모델 검증 패널 · 제출 직전 검사가 부르는 곳을 여기 하나로 모은다.
 * 검증 규칙 `rules.modelCheck`는 아직 없다(601 계약에 없음 — 602가 서버 재검사에 쓸 함수, 계약 담당이 만든다).
 * 그 전에는 null(검증 규칙 없음) — 패널은 ‘검증 규칙 준비 중’으로 그리고, 확정 신청 때 서버가 다시 검사한다(422 detail.items가 기준).
 * 필요한 모양: modelCheck(snapshot body, { inputRules, naming, dict }) → { block, warn, items: ModelCheckItem[] }.
 */
import type { ModelCheckItem } from '@neodb/domain';

export interface ModelCheckInput {
  areaId: string;
  ver: number;
}

/** 지금 작업본의 검증 항목 — null = 검증 규칙이 아직 없음 */
export type ModelCheckPort = (input: ModelCheckInput) => ModelCheckItem[] | null;

// D-042 ④: rules.modelCheck가 생기면 이 한 줄을 그 함수로 바꾼다
export const modelCheck: ModelCheckPort = () => null;

/** 차단 · 경고 수 */
export function checkCounts(items: readonly ModelCheckItem[]): { block: number; warn: number } {
  const block = items.filter((x) => x.lvl === 'block').length;
  return { block, warn: items.length - block };
}
