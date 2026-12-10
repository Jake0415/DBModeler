import { describe, expect, it } from 'vitest';
import {
  COLLAB_EDIT_RPC_PATHS, COLLAB_PURGE_BODY_MAX_BYTES, COLLAB_ROLE_CHANGED, COLLAB_ROLE_CHANGED_MSG, COLLAB_RPC_PREFIX, ERRORS, GLOBAL_SEARCH_LIMITS, MODEL_BATCH_KINDS, MODEL_CHECKPOINT_KINDS,
  TRASH_PURGE_ACT, TRASH_PURGE_MAX_ITEMS, checkTrashPurgeBody, collabEditErrorOf, parseCollabPurgeReply, parseCollabPurgeRequest, parseCollabReflectReply, parseCollabReflectRequest,
  parseGlobalSearchQuery, trashCountText, trashGroupSame, trashPurgeAudit, type TrashGroupNow,
} from '../src/index.js';

/** T-P3-011 — 완전히 지우기(F-529) · 물리 반영 기준 · role-changed(F-804) · 전체 검색(708)의 형 · 파서 */
const AREA = '0b0f6a52-3c2b-4b5e-9d55-0c3a0f4f7a01';
const HASH = 'a'.repeat(64);
const actor = { id: 'kim', name: '김', sessRev: 3 };
const origin = { ip: '10.0.0.1', ua: null, requestId: 'r1' };
const group: TrashGroupNow = { grp: 'g1', label: '엔터티 삭제 · 산출물이력', at: '2026-12-11T00:00:00.000Z', by: 'kim', n: { E: 1, A: 0, R: 2, M: 0, V: 0 }, itemIds: ['e1', 'r1', 'r2'] };

describe('완전히 지우기 — 요청 · 감사', () => {
  it('[BH-model-516] 본문 — 묶음 id + 화면이 본 항목 id(하나 이상 · 겹침 없음 · 상한)', () => {
    expect(checkTrashPurgeBody({ grp: 'g1', itemIds: ['a', 'b'] })).toEqual({ ok: true, body: { grp: 'g1', itemIds: ['a', 'b'] } });
    for (const [b, field] of [
      [null, 'grp'], [{ itemIds: ['a'] }, 'grp'], [{ grp: ' ', itemIds: ['a'] }, 'grp'], [{ grp: 'x'.repeat(201), itemIds: ['a'] }, 'grp'],
      [{ grp: 'g' }, 'itemIds'], [{ grp: 'g', itemIds: [] }, 'itemIds'], [{ grp: 'g', itemIds: ['a', 'a'] }, 'itemIds'], [{ grp: 'g', itemIds: [1] }, 'itemIds'], [{ grp: 'g', itemIds: [''] }, 'itemIds'],
      [{ grp: 'g', itemIds: Array.from({ length: TRASH_PURGE_MAX_ITEMS + 1 }, (_, i) => `i${i}`) }, 'itemIds'], [{ grp: 'g', itemIds: ['a'], x: 1 }, 'x'],
    ] as const) expect(checkTrashPurgeBody(b), JSON.stringify(b)?.slice(0, 60)).toEqual({ ok: false, field });
  });

  it('[BH-model-516] 그사이 바뀌었는지 — 항목 집합이 같아야 한다(순서 무시)', () => {
    expect(trashGroupSame(['r2', 'e1', 'r1'], group.itemIds)).toBe(true);
    expect(trashGroupSame(['e1', 'r1'], group.itemIds)).toBe(false);
    expect(trashGroupSame(['e1', 'r1', 'x'], group.itemIds)).toBe(false);
  });

  it('[BH-model-516] 감사 act · 대상 · 사유 글이 목업 2515줄과 같다', () => {
    expect(TRASH_PURGE_ACT).toBe('지운 항목 완전히 지우기');
    expect(trashCountText(group.n)).toBe('엔터티 1 · 관계 2');
    expect(trashCountText({ E: 0, A: 0, R: 0, M: 0, V: 0 })).toBe('—');
    expect(trashPurgeAudit({ sysCode: 'HR', sysName: '인사', areaName: '사원', ver: 3, group, changeBatchId: 'b1', requestKey: 'k' })).toEqual({
      act: '지운 항목 완전히 지우기', kind: 'work', target: '인사 · 사원 v3', why: '엔터티 삭제 · 산출물이력 · 엔터티 1 · 관계 2', sysCode: 'HR', before: null,
      after: { grp: 'g1', n: { E: 1, R: 2 }, changeBatchId: 'b1', requestKey: 'k' },
    });
  });

  it('[BH-model-516] 변경 묶음 종류에 purge — 시점(체크포인트) 종류는 늘리지 않는다(지운 것을 되살릴 시점을 새로 만들지 않음)', () => {
    expect(MODEL_BATCH_KINDS).toContain('purge');
    expect(MODEL_CHECKPOINT_KINDS).not.toContain('before_purge');
  });
});

