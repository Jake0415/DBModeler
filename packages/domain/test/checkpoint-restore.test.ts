import { describe, expect, it } from 'vitest';
import {
  CHECKPOINT_AUDIT_ACTS, CHECKPOINT_CONFIRMED_ID, CHECKPOINT_RESTORE_MAX_KEYS, CHECKPOINT_RESTORE_MODES,
  checkCheckpointRestoreBody, checkpointChangesFromSeq, checkpointIdOf, checkpointAuditAct, parseCheckpointId,
} from '../src/checkpoint-restore.js';
import { MODEL_CHECKPOINT_LISTED } from '../src/model-store.js';
import { ERROR_CODES, ERRORS, apiError, httpStatusOf } from '../src/index.js';
import { MESSAGES, checkMessage, checkMessageForm } from '../src/messages.js';

// T-P2-406k 작업본 시점 계약(§13.1 309 ~ 316줄 — 시점 목록 · 되돌리기). 판정 · 적용 로직은 406kc · 406kb.
describe('시점 id', () => {
  it('[ARCH-13.1][W-4] checkpointIdOf — <seq>-<kind>, 목록 종류만 · 음수 · 소수는 거부', () => {
    expect(checkpointIdOf(412, 'before_import')).toBe('412-before_import');
    expect(checkpointIdOf(0, 'daily_first')).toBe('0-daily_first');
    expect(() => checkpointIdOf(-1, 'manual')).toThrow();
    expect(() => checkpointIdOf(1.5, 'manual')).toThrow();
    expect(() => checkpointIdOf(1, 'periodic' as never)).toThrow();
  });

  it('[ARCH-13.1][W-4] parseCheckpointId 표 — 정상 · confirmed · periodic · submit · 음수 · 문자 섞임 · 대문자 · 앞 0', () => {
    const cases: Array<[string, unknown]> = [
      ['412-before_import', { kind: 'checkpoint', seq: 412, cpKind: 'before_import' }],
      ['0-daily_first', { kind: 'checkpoint', seq: 0, cpKind: 'daily_first' }],
      ['7-manual', { kind: 'checkpoint', seq: 7, cpKind: 'manual' }],
      ['confirmed', { kind: 'confirmed' }],
      ['12-periodic', null], ['12-submit', null], ['-1-manual', null], ['12a-manual', null], ['12-MANUAL', null],
      ['CONFIRMED', null], ['012-manual', null], ['12-', null], ['-manual', null], ['', null], ['12-before_import-x', null],
      ['99999999999999999999-manual', null], ['1.5-manual', null], [' 12-manual', null],
    ];
    for (const [s, want] of cases) expect(parseCheckpointId(s), s).toEqual(want);
    expect(CHECKPOINT_CONFIRMED_ID).toBe('confirmed');
  });

  it('[ARCH-13.1][W-4] 목록 종류마다 checkpointIdOf ↔ parseCheckpointId 왕복', () => {
    for (const k of MODEL_CHECKPOINT_LISTED) for (const seq of [0, 1, 412, Number.MAX_SAFE_INTEGER]) {
      expect(parseCheckpointId(checkpointIdOf(seq, k))).toEqual({ kind: 'checkpoint', seq, cpKind: k });
    }
  });
});

describe('되돌리기 본문 · 감사', () => {
  it('[ARCH-13.1][W-5] mode = pick · all, keys 최대 개수', () => {
    expect(CHECKPOINT_RESTORE_MODES).toEqual(['pick', 'all']);
    expect(CHECKPOINT_RESTORE_MAX_KEYS).toBe(20000);
  });

  it('[ARCH-13.1][W-5] 감사 act — 선택 = 작업본 되돌리기, 전체 = 작업본 전체 되돌리기(BH-522)', () => {
    expect(CHECKPOINT_AUDIT_ACTS).toEqual({ pick: '작업본 되돌리기', all: '작업본 전체 되돌리기' });
    expect(checkpointAuditAct('pick')).toBe('작업본 되돌리기');
    expect(checkpointAuditAct('all')).toBe('작업본 전체 되돌리기');
  });

  it('[ARCH-13.1][W-5] 오류 코드 RESTORE_PLAN_CHANGED — 409 · ERROR_DEFS · messages 둘 다 · 실패 세 문장', () => {
    expect(ERROR_CODES).toContain('RESTORE_PLAN_CHANGED');
    expect(httpStatusOf('RESTORE_PLAN_CHANGED')).toBe(409);
    const key = ERRORS.RESTORE_PLAN_CHANGED.key;
    expect(MESSAGES[key]).toBeDefined();
    expect(checkMessage(key)).toEqual([]);
    const { code, message } = apiError('RESTORE_PLAN_CHANGED');
    expect(code).toBe('RESTORE_PLAN_CHANGED');
    expect(checkMessageForm(message, 'failure')).toEqual([]);
    expect(message).toBe('되돌리지 않았습니다. 그사이 저장본이 바뀌었습니다. 다시 비교한 뒤 되돌리세요');
  });
});

describe('되돌리기 본문 검사(수정 1 — TP2406k-01)', () => {
  it('[ARCH-13.1][W-5] all은 빈 keys 허용(keys 무시) · pick은 빈 keys = VALIDATION_REQUIRED_SELECT · 20000 넘음 · 형식 틀림 = VALIDATION_FORMAT', () => {
    expect(checkCheckpointRestoreBody({ mode: 'all', keys: [], baseSeq: 0 })).toEqual({ ok: true, body: { mode: 'all', keys: [], baseSeq: 0 } });
    expect(checkCheckpointRestoreBody({ mode: 'all', keys: ['a', 'b'], baseSeq: 3 })).toEqual({ ok: true, body: { mode: 'all', keys: [], baseSeq: 3 } });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: [], baseSeq: 3 })).toEqual({ ok: false, code: 'VALIDATION_REQUIRED_SELECT', field: 'keys' });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: ['a'], baseSeq: 3 })).toEqual({ ok: true, body: { mode: 'pick', keys: ['a'], baseSeq: 3 } });
    const max = Array.from({ length: CHECKPOINT_RESTORE_MAX_KEYS }, (_, i) => `k${i}`);
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: max, baseSeq: 1 }).ok).toBe(true);
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: [...max, 'x'], baseSeq: 1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'keys' });
    expect(checkCheckpointRestoreBody({ mode: 'all', keys: [...max, 'x'], baseSeq: 1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'keys' });
    expect(checkCheckpointRestoreBody({ mode: 'some', keys: ['a'], baseSeq: 1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'mode' });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: ['a'], baseSeq: -1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'baseSeq' });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: ['a'], baseSeq: 1.5 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'baseSeq' });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: [''], baseSeq: 1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'keys' });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: ['k'.repeat(201)], baseSeq: 1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'keys' });
    expect(checkCheckpointRestoreBody({ mode: 'pick', keys: 'a', baseSeq: 1 })).toEqual({ ok: false, code: 'VALIDATION_FORMAT', field: 'keys' });
    expect(checkCheckpointRestoreBody(null)).toEqual({ ok: false, code: 'VALIDATION_MALFORMED' });
  });

  it('[ARCH-13.1][W-4] 변경자 조회 시작 순번 — confirmed = 0(이전 버전 확정본 순번을 쓰지 않음), 시점 = 그 seq (TP2406k-02)', () => {
    expect(checkpointChangesFromSeq({ kind: 'confirmed' })).toBe(0);
    expect(checkpointChangesFromSeq({ kind: 'checkpoint', seq: 412, cpKind: 'before_import' })).toBe(412);
  });
});
