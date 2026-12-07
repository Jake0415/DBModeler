/**
 * 표준 판정(T-P2-602a — @neodb/rules stdJudge 결과의 이름표). 목업 app.js stdJudge 1843줄 · 02-flows 327줄
 * ‘판정 · 숫자는 하나: 표준 · 사전에 있음 · 조합 가능 · 신청 중 · 미등록 단어 · 검수 기준 위반 · 예외 · 비대상’.
 * 602(확정 신청 재검사) · 501(판정 투영) · 화면(표준 맞추기 · 진행 띠)이 같은 이름 · 같은 수를 쓴다.
 */

/** 행 상태(목업 st) — 순서는 02-flows 327줄 이름 순서 */
export const STD_JUDGE_STATES = ['ok', 'okapply', 'comb', 'req', 'unreg', 'rule', 'ex', 'na'] as const;
export type StdJudgeState = (typeof STD_JUDGE_STATES)[number];

export const STD_JUDGE_LABEL: Readonly<Record<StdJudgeState, string>> = {
  ok: '표준',
  okapply: '사전에 있음',
  comb: '조합 가능',
  req: '신청 중',
  unreg: '미등록 단어',
  rule: '검수 기준 위반',
  ex: '예외',
  na: '비대상',
};

/** ‘할 일’로 세는 상태(02-flows 327 — 신청 중 제외) */
export const STD_JUDGE_TODO: readonly StdJudgeState[] = ['okapply', 'comb', 'unreg', 'rule'];

/**
 * 행 코드(목업 code) — 같은 상태 안의 까닭:
 * OK 표준 연결 · T-HAVE 사전에 같은 용어 있음 · T-WAIT 신청(연결 · 열린 신청) 진행 중 · T-DONE 연결 신청 완료 · T-ENDED 연결 신청 반려 · 회수 ·
 * T-GONE 연결한 용어가 사전에서 사라짐 · T-COMB 단어로 조합 가능 · T-SUS 조합 가능(1음절 분해 의심) · E-NAME 엔터티 용어 미정 ·
 * W-PEND 결재 중 단어 포함 · W-CAND 후보 대기열 단어 · W-UNREG 미등록 단어 · P-RULE 검수 기준 block 위반 · X-EX 예외 · X-NA 비대상 표시 · X-NA-RULE 비대상 규칙.
 */
export const STD_JUDGE_CODES = [
  'OK', 'T-HAVE', 'T-WAIT', 'T-DONE', 'T-ENDED', 'T-GONE', 'T-COMB', 'T-SUS', 'E-NAME', 'W-PEND', 'W-CAND', 'W-UNREG', 'P-RULE', 'X-EX', 'X-NA', 'X-NA-RULE',
] as const;
export type StdJudgeCode = (typeof STD_JUDGE_CODES)[number];