describe('collab 편집 RPC — 완전히 지우기 · 물리에 반영', () => {
  const req = { areaId: AREA, ver: 2, grp: 'g1', itemIds: ['e1'], requestKey: 'purge:k', actor, origin, audit: { sysName: '인사', areaName: '사원' } };

  it('[BH-model-516] 경로는 같은 접두사 아래, 본문 상한은 항목 id 상한을 담는다', () => {
    expect(COLLAB_EDIT_RPC_PATHS).toEqual({ purgeTrash: `${COLLAB_RPC_PREFIX}/purge-trash`, reflectPhys: `${COLLAB_RPC_PREFIX}/reflect-phys` });
    expect(COLLAB_PURGE_BODY_MAX_BYTES).toBeGreaterThan(TRASH_PURGE_MAX_ITEMS * 40);
  });

  it('[BH-model-516] 완전히 지우기 요청 — 맞으면 그대로, 칸이 틀리면 null', () => {
    expect(parseCollabPurgeRequest({ ...req, extra: 1 })).toEqual(req);
    for (const bad of [{ areaId: 'x' }, { ver: 0 }, { grp: '' }, { itemIds: [] }, { requestKey: '' }, { actor: null }, { actor: { ...actor, sessRev: -1 } }, { origin: { ...origin, ip: 1 } }, { audit: { sysName: '인사' } }])
      expect(parseCollabPurgeRequest({ ...req, ...bad }), JSON.stringify(bad)).toBeNull();
    expect(parseCollabPurgeRequest(null)).toBeNull();
  });

  it('[BH-model-516] 응답 — 지움 · 거부(바뀜이면 지금 묶음을 함께)', () => {
    const ok = { ok: true, seq: 9, at: '2026-12-11T00:00:00.000Z', changeBatchId: AREA, group, replayed: false };
    expect(parseCollabPurgeReply(ok)).toEqual(ok);
    expect(parseCollabPurgeReply({ ok: false, reason: 'group_changed', group })).toEqual({ ok: false, reason: 'group_changed', group });
    expect(parseCollabPurgeReply({ ok: false, reason: 'group_gone' })).toEqual({ ok: false, reason: 'group_gone', group: null });
    expect(parseCollabPurgeReply({ ok: false, reason: 'group_changed' })).toBeNull(); // 바뀜인데 지금 묶음이 없음
    expect(parseCollabPurgeReply({ ok: false, reason: 'nope' })).toBeNull();
    expect(parseCollabPurgeReply({ ...ok, seq: -1 })).toBeNull();
    expect(parseCollabPurgeReply({ ...ok, group: { ...group, n: { E: -1 } } })).toBeNull();
  });

  it('[BH-model-501] 물리에 반영 — 지금 기준을 본 것과 견주고(expectHash), 되돌릴 기준(undoTo)은 있을 때만', () => {
    const r = { areaId: AREA, ver: 2, expectHash: null, actor, origin };
    expect(parseCollabReflectRequest(r)).toEqual(r);
    expect(parseCollabReflectRequest({ ...r, expectHash: HASH, undoTo: null })).toEqual({ ...r, expectHash: HASH, undoTo: null });
    expect(parseCollabReflectRequest({ ...r, undoTo: HASH })).toEqual({ ...r, undoTo: HASH });
    for (const bad of [{ expectHash: undefined }, { expectHash: 'x' }, { undoTo: 'x' }, { ver: 1.5 }]) expect(parseCollabReflectRequest({ ...r, ...bad })).toBeNull();
    const ok = { ok: true, seq: 4, basis: { n: 1, hash: HASH, at: '2026-12-11T00:00:00.000Z', by: 'kim' }, same: false };
    expect(parseCollabReflectReply(ok)).toEqual(ok);
    expect(parseCollabReflectReply({ ...ok, basis: null })).toEqual({ ...ok, basis: null });
    expect(parseCollabReflectReply({ ok: false, reason: 'basis_changed' })).toEqual({ ok: false, reason: 'basis_changed' });
    expect(parseCollabReflectReply({ ok: false, reason: 'group_gone' })).toBeNull();
    expect(parseCollabReflectReply({ ...ok, basis: { n: 0 } })).toBeNull();
  });

  it('[BH-model-516][BH-model-501] 거부 → API 오류 — 그사이 바뀜은 409, 권한이 바뀜은 403, 회수는 401', () => {
    const st = (r: Parameters<typeof collabEditErrorOf>[0]) => `${collabEditErrorOf(r)}/${ERRORS[collabEditErrorOf(r)].status}`;
    expect(st('group_gone')).toBe('CONFLICT_STALE_REVISION/409');
    expect(st('group_changed')).toBe('CONFLICT_STALE_REVISION/409');
    expect(st('basis_changed')).toBe('CONFLICT_STALE_REVISION/409');
    expect(st('not_edit')).toBe('CONFLICT_STATE/409');
    expect(st('review')).toBe('LOCK_HELD/409');
    expect(st('frozen')).toBe('CONFLICT_FROZEN/409');
    expect(st('forbidden')).toBe('FORBIDDEN_STALE_PERMISSION/403');
    expect(st('revoked')).toBe('SESSION_REVOKED/401');
    expect(st('not_found')).toBe('NOT_FOUND/404');
  });
});

