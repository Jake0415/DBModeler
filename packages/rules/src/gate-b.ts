import { buildDdl, type DdlInput, type GateBResult } from './ddl.js';

/**
 * 게이트 B — 출력 전 점검(T-P2-701, 20-priority Q-3 · 목업 ddl.html 206 ~ 222 · 230 ~ 283 · 300 ~ 310줄).
 * 차단(block) = 실행할 수 없는 DDL(물리명 · 타입 누락 · 무효 이름 · 불변식 · 이름 길이 · 예약어 · 이름 변경 순서 · 임시 이름) + 검수 기준 block 규칙,
 * 경고(warn) = 표준 위반(예외 · 미준수) · FK 누락 · 재추가 + 검수 기준 warn 규칙. 차단이 0이어야 내려받기 · 복사(서버는 409 CONFLICT_GATE_BLOCKED).
 * ddl()과 같은 계산을 쓴다(ddl(input).gate와 같다). 규칙 id · 문구 = @neodb/domain GATE_B_RULES · GATE_B_MESSAGES.
 */
export function gateB(input: DdlInput): GateBResult {
  return buildDdl(input).gate;
}

/** 내려받기 가능 여부 — 차단 0 */
export const gateBPasses = (g: GateBResult): boolean => g.block.length === 0;
