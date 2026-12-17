import { describe, expect, it } from 'vitest';
import {
  COLLAB_RPC_BATCHES_PATH, COLLAB_RPC_PATHS, COLLAB_RPC_PREFIX, GATE_B_RESERVED_RULES, GATE_B_RULES, OPS_ALERT_OUTBOX_TOPIC, OUTBOX_TOPICS, collabBatchesPath, opsAlertBizKey,
} from '../src/index.js';

/** T-P6-103 계약③ — domain 위생 · 201 요청(ops.alert outbox 토픽) */
describe('T-P6-103 domain', () => {
  it('[F-499] collab 묶음 적용 경로 — 접두사 아래 · 영역 id는 소문자 · freeze/unfreeze 표(CollabRpcOp)는 그대로', () => {
    expect(COLLAB_RPC_BATCHES_PATH).toBe('/internal/v1/areas/:areaId/versions/:ver/batches');
    expect(COLLAB_RPC_BATCHES_PATH.startsWith(`${COLLAB_RPC_PREFIX}/`)).toBe(true);
    expect(collabBatchesPath('0F8FAD5B-D9CB-469F-A165-70867728950E', 3)).toBe('/internal/v1/areas/0f8fad5b-d9cb-469f-a165-70867728950e/versions/3/batches');
    expect(Object.keys(COLLAB_RPC_PATHS)).toEqual(['freeze', 'unfreeze']);
  });

  it('[201 요청] outbox 토픽 ops.alert — 업무 키 ops:<알림 id>:<사건>:<회차> · 200자 안', () => {
    expect(OPS_ALERT_OUTBOX_TOPIC).toBe('ops.alert');
    expect(OUTBOX_TOPICS).toContain('ops.alert');
    expect(opsAlertBizKey('42', 'open', 1)).toBe('ops:42:open:1');
    expect(opsAlertBizKey(7, 'raise', 3)).toBe('ops:7:raise:3');
    expect(() => opsAlertBizKey('42', 'Open', 1)).toThrow();
    expect(() => opsAlertBizKey('42', 'open', 0)).toThrow();
    expect(() => opsAlertBizKey('', 'open', 1)).toThrow();
    expect(() => opsAlertBizKey('4:2', 'open', 1)).toThrow();
    expect(opsAlertBizKey('9'.repeat(19), 'resolve', 2_000_000_000).length).toBeLessThanOrEqual(200);
  });

  it('[F-411] 게이트 B 타입 길이 줄임(CLAMPED · OUT_OF_RANGE) — 계약 자리만(목업 ddl.html에 없음 → 내지 않는다 · 응답 enum 밖)', () => {
    expect(GATE_B_RESERVED_RULES.map((r) => r.id)).toEqual(['GB-TYPE-CLAMPED', 'GB-TYPE-RANGE']);
    const live = new Set<string>(GATE_B_RULES.map((r) => r.id));
    for (const r of GATE_B_RESERVED_RULES) expect(live.has(r.id), r.id).toBe(false);
  });
});