describe('role-changed(F-804)', () => {
  it('[BH-model-427] 사유 값 · 목업 2501줄 문구', () => {
    expect(COLLAB_ROLE_CHANGED).toBe('role-changed');
    expect(COLLAB_ROLE_CHANGED_MSG).toBe('다른 탭에서 계정 · 역할이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
  });
});

describe('전체 검색 요청(708)', () => {
  it('[BH-_shell-022] 묶음을 안 고르면 묶음마다 기본 상한 — 결재 문서 5 · 모델 8', () => {
    expect(GLOBAL_SEARCH_LIMITS).toMatchObject({ doc: 5, model: 8, max: 50 });
    expect(parseGlobalSearchQuery({ q: ' 고객 ' })).toEqual({ ok: true, query: { q: '고객', groups: ['doc', 'model'], limit: { doc: 5, model: 8 }, cursor: null } });
    expect(parseGlobalSearchQuery({ q: '고객', group: 'model', limit: '20', cursor: 'abc' })).toEqual({ ok: true, query: { q: '고객', groups: ['model'], limit: { doc: 20, model: 20 }, cursor: 'abc' } });
  });

  it('[BH-_shell-022] 검색어 없음 · 너무 김 · 틀린 묶음 · 상한 밖 · 묶음 없는 커서는 400', () => {
    const bad = (q: Record<string, unknown>) => { const r = parseGlobalSearchQuery(q); return r.ok ? 'ok' : `${r.code} ${r.field}`; };
    expect(bad({})).toBe('VALIDATION_REQUIRED_INPUT q');
    expect(bad({ q: '  ' })).toBe('VALIDATION_REQUIRED_INPUT q');
    expect(bad({ q: 'x'.repeat(101) })).toBe('VALIDATION_FORMAT q');
    expect(bad({ q: ['a', 'b'] })).toBe('VALIDATION_FORMAT q');
    expect(bad({ q: 'a', group: 'dict' })).toBe('VALIDATION_FORMAT group');
    for (const limit of ['0', '51', '1.5', 'x']) expect(bad({ q: 'a', group: 'doc', limit })).toBe('VALIDATION_FORMAT limit');
    expect(bad({ q: 'a', cursor: 'abc' })).toBe('VALIDATION_FORMAT cursor');
    expect(bad({ q: 'a', group: 'doc', cursor: 'x'.repeat(501) })).toBe('VALIDATION_FORMAT cursor');
  });
});
