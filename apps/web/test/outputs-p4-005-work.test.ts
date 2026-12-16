// T-P4-005 수정 1(TP4005-01) — 작업본 미리보기 자료: 공동 편집 문서에서 읽은 항목 중 엔터티 · 관계만 미리보기 모델로
// 수정 2(TP4005-R1) — 모델 트리와 같은 서버 표준 판정(std-align)을 입힌다(문서에 s가 없는 속성도 표준 용어로 집계)
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient, Area } from '@neodb/api-client';
import { readWorkModel } from '../src/pages/outputs/workModel';
import { changeLogOf, modelReviewOf, termUsageOf, type PreviewModel } from '../src/pages/outputs/previewRows';
import { readWorkItems } from '../src/shell/treeSource';

vi.mock('../src/shell/treeSource', async (orig) => ({ ...(await orig<typeof import('../src/shell/treeSource')>()), readWorkItems: vi.fn() }));

const area = { id: 'a1', version: { ver: 4, state: 'edit' } } as unknown as Area;
const apiOf = (items: unknown[] | null) =>
  ({ call: vi.fn(async () => (items ? { ok: true, data: { items, nextCursor: null } } : { ok: false, status: 500 })) }) as unknown as ApiClient;

describe('[BH-outputs-014] 작업본 미리보기 자료(readWorkModel)', () => {
  it('[BH-outputs-014] 트리와 같은 작업본 읽기(readWorkItems)로 받은 엔터티 · 관계만 돌려준다', async () => {
    const ents = [{ id: 'e1', attrs: [] }], rels = [{ id: 'r1' }];
    vi.mocked(readWorkItems).mockResolvedValue({ entities: ents, relations: rels, views: [{ id: 'v1' }], memos: [] } as never);
    const ac = new AbortController();
    await expect(readWorkModel(apiOf([]), area, ac.signal)).resolves.toEqual({ entities: ents, relations: rels, termEntities: ents });
    expect(vi.mocked(readWorkItems)).toHaveBeenCalledWith(area, ac.signal);
  });

  it('[BH-outputs-014] TP4005-R1: 문서에 s가 없어도 서버 판정 ok인 속성은 용어 사용 현황의 행 · 사용 위치 수에 든다(모델 트리와 같은 판정)', async () => {
    const ents = [
      { id: 'e1', name: '고객', attrs: [{ id: 'x1', name: '고객번호', phys: 'CUST_NO', dom: '번호' }, { id: 'x2', name: '메모', phys: 'MEMO' }] },
      { id: 'e2', name: '주문', attrs: [{ id: 'y1', name: '고객번호', phys: 'CUST_NO', dom: '번호' }] },
    ];
    vi.mocked(readWorkItems).mockResolvedValue({ entities: ents, relations: [] } as never);
    const api = apiOf([
      { kind: 'attr', entityId: 'e1', itemId: 'x1', s: 'ok', name: '고객번호' },
      { kind: 'attr', entityId: 'e1', itemId: 'x2', s: 'unreg', name: '메모' },
      { kind: 'attr', entityId: 'e2', itemId: 'y1', s: 'ok', name: '고객번호' },
    ]);
    const m = await readWorkModel(api, area, new AbortController().signal);
    expect(vi.mocked(api.call)).toHaveBeenCalledWith('stdAlignList', expect.objectContaining({ path: { areaId: 'a1', ver: 4 } }));
    const t = termUsageOf(m, null);
    expect(t.caption).toBe('표준 용어 1');
    expect(t.rows).toEqual([['고객번호', 'CUST_NO', '번호', '2']]);
  });

  it('[BH-outputs-035] TP5302-02: 준수 판정용이면 지금 사전 연결 상태(dict-links — 삭제된 용어 · 엔터티 용어)를 같이 읽고, 못 읽으면 오류', async () => {
    vi.mocked(readWorkItems).mockResolvedValue({ entities: [], relations: [] } as never);
    const call = vi.fn(async (op: string) => (op === 'modelVersionsGetDictLinks' ? { ok: true, data: { dictGen: 1, goneTerms: ['사원번호'], entityTerms: [{ id: 'et1', phys: 'EMP', active: false }] } } : { ok: true, data: { items: [], nextCursor: null } }));
    const m = await readWorkModel({ call } as unknown as ApiClient, area, new AbortController().signal, true);
    expect(call).toHaveBeenCalledWith('modelVersionsGetDictLinks', expect.objectContaining({ path: { areaId: 'a1', ver: 4 } }));
    expect(m.dict).toEqual({ gone: ['사원번호'], entityTerms: [{ id: 'et1', phys: 'EMP', active: false }] });
    const fail = vi.fn(async (op: string) => (op === 'modelVersionsGetDictLinks' ? { ok: false, status: 500, error: { code: 'SERVER_INTERNAL', message: 'x' } } : { ok: true, data: { items: [], nextCursor: null } }));
    await expect(readWorkModel({ call: fail } as unknown as ApiClient, area, new AbortController().signal, true)).rejects.toThrow('x');
    // 준수 판정이 아니면 묻지 않는다
    const none = vi.fn(async () => ({ ok: true, data: { items: [], nextCursor: null } }));
    expect((await readWorkModel({ call: none } as unknown as ApiClient, area, new AbortController().signal)).dict).toBeUndefined();
    expect(none).not.toHaveBeenCalledWith('modelVersionsGetDictLinks', expect.anything());
  });

  it('[BH-outputs-014] TP4005-R1: 서버 판정을 못 읽으면 문서 표시(s) 그대로', async () => {
    const ents = [{ id: 'e1', name: '고객', attrs: [{ id: 'x1', name: '고객번호', s: 'ok' }, { id: 'x2', name: '메모' }] }];
    vi.mocked(readWorkItems).mockResolvedValue({ entities: ents, relations: [] } as never);
    const m = await readWorkModel(apiOf(null), area, new AbortController().signal);
    expect(termUsageOf(m, null).rows.map((r) => r[0])).toEqual(['고객번호']);
  });

  it('[BH-outputs-014] TP4005-R21: 서버 판정은 용어 사용 현황에만 — 직전 확정본과 속성이 같으면 변경 이력 0건, 모델 검토 · 변경 이력은 문서 값', async () => {
    const mk = () => [
      { id: 'e1', name: '고객', attrs: [{ id: 'x1', name: '고객번호', phys: 'CUST_NO', dom: '번호', dt: 'VARCHAR', len: 10, pk: true }] },
    ];
    const prev = { entities: mk(), relations: [] } as unknown as PreviewModel;
    vi.mocked(readWorkItems).mockResolvedValue({ entities: mk(), relations: [] } as never);
    const m = await readWorkModel(apiOf([{ kind: 'attr', entityId: 'e1', itemId: 'x1', s: 'ok', name: '고객번호' }]), area, new AbortController().signal);
    // 변경 이력 · 모델 검토는 작업본 문서의 원래 값(서버 판정을 입히지 않음)
    expect(m.entities).toEqual(mk());
    const c = changeLogOf(prev, m, null);
    expect(c.rows).toEqual([]);
    expect(c.caption).toBe(changeLogOf(prev, prev, null).caption);
    expect(modelReviewOf(m, null)).toEqual(modelReviewOf(prev, null));
    // 용어 사용 현황은 서버 판정 ok를 계속 센다(TP4005-R1)
    expect(termUsageOf(m, null).rows).toEqual([['고객번호', 'CUST_NO', '번호', '1']]);
    expect(termUsageOf(prev, null).rows).toEqual([]);
  });
});
