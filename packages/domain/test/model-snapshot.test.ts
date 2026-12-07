import { describe, expect, it } from 'vitest';
import {
  MODEL_CHECK_GROUPS, MODEL_CHECK_LEVELS, MODEL_FREEZE_STATES, MODEL_FREEZE_TTL_SEC_DEFAULT, MODEL_VERSION_STATE_CHANNEL, MODEL_VERSION_STATE_EVENTS,
  MODEL_VERSION_STATES, NOTIFY_PAYLOAD_MAX_BYTES, SNAPSHOT_HASH_RE, SNAP_HASH_LABEL_RE, apiError, checkMessage, decodeModelVersionStateNotice,
  encodeModelVersionStateNotice, freezeExpiresAt, freezeStateOf, httpStatusOf, isSnapshotHash, modelFreezeTtlSec, snapHashHex, snapHashLabel,
  type ModelFreezeCols, type ModelVersionStateNotice,
} from '@neodb/domain';

// T-P2-601 확정 신청 고정 · 스냅샷 계약(D-040 ① ③ · 설계 §13.1 · 02-flows 368)
const HEX = 'ab'.repeat(32);
const AT = new Date('2026-12-08T01:00:00Z');
const frozen = (o: Partial<ModelFreezeCols> = {}): ModelFreezeCols => ({
  frozenSeq: 41, frozenHash: HEX, frozenAt: AT, frozenBy: 'tmod', freezeKey: 'idem-1', freezeExpiresAt: freezeExpiresAt(AT), ...o,
});
const open: ModelFreezeCols = { frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null };

describe('고정(freeze) — D-040 ① ③', () => {
  it('[RP-R01] 고정 만료 기본 600초 · 설정 값은 정수 60 ~ 3600초만, 그 밖은 기본값', () => {
    expect(MODEL_FREEZE_TTL_SEC_DEFAULT).toBe(600);
    expect(modelFreezeTtlSec(undefined)).toBe(600);
    expect(modelFreezeTtlSec('')).toBe(600);
    expect(modelFreezeTtlSec('120')).toBe(120);
    for (const bad of ['59', '3601', '1.5', 'abc', '-10']) expect(modelFreezeTtlSec(bad), bad).toBe(600);
    expect(freezeExpiresAt(AT).toISOString()).toBe('2026-12-08T01:10:00.000Z');
    expect(freezeExpiresAt(AT, 60).toISOString()).toBe('2026-12-08T01:01:00.000Z');
  });

  it('[RP-R01] 고정 상태 — 칸이 비면 open, 만료 전 frozen, 만료 시각부터 expired(collab 1분 주기 해제 대상)', () => {
    expect(MODEL_FREEZE_STATES).toEqual(['open', 'frozen', 'expired']);
    expect(freezeStateOf(open, AT)).toBe('open');
    expect(freezeStateOf(frozen(), new Date('2026-12-08T01:09:59Z'))).toBe('frozen');
    expect(freezeStateOf(frozen(), new Date('2026-12-08T01:10:00Z'))).toBe('expired');
    expect(freezeStateOf(frozen({ freezeExpiresAt: '2026-12-08T01:10:00Z' }), new Date('2026-12-08T01:20:00Z'))).toBe('expired');
  });
});

describe('스냅샷 해시 표기 — DB 64자 · 화면/API sha256: 접두(목업 snapHash)', () => {
  it('[RP-R01] snapHashLabel · snapHashHex 왕복 · 형식이 틀리면 오류', () => {
    expect(SNAPSHOT_HASH_RE.test(HEX)).toBe(true);
    expect(isSnapshotHash(HEX.toUpperCase())).toBe(false);
    expect(snapHashLabel(HEX)).toBe(`sha256:${HEX}`);
    expect(SNAP_HASH_LABEL_RE.test(snapHashLabel(HEX))).toBe(true);
    expect(snapHashHex(`sha256:${HEX}`)).toBe(HEX);
    expect(snapHashHex(HEX)).toBe(HEX);
    expect(() => snapHashLabel('abc')).toThrow(/64자/);
    expect(() => snapHashHex('sha256:9f2c41d0')).toThrow(/64자/);
  });
});

