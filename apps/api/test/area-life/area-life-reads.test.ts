import { describe, expect, it } from 'vitest';
import { AreaDocPortError, AreaDocPortRef, areaDocPortFromEnv } from '../../src/area-life/area-doc.port.js';
import { areaIdOrNull, snapshotEnts } from '../../src/area-life/area-life.reads.js';

// T-P6-202 수정 1 — 사본 본문 엔터티 읽기(TP6202-01: 참조를 놓치면 참조 대상 영역이 영구 삭제된다) · 작업본 포트 자리(D-185)
describe('snapshotEnts — 사본 본문(살아 있는 항목) 그대로 읽기', () => {
  const A = '0f0e0d0c-0b0a-4000-8000-000000000001';
  it('[TP6202-01] 참조 · 속성 칸 — 영역 id는 소문자로, 모양이 다른 칸은 빈 값 · null', () => {
    const body = {
      entities: [
        { id: 'E1', name: '고객', attrs: [{ id: 'a1', name: '고객명', type: 'VARCHAR2', len: 50, scale: null }, { id: 'a2', name: 7, type: 3, len: 'x' }, null] },
        { id: 'E2', name: '참조', ref: { area: A.toUpperCase(), id: 'X' }, attrs: 'no' },
        { id: 3, ref: { area: '' } },
        null,
        'x',
      ],
      relations: [], views: [], memos: [],
    };
    expect(snapshotEnts(body)).toEqual([
      { id: 'E1', name: '고객', ref: null, attrs: [{ id: 'a1', name: '고객명', type: 'VARCHAR2', len: 50, scale: null }, { id: 'a2', name: '', type: null, len: null, scale: null }] },
      { id: 'E2', name: '참조', ref: { area: A, id: 'X' }, attrs: [] },
      { id: '', name: '', ref: null, attrs: [] },
    ]);
  });
  it('entities 배열이 없으면 null(작업본으로 넘어간다)', () => {
    expect(snapshotEnts({})).toBeNull();
    expect(snapshotEnts(null)).toBeNull();
    expect(snapshotEnts('x')).toBeNull();
    expect(snapshotEnts({ entities: {} })).toBeNull();
    expect(snapshotEnts({ entities: [] })).toEqual([]);
  });
  it('영역 id 고르기 — uuid만(소문자)', () => {
    expect(areaIdOrNull(A.toUpperCase())).toBe(A);
    expect(areaIdOrNull('nope')).toBeNull();
    expect(areaIdOrNull(1)).toBeNull();
  });
});

describe('작업본 포트 자리(D-185 · T-P6-303이 끼운다)', () => {
  it('지금은 연결 없음(null) — 모듈 값은 바꿔 끼울 수 있다 · 포트 실패 사유 기본값 area_doc_failed', () => {
    expect(areaDocPortFromEnv({})).toBeNull();
    expect(areaDocPortFromEnv()).toBeNull();
    const ref = new AreaDocPortRef(null);
    expect(ref.port).toBeNull();
    const port = { retype: async () => ({ converted: 0, relinked: 0 }), cloneDoc: async () => ({ converted: 0, relinked: 0, dropped: 0 }) };
    ref.port = port;
    expect(ref.port).toBe(port);
    const e = new AreaDocPortError('거절');
    expect([e.message, e.reason, e instanceof Error]).toEqual(['거절', 'area_doc_failed', true]);
    expect(new AreaDocPortError('전송', 'area_doc_timeout').reason).toBe('area_doc_timeout');
  });
});
