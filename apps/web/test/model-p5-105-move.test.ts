// T-P5-105 — 엔터티 다른 영역으로 옮기기: 결과 분류 · 결과 불명 재시도(같은 Idempotency-Key) · 끝난 토스트 문구(목업 model.html 3427 ~ 3497)
import { describe, expect, it } from 'vitest';
import type { ApiClient, ApiResult, EntityMoveResult } from '@neodb/api-client';
import { classifyMove, movedText, MOVE_FORBIDDEN, MOVE_FORBIDDEN_SCOPE, MOVE_SRC_FAIL, MOVE_TGT_FAIL, MOVE_UNKNOWN, MOVE_UNSAVED, runMove } from '../src/pages/model/move/movePort';

const OK: EntityMoveResult = {
  fromAreaId: 'a', toAreaId: 'b', entityId: 'e1', newEntityId: 'e1', cut: 1, fkToPlain: 1, refsFollowed: [], refsLater: [{ areaId: 'c', name: '정산' }],
  batches: { source: 's', target: 't' },
};
const fail = (status: number, code: string, detail?: unknown): ApiResult<EntityMoveResult> => ({ ok: false, status, error: { code, message: '실패', ...(detail ? { detail } : {}) } as never });

describe('classifyMove', () => {
  it('[BH-model-422] 성공 = ok · 결과 그대로', () => {
    expect(classifyMove({ ok: true, status: 200, data: OK, etag: null })).toEqual({ kind: 'ok', data: OK });
  });
  it('[BH-model-510] 원본 저장 확인 안 됨(409 CONFLICT_STALE_REVISION source_unsaved) = 창 안 문구', () => {
    expect(classifyMove(fail(409, 'CONFLICT_STALE_REVISION', { reason: 'source_unsaved', side: 'source', areaId: 'a', msg: MOVE_UNSAVED }))).toEqual({ kind: 'deny', msg: MOVE_UNSAVED });
    expect(classifyMove(fail(409, 'CONFLICT_STALE_REVISION'))).toEqual({ kind: 'deny', msg: MOVE_UNSAVED });
  });
  it('[BH-model-421] 대상 거절 detail(결재 중) = 그 문구', () => {
    const msg = '결재가 진행 중입니다 — 회수한 뒤 옮깁니다';
    expect(classifyMove(fail(409, 'LOCK_HELD', { reason: 'review', side: 'target', areaId: 'b', msg }))).toEqual({ kind: 'deny', msg });
  });
  it('[BH-model-424] 500 SERVER_INTERNAL · SERVER_AUDIT_FAILED = 대상 실패 · 원본은 되돌림', () => {
    expect(classifyMove(fail(500, 'SERVER_INTERNAL', { collabStatus: 500 }))).toEqual({ kind: 'fail', text: MOVE_TGT_FAIL });
    expect(classifyMove(fail(500, 'SERVER_AUDIT_FAILED'))).toEqual({ kind: 'fail', text: MOVE_TGT_FAIL });
  });
  it('[BH-model-423] 그 밖의 거절(collab 반영 거절) = 아무것도 옮기지 않음', () => {
    expect(classifyMove(fail(409, 'CONFLICT_STATE', { reason: 'collab_rejected', issues: [] }))).toEqual({ kind: 'fail', text: MOVE_SRC_FAIL });
    expect(classifyMove(fail(404, 'NOT_FOUND'))).toEqual({ kind: 'fail', text: MOVE_SRC_FAIL });
  });
  it('결과 불명(503 · 연결 끊김 · collab_unavailable) = 확인하지 못함', () => {
    expect(classifyMove(fail(503, 'SERVER_INTERNAL'))).toEqual({ kind: 'fail', text: MOVE_UNKNOWN });
    expect(classifyMove(fail(0, 'SERVER_INTERNAL', { reason: 'network' }))).toEqual({ kind: 'fail', text: MOVE_UNKNOWN });
    expect(classifyMove(fail(409, 'CONFLICT_STATE', { reason: 'collab_unavailable' }))).toEqual({ kind: 'fail', text: MOVE_UNKNOWN });
  });
  it('세션 만료 = 세션 문구', () => {
    const r = classifyMove(fail(401, 'SESSION_EXPIRED'));
    expect(r.kind).toBe('fail');
    expect(r.kind === 'fail' && r.text).toMatch(/^옮기지 않았습니다\. /);
  });
  it('[BH-model-421] TP5105-05 detail.msg 없는 403 FORBIDDEN · FORBIDDEN_SCOPE = 권한 거절 이유(원본 저장 실패 아님)', () => {
    expect(classifyMove(fail(403, 'FORBIDDEN'))).toEqual({ kind: 'deny', msg: MOVE_FORBIDDEN });
    expect(classifyMove(fail(403, 'FORBIDDEN', { reason: 'no_edit', side: 'target' }))).toEqual({ kind: 'deny', msg: MOVE_FORBIDDEN });
    expect(classifyMove(fail(403, 'FORBIDDEN_SCOPE'))).toEqual({ kind: 'deny', msg: MOVE_FORBIDDEN_SCOPE });
  });
});