describe('NOTIFY model_version_state — collab에 상태 변경 알림(D-040 ①)', () => {
  const n: ModelVersionStateNotice = { areaId: '6f1c2b1e-1d2a-4f3b-9c4d-5e6f7a8b9c0d', ver: 3, event: 'frozen', state: 'edit', seq: 41, hash: HEX, docId: null, at: '2026-12-08T01:00:00.000Z' };
  it('[RP-R01] 채널 이름 · 사건 목록 · 버전 상태는 catalog 상수 그대로', () => {
    expect(MODEL_VERSION_STATE_CHANNEL).toBe('model_version_state');
    expect(MODEL_VERSION_STATE_EVENTS).toEqual(['frozen', 'unfrozen', 'expired', 'review', 'edit', 'confirmed']);
    expect(MODEL_VERSION_STATES).toEqual(['edit', 'review', 'confirmed']);
  });
  it('[RP-R01] 인코딩 ↔ 디코딩 왕복 · 8000바이트 안 · 모양이 틀린 내용은 null(collab은 무시하고 DB를 다시 읽는다)', () => {
    const s = encodeModelVersionStateNotice(n);
    expect(new TextEncoder().encode(s).length).toBeLessThan(NOTIFY_PAYLOAD_MAX_BYTES);
    expect(decodeModelVersionStateNotice(s)).toEqual(n);
    expect(decodeModelVersionStateNotice('{')).toBeNull();
    expect(decodeModelVersionStateNotice(JSON.stringify({ ...n, event: 'boom' }))).toBeNull();
    expect(decodeModelVersionStateNotice(JSON.stringify({ ...n, ver: 0 }))).toBeNull();
    expect(decodeModelVersionStateNotice(JSON.stringify({ ...n, hash: 'x' }))).toBeNull();
    expect(decodeModelVersionStateNotice(JSON.stringify({ ...n, state: 'done' }))).toBeNull();
    expect(() => encodeModelVersionStateNotice({ ...n, docId: 'x'.repeat(9000) })).toThrow(/8000/);
  });
});

describe('확정 신청 오류 코드 — 기존 재사용 + 새 코드 둘', () => {
  it('[RP-R01] CONFLICT_FROZEN 409 · VALIDATION_MODEL_CHECK 422 — 실패 형식 세 문장', () => {
    expect(httpStatusOf('CONFLICT_FROZEN')).toBe(409);
    expect(httpStatusOf('VALIDATION_MODEL_CHECK')).toBe(422);
    expect(checkMessage('error.model.frozen')).toEqual([]);
    expect(checkMessage('error.model.checkBlocked')).toEqual([]);
    expect(apiError('CONFLICT_FROZEN').message).toBe('확정 신청하지 않았습니다. 이 버전의 다른 확정 신청이 처리 중입니다. 잠시 뒤 결재함에서 확인하세요');
    expect(apiError('VALIDATION_MODEL_CHECK', { count: 3 }).message).toBe('확정 신청하지 않았습니다. 모델 검증에 막는 항목 3건이 있습니다. 막는 항목을 고친 뒤 다시 신청하세요');
    for (const reuse of ['CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'LOCK_HELD', 'NOT_FOUND', 'FORBIDDEN_SCOPE']) expect(httpStatusOf(reuse) > 0).toBe(true);
  });
  it('[RP-R01] 모델 검증 항목 모양 — 목업 modelCheck item(grp · lvl)', () => {
    expect(MODEL_CHECK_GROUPS).toEqual(['std', 'name', 'struct']);
    expect(MODEL_CHECK_LEVELS).toEqual(['block', 'warn']);
  });
});
