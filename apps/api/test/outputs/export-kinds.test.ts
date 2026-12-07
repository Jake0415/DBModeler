// T-P2-702 R-14 — 내려받기 감사 act가 감사 목록 ‘모델’ 칩에 들고(kinds.ts ACT_KIND — F-416 선례), 감리 좁은 범위(내려받기 접두)에 보인다.
import { describe, expect, it } from 'vitest';
import { actsOfKind, auditorVisibleAct, kindOfAct } from '../../src/audit/kinds';
import { exportAct } from '../../src/outputs/outputs.sql';

describe('[R-14] 내려받기 감사 act → model 종류 · 감리 범위', () => {
  const ACTS = ['내려받기 — DDL', '내려받기 — DDL (검토용)', '내려받기 — 테이블 정의서', '내려받기 — 테이블 정의서 (검토용)'];
  it('[R-14][BH-ddl-023] exportAct가 만드는 네 act = model, 모델 칩 질의에도 든다', () => {
    expect([exportAct('ddl', 'confirmed'), exportAct('ddl', 'review'), exportAct('table_def', 'confirmed'), exportAct('table_def', 'review')]).toEqual(ACTS);
    for (const act of ACTS) expect(kindOfAct(act), act).toBe('model');
    expect(actsOfKind('model')).toEqual(expect.arrayContaining(ACTS));
  });
  it('[R-14] 감리(auditor) 좁은 범위 AUDITOR_ACT_RULES(내려받기 접두)에 보인다', () => {
    for (const act of ACTS) expect(auditorVisibleAct(act), act).toBe(true);
  });
});