describe('runMove — 결과 불명은 같은 키로 다시', () => {
  const apiOf = (replies: Array<ApiResult<EntityMoveResult> | Error>) => {
    const calls: Array<{ key: string; body: unknown }> = [];
    const api = {
      call: async (op: string, req: { headers: Record<string, string>; body: unknown }) => {
        expect(op).toBe('modelEntitiesMove');
        calls.push({ key: req.headers['Idempotency-Key']!, body: req.body });
        const r = replies.shift()!;
        if (r instanceof Error) throw r;
        return r;
      },
    } as unknown as ApiClient;
    return { api, calls };
  };
  const run = (api: ApiClient) => runMove({ api, from: 'a', entityId: 'e1', to: 'b', baseSeq: 7, actor: 'tmod', key: 'K1' }, async () => undefined, [1, 1]);

  it('[BH-model-422] 503 → 예외(연결 끊김) → 성공: 세 번 모두 같은 키 · 같은 본문', async () => {
    const { api, calls } = apiOf([fail(503, 'SERVER_INTERNAL'), new Error('net'), { ok: true, status: 200, data: OK, etag: null }]);
    expect(await run(api)).toEqual({ kind: 'ok', data: OK });
    expect(calls.map((c) => c.key)).toEqual(['K1', 'K1', 'K1']);
    expect(calls.every((c) => JSON.stringify(c.body) === JSON.stringify({ to: 'b', baseSeq: 7 }))).toBe(true);
  });
  it('계속 불명이면 정한 횟수 뒤 ‘확인하지 못했습니다’', async () => {
    const { api, calls } = apiOf([fail(503, 'X'), fail(504, 'X'), fail(503, 'X')]);
    expect(await run(api)).toEqual({ kind: 'fail', text: MOVE_UNKNOWN });
    expect(calls).toHaveLength(3);
  });
  it('확정 실패는 다시 보내지 않는다', async () => {
    const { api, calls } = apiOf([fail(500, 'SERVER_INTERNAL')]);
    expect(await run(api)).toEqual({ kind: 'fail', text: MOVE_TGT_FAIL });
    expect(calls).toHaveLength(1);
  });
});

describe('movedText', () => {
  it('[BH-model-422] 끊긴 관계 · 다음 버전 참조', () => {
    expect(movedText('주문내역', '주문', OK)).toBe('‘주문내역’을(를) 주문(으)로 옮겼습니다 · 관계 1개 끊김 · 정산의 참조는 다음 버전에서 갱신');
    expect(movedText('고객', '영업', { cut: 0, refsFollowed: [], refsLater: [] })).toBe('‘고객’을(를) 영업(으)로 옮겼습니다');
  });
  it('[BH-model-422] TP5105-03 참조 따라감(refsFollowed) · 다음 버전(refsLater) 둘 다 표시', () => {
    expect(movedText('고객', '주문', { cut: 0, refsFollowed: [{ areaId: 'd', name: '배송' }], refsLater: [{ areaId: 'c', name: '정산' }] })).toBe(
      '‘고객’을(를) 주문(으)로 옮겼습니다 · 배송의 참조는 새 원본을 가리킴 · 정산의 참조는 다음 버전에서 갱신',
    );
  });
});
