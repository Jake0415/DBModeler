// T-P2-604f — 캔버스가 그릴 문서 고르기(docSource): 판정 → 공동 편집 · 사본 · 빈 문서, 사본 본문 → 화면 상태(엔터티 · 관계 · 메모)
import { describe, expect, it } from 'vitest';
import { liveItems } from '@neodb/model-doc';
import { LIVE, docSourceOf, snapSeedOf, sourceKey } from '../src/pages/model-confirm/docSource';
import { memoryPort } from '../src/pages/model/collabPort';
import { createDocView } from '../src/pages/model/docView';
import { body, meta, snapshot } from './modelVersionsServer';

const memo = { id: 'm1', text: 'v1-확정본-메모', view: null, x: 10, y: 20, imp: null };
const rel = { id: 'r1', from: 'e1', to: 'e1', kind: 'nonid', name: '상사', card: '1:N', opt: 'N', onDelete: 'restrict', imp: null, fk: [] };
const snapBody = () => ({ ...body(), relations: [rel], memos: [memo] });

describe('docSourceOf — 판정 → 그릴 문서', () => {
  it('[BH-model-123][BH-model-124] 작업본 · 검토 중(결재선) · 확정 = 공동 편집 문서 / loading = 정하지 않음', () => {
    expect(docSourceOf({ kind: 'work' })).toBe(LIVE);
    expect(docSourceOf({ kind: 'review', ver: 3, docId: 'D', step: 'da', snapshot: null })).toBe(LIVE);
    expect(docSourceOf({ kind: 'confirmed', ver: 3, docId: null, snapshot: null })).toBe(LIVE);
    expect(docSourceOf({ kind: 'loading' })).toBeNull();
    expect(sourceKey(LIVE)).toBe('live');
  });
  it('[BH-model-004][BH-model-008] ?snap= 사본 · 결재 중 숨김(확정본 있음) = 사본 본문, 확정본 없음 = 빈 문서', () => {
    const s = snapshot({ meta: meta({ ver: 2 }), kind: 'confirmed', body: snapBody() });
    const a = docSourceOf({ kind: 'snap', ver: 2, docId: 'D2', done: true, step: 'done', snapshot: s, workVer: 3, workState: 'edit', latestDocId: 'D2' });
    expect(a).toMatchObject({ kind: 'snap', body: { memos: [memo], relations: [rel] } });
    const b = docSourceOf({ kind: 'reviewHidden', ver: 3, base: 2, snapshot: s });
    expect(b).toMatchObject({ kind: 'snap', body: { memos: [memo] } });
    expect(sourceKey(a!)).not.toBe(sourceKey(b!));
    expect(docSourceOf({ kind: 'reviewHidden', ver: 3, base: null, snapshot: null })).toMatchObject({ kind: 'snap', body: null });
  });
  it('[BH-model-006][BH-model-007] 열 수 없음 · 열람 제한 · 위치 모름 = 빈 문서(작업본으로 대신하지 않음)', () => {
    for (const v of [{ kind: 'bad', value: 'x' }, { kind: 'hidden', docId: 'D', live: true }, { kind: 'unknown', docId: 'D' }] as const) {
      expect(docSourceOf(v)).toEqual({ kind: 'snap', key: `none:${v.kind}`, body: null });
    }
  });
});

describe('snapSeedOf — 사본 본문 → 화면 상태', () => {
  it('[T-P2-604f] 엔터티 · 관계 · 메모가 모두 화면 상태로 들어간다', () => {
    const seed = snapSeedOf(snapBody())!;
    const s = memoryPort({ seed, readOnly: 'ro' }).open('t', seed.meta, null);
    const view = createDocView(s.doc);
    const items = view.get();
    expect(items.entities.map((e) => e.id)).toEqual(['e1']);
    expect(items.relations.map((r) => r.id)).toEqual(['r1']);
    expect(liveItems(s.doc).memos).toEqual([memo]);
    expect(items.memos.map((m) => m.text)).toEqual(['v1-확정본-메모']);
    view.destroy();
    s.close();
  });
  it('[T-P2-604f] 빠진 목록(오래된 사본 — memos 없음)은 빈 목록 · 모양이 아니면 null', () => {
    const { memos: _m, views: _v, ...old } = body();
    const seed = snapSeedOf(old)!;
    expect(seed.memos).toEqual([]);
    expect(seed.views).toEqual([]);
    expect(seed.entities).toHaveLength(1);
    expect(snapSeedOf(null)).toBeNull();
    expect(snapSeedOf({ entities: [] })).toBeNull();
  });
});
