/**
 * 목업 상태 판정(T-P2-G6F13 수정 2) — 화면에서 뽑은 값만 받아 문제를 글로 돌려준다(‘’ = 통과).
 * state-check.ts가 expect.poll로 다시 뽑아 가며 부르고, scripts/test/state-judge.test.ts가 단위로 시험한다.
 */

/** 현재 단계 항목: 보이는지 · 자기와 자손 요소의 글(앞뒤 공백 뺌) */
export type StepItem = { visible: boolean; texts: string[] };
/** 버튼 항목: 보이는지 · 쓸 수 없는지(disabled · aria-disabled="true") */
export type ButtonItem = { visible: boolean; off: boolean };

/** 영역 안 aria-current="step" 항목을 숨김과 상관없이 모두 세어 정확히 1개 · 보임 · 단계 이름 요소 포함(TPG6F13-01) */
export function judgeCurrentStep(items: StepItem[], label: string): string {
  if (items.length !== 1) return `현재 단계(aria-current="step") 항목이 숨은 항목 포함 ${items.length}개 — 정확히 1개여야 합니다`;
  const [item] = items;
  if (!item.visible) return '현재 단계 항목이 보이지 않습니다';
  if (!item.texts.includes(label)) return `현재 단계 항목에 ‘${label}’ 요소가 없습니다(${item.texts[0] ?? ''})`;
  return '';
}

/** 쓸 수 없어야 하는 버튼. dim = 보이는 것이 있어야 하고, 보이는 것은 모두 흐림. '#…'(id)는 1개를 넘으면 실패(TPG6F13-02) */
export function judgeBlocked(items: ButtonItem[], rule: 'dim' | 'hidden-or-dim', what: string): string {
  if (what.startsWith('#') && items.length > 1) return `${what} 요소가 ${items.length}개 — id는 하나여야 합니다`;
  const shown = items.filter((i) => i.visible);
  if (rule === 'dim' && shown.length === 0) return `${what} 버튼이 보이지 않습니다`;
  if (shown.some((i) => !i.off)) return `${what} 버튼을 쓸 수 있습니다(흐림 아님)`;
  return '';
}

/** 결과 표 모든 행: 넘긴 칸(이름 · 약어) 중 하나가 text로 시작(대소문자 무시 — 목업 dictionary.html 두 글자 검색 규칙, TPG6F13-04) */
export function judgePrefix(rows: string[][], text: string): string {
  if (rows.length === 0) return '결과 표 행이 없습니다';
  const want = text.toUpperCase();
  const bad = rows.findIndex((cells) => !cells.some((c) => c.trim().toUpperCase().startsWith(want)));
  return bad < 0 ? '' : `${bad + 1}번째 행(${rows[bad].map((c) => c.trim()).join(' · ')})의 어느 칸도 ‘${text}’로 시작하지 않습니다`;
}
