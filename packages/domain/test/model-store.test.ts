import { describe, expect, it } from 'vitest';
import { MODEL_BATCH_KINDS, MODEL_CHECKPOINT_KINDS, MODEL_CHECKPOINT_LISTED, isListedCheckpoint } from '../src/model-store.js';

// T-P2-402b 모델 저장 표의 값 목록(§13.1 작업본 시점 · 되돌리기) — DB 검사 목록과 같은지는 packages/db/test/model-store.test.ts.
describe('모델 저장 값 목록', () => {
  it('[ARCH-13.1] 체크포인트 종류 — 자동 시점 4 · 수동(W2 칸만) · 서버용 periodic · submit', () => {
    expect(MODEL_CHECKPOINT_KINDS).toEqual(['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual', 'periodic', 'submit']);
  });

  it('[ARCH-13.1] 목록에 보이는 시점 — periodic · submit을 뺀 나머지이고 모두 종류 목록 안에 있다', () => {
    expect(MODEL_CHECKPOINT_LISTED).toEqual(['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual']);
    for (const k of MODEL_CHECKPOINT_LISTED) expect(MODEL_CHECKPOINT_KINDS).toContain(k);
    expect(MODEL_CHECKPOINT_LISTED).not.toContain('periodic');
    expect(MODEL_CHECKPOINT_LISTED).not.toContain('submit');
    expect(isListedCheckpoint('daily_first')).toBe(true);
    expect(isListedCheckpoint('periodic')).toBe(false);
    expect(isListedCheckpoint('submit')).toBe(false);
  });

  it('[ARCH-13.1] 변경 묶음 종류 — 가져오기 2 · 일괄 적용 · 되돌리기', () => {
    expect(MODEL_BATCH_KINDS).toEqual(['import_excel', 'import_ddl', 'bulk', 'restore', 'purge', 'move', 'import_dbcat']); // move — T-P5-101 ERD-06 · import_dbcat — T-P5-208 C3-5
  });
});
