/**
 * 신청 검사 포트(D-036) — 목업 checkItem(app.js 1183줄: 같은 이름 · 금칙어 · 약어 겹침 · 분해 미등록 단어 · 형식단어 · 명명 규칙 ·
 * 도메인 그룹 · 코드값)과 용어 · 엔터티 용어 분해(decompose)는 rules(T-P2-201b) 몫이다. 화면은 규칙을 다시 만들지 않고 이 포트 하나로 부른다.
 * 201b가 병합되면 DEFAULT_CHECK를 rules checkItem으로 바꿔 끼운다. 그 전에는 검사 없음 — 규칙 위반은 신청 때 서버 400 · 409 detail로 항목별로 보인다.
 */
import type { BasketRow } from './basket';

export interface CheckProblem {
  lvl: 'block' | 'warn';
  msg: string;
  /** 문제 칸(name · abbr …) */
  f?: string;
}

/** 분해 결과 — 구성 단어 · 결합 약어 · 미등록 단어 */
export interface Analysis {
  parts: Array<{ w: string; abbr?: string; unknown?: boolean; basket?: boolean }>;
  abbr: string;
  ok: boolean;
}

export interface DictCheckPort {
  /** 규칙 검사가 붙었나 — false면 화면은 ‘신청 때 서버가 검사’ 안내 */
  readonly ready: boolean;
  check(row: BasketRow, batch: readonly BasketRow[]): CheckProblem[];
  analyze(name: string, kind: 'term' | 'entity-term', batch: readonly BasketRow[]): Analysis | null;
}

/** D-036: rules checkItem(T-P2-201b) 병합 전 — 검사 없음 */
export const DEFAULT_CHECK: DictCheckPort = { ready: false, check: () => [], analyze: () => null };
