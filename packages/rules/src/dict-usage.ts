/**
 * 삭제 담기 영향 나눔(F-802 · TP3007-02 · 계약 DictItemDetail.usageSplit) — 목업 app.js termImpact(686 ~ 689줄):
 * ‘작업본 n곳’ = 작업본(편집 중 버전)의 사용 컬럼마다 한 곳(같은 영역의 두 컬럼 = 2곳 — 영역 수가 아니다).
 * 결재 중 n건(모델 문서 수) · 확정본 n버전은 서버가 문서에서 센 값을 그대로 싣는다.
 * usages = 조회 범위(model.view) 안 사용처 행 전부(50건 자르기 전) — 한 행 = 컬럼(속성) 하나, 엔터티 용어는 엔터티 하나.
 */
export interface DictUsageSplit {
  work: number;
  review: number;
  confirmed: number;
}

export function dictUsageSplit(usages: ReadonlyArray<{ state: string }>, docs: { review: number; confirmed: number }): DictUsageSplit {
  return { work: usages.filter((u) => u.state === 'edit').length, review: docs.review, confirmed: docs.confirmed };
}
