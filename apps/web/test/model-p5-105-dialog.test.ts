// @vitest-environment jsdom
// T-P5-105 — 다른 영역으로 옮기기 창(목업 model.html askMove 3427 ~ 3497): 대상 목록(불가) · 영향 목록 · 다른 영역 없음 · 저장 확인 전 막기 · 실행 · 거절 · 실패 · Esc
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ApiClient, EntityMovePlan } from '@neodb/api-client';
import { MoveEntityDialog } from '../src/pages/model/move/MoveEntityDialog';
import { MOVE_NO_OTHER, MOVE_TGT_FAIL, MOVE_UNSAVED } from '../src/pages/model/move/movePort';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PLAN = (o: Partial<EntityMovePlan> = {}): EntityMovePlan => ({
  entity: { id: 'e1', name: '고객', phys: 'TB_CUST', attrs: 3 }, baseSeq: 9,
  targets: [{ areaId: C, name: '정산', ok: false, reason: 'review', msg: '결재가 진행 중입니다 — 회수한 뒤 옮깁니다' }, { areaId: B, name: '주문', ok: true, reason: null, msg: null }],
  impact: null, ...o,
});
const IMPACT = { to: B, attrs: 3, selfRelations: 1, cutRelations: [{ relId: 'r1', from: { id: 'e1', name: '고객' }, to: { id: 'e2', name: '주문내역' } }], fkToPlain: [{ entityId: 'e2', entityName: '주문내역', attrId: 'a9', attrName: '고객번호' }], targetRef: null, refsFollow: [{ areaId: C, name: '정산' }], refsLater: [] };
function apiOf(o: { plan?: EntityMovePlan; move?: unknown[] } = {}) {
  const moves: Array<{ key: string; body: unknown }> = [];
  const replies = [...(o.move ?? [])];
  const api = {
    call: vi.fn(async (op: string, req: { query?: { to?: string }; headers?: Record<string, string>; body?: unknown }) => {
      if (op === 'modelEntitiesGetMovePlan') return { ok: true, status: 200, etag: null, data: { ...(o.plan ?? PLAN()), impact: req.query?.to ? IMPACT : null } };
      moves.push({ key: req.headers!['Idempotency-Key']!, body: req.body });
      return replies.shift();
    }),
  } as unknown as ApiClient;
  return { api, moves };
}
const OK = { ok: true, status: 200, etag: null, data: { fromAreaId: A, toAreaId: B, entityId: 'e1', newEntityId: 'e1', cut: 1, fkToPlain: 1, refsFollowed: [], refsLater: [], batches: { source: 's', target: 't' } } };
function open(api: ApiClient, o: Partial<Parameters<typeof MoveEntityDialog>[0]> = {}) {
  const p = { onCancel: vi.fn(), onMoved: vi.fn(), onFail: vi.fn(), saved: vi.fn(() => true), canWrite: vi.fn(() => true) };
  render(createElement(MoveEntityDialog, { api, from: A, entity: { id: 'e1', name: '고객' }, actor: 'tmod', waits: [1], ...p, ...o }));
  return p;
}
afterEach(cleanup);
const goBtn = () => screen.getByRole('button', { name: '옮기기' });

describe('MoveEntityDialog', () => {
  it('[BH-model-419] 창 제목 · 같은 시스템 다른 영역(불가 = 비활성 ‘(불가)’) · 첫 가능 영역 기본 · 영향 목록 · Ctrl+Z 안내', async () => {
    const { api } = apiOf();
    open(api);
    expect(screen.getByRole('dialog', { name: '‘고객’ 다른 영역으로 옮기기' })).toBeTruthy();
    const sel = (await screen.findByLabelText('옮길 업무 영역')) as HTMLSelectElement;
    await waitFor(() => expect(sel.value).toBe(B));
    const opts = [...sel.options].map((x) => [x.textContent, x.disabled]);
    expect(opts).toEqual([['정산 (불가)', true], ['주문', false]]);
    const dlg = screen.getByRole('dialog');
    await waitFor(() => expect(dlg.textContent).toContain('이 영역에 남는 엔터티와의 관계 1개는 끊깁니다: 고객 → 주문내역'));
    expect(dlg.textContent).toContain('속성 3개 · 자기 참조 관계 1개가 함께 옮겨집니다');
    expect(dlg.textContent).toContain('끊기는 관계의 FK 속성 1개는 일반 속성으로 남습니다: 주문내역.고객번호');
    expect(dlg.textContent).toContain('이 엔터티를 참조하는 영역 정산');
    expect(dlg.textContent).toContain('두 영역의 다음 확정 결재 변경 내역에 이동으로 보이고 DA가 확인합니다 · 감사 로그에 남습니다');
    expect(dlg.textContent).toContain('Ctrl+Z로 되돌릴 수 없습니다 — 되돌리려면 대상 영역에서 다시 옮깁니다');
    await waitFor(() => expect(document.activeElement).toBe(sel));
  });
  it('[BH-model-420] 다른 영역 없음 = 안내 · [옮기기] 비활성 · 포커스 [취소]', async () => {
    const { api } = apiOf({ plan: PLAN({ targets: [] }) });
    open(api);
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain(MOVE_NO_OTHER));
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '취소' }));
  });
  it('[BH-model-421] 가능한 영역이 없으면 첫 영역 이유를 아래에 · [옮기기] 비활성', async () => {
    const { api } = apiOf({ plan: PLAN({ targets: [{ areaId: C, name: '정산', ok: false, reason: 'confirmed', msg: '확정본입니다 — 그 영역에서 새 작업 버전을 먼저 시작합니다' }] }) });
    open(api);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('확정본입니다 — 그 영역에서 새 작업 버전을 먼저 시작합니다'));
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
  });
  it('[BH-model-510] 서버 저장이 확인되지 않으면 보내지 않고 창 안 문구 · [옮기기] 비활성', async () => {
    const { api, moves } = apiOf();
    open(api, { saved: () => false });
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(MOVE_UNSAVED));
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
    expect(moves).toHaveLength(0);
  });
  it('[BH-model-422] [옮기기] = 계획 다시 읽고 baseSeq로 보냄 · 결과 불명은 같은 키로 다시 · onMoved(결과, 대상 이름)', async () => {
    const { api, moves } = apiOf({ move: [{ ok: false, status: 503, error: { code: 'SERVER_INTERNAL', message: '' } }, OK] });
    const p = open(api);
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(p.onMoved).toHaveBeenCalledWith(OK.data, '주문'));
    expect(moves.map((m) => m.body)).toEqual([{ to: B, baseSeq: 9 }, { to: B, baseSeq: 9 }]);
    expect(moves[0]!.key).toBe(moves[1]!.key);
  });
  it('[BH-model-421] 실행 때 서버 거절 문구는 창 안에 · [BH-model-424] 대상 실패는 onFail', async () => {
    const msg = '결재가 진행 중입니다 — 회수한 뒤 옮깁니다';
    const { api } = apiOf({ move: [{ ok: false, status: 409, error: { code: 'LOCK_HELD', message: '', detail: { reason: 'review', side: 'target', areaId: B, msg } } }] });
    open(api);
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(msg));
  });
  it('[BH-model-424] 500 = onFail(대상 실패 문구)', async () => {
    const { api } = apiOf({ move: [{ ok: false, status: 500, error: { code: 'SERVER_INTERNAL', message: '' } }] });
    const p = open(api);
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(p.onFail).toHaveBeenCalledWith(MOVE_TGT_FAIL));
  });
  it('편집할 수 없으면 보내지 않음 · 계획 읽기 실패 문구', async () => {
    const { api, moves } = apiOf();
    open(api, { canWrite: () => false });
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('이 영역을 지금 편집할 수 없습니다'));
    expect(moves).toHaveLength(0);
  });
  it('계획을 못 읽으면 이유 · [옮기기] 비활성', async () => {
    const api = { call: async () => ({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: '권한이 없습니다. 권한을 확인하세요. 관리자에게 문의하세요' } }) } as unknown as ApiClient;
    open(api);
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/^옮길 영역을 읽지 못했습니다\. /));
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
  });
  it('[BH-model-425] TP5105-01 실행 직전 계획을 다시 읽는 중 [취소] = 요청 중단 · 닫힌 뒤 옮기기를 보내지 않음', async () => {
    let n = 0, release: (v: unknown) => void = () => {}, sig: AbortSignal | undefined;
    const posts: unknown[] = [];
    const api = {
      call: vi.fn(async (op: string, req: { query?: { to?: string }; signal?: AbortSignal }) => {
        if (op === 'modelEntitiesGetMovePlan') {
          n++;
          const v = { ok: true, status: 200, etag: null, data: { ...PLAN(), impact: req.query?.to ? IMPACT : null } };
          if (n < 3) return v;
          sig = req.signal;
          return new Promise((ok) => (release = () => ok(v)));
        }
        posts.push(req);
        return OK;
      }),
    } as unknown as ApiClient;
    const p = open(api);
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(n).toBe(3));
    const no = screen.getByRole('button', { name: '취소' }) as HTMLButtonElement;
    expect(no.disabled).toBe(false);
    fireEvent.click(no);
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(sig?.aborted).toBe(true);
    release(null);
    await new Promise((ok) => setTimeout(ok, 20));
    expect(posts).toHaveLength(0);
    expect(p.onMoved).not.toHaveBeenCalled();
  });
  it('[BH-model-425] TP5105-01 옮기기 요청을 보낸 뒤에는 결과가 올 때까지 [취소] · Esc 막힘', async () => {
    let release: (v: unknown) => void = () => {};
    const api = {
      call: vi.fn(async (op: string, req: { query?: { to?: string } }) => {
        if (op === 'modelEntitiesGetMovePlan') return { ok: true, status: 200, etag: null, data: { ...PLAN(), impact: req.query?.to ? IMPACT : null } };
        return new Promise((ok) => (release = ok));
      }),
    } as unknown as ApiClient;
    const p = open(api);
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    const no = screen.getByRole('button', { name: '취소' }) as HTMLButtonElement;
    await waitFor(() => expect(no.disabled).toBe(true));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(no);
    expect(p.onCancel).not.toHaveBeenCalled();
    release(OK);
    await waitFor(() => expect(p.onMoved).toHaveBeenCalledWith(OK.data, '주문'));
  });
  it('[BH-model-425] TP5105-01 수정 2 — 옮기기 요청을 보내는 그 틱(화면 반영 전)에 들어온 Esc · [취소]도 창을 닫지 않는다', async () => {
    let release: (v: unknown) => void = () => {};
    let p: ReturnType<typeof open> | null = null;
    const api = {
      call: vi.fn(async (op: string, req: { query?: { to?: string } }) => {
        if (op === 'modelEntitiesGetMovePlan') return { ok: true, status: 200, etag: null, data: { ...PLAN(), impact: req.query?.to ? IMPACT : null } };
        // POST가 시작된 바로 그 틱 — React가 busy='post'를 그리기 전에 Esc · [취소]가 들어온다
        screen.getByRole('dialog').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        screen.getByRole('button', { name: '취소' }).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(p!.onCancel).not.toHaveBeenCalled();
        return new Promise((ok) => (release = ok));
      }),
    } as unknown as ApiClient;
    p = open(api);
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(goBtn());
    await waitFor(() => expect(api.call).toHaveBeenCalledWith('modelEntitiesMove', expect.anything()));
    expect(p.onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    release(OK);
    await waitFor(() => expect(p!.onMoved).toHaveBeenCalledWith(OK.data, '주문'));
    expect(p.onCancel).not.toHaveBeenCalled();
  });
  it('[BH-model-419] TP5105-02현재 대상의 영향을 다 읽기 전엔 [옮기기] 막음 · 대상 바꾸면 이전 영향 지움 · 조회 실패 이유', async () => {
    const pend: Record<string, (v: unknown) => void> = {};
    const plan = PLAN({ targets: [{ areaId: B, name: '주문', ok: true, reason: null, msg: null }, { areaId: C, name: '정산', ok: true, reason: null, msg: null }] });
    const api = {
      call: vi.fn(async (op: string, req: { query?: { to?: string } }) => {
        const to = req.query?.to;
        if (!to) return { ok: true, status: 200, etag: null, data: plan };
        return new Promise((ok) => (pend[to] = ok));
      }),
    } as unknown as ApiClient;
    open(api);
    const sel = (await screen.findByLabelText('옮길 업무 영역')) as HTMLSelectElement;
    await waitFor(() => expect(pend[B]).toBeTruthy());
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
    pend[B]!({ ok: true, status: 200, etag: null, data: { ...plan, impact: IMPACT } });
    await waitFor(() => expect((goBtn() as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByRole('dialog').textContent).toContain('고객 → 주문내역');
    fireEvent.change(sel, { target: { value: C } });
    await waitFor(() => expect(pend[C]).toBeTruthy());
    expect(screen.getByRole('dialog').textContent).not.toContain('고객 → 주문내역');
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
    pend[C]!({ ok: false, status: 503, error: { code: 'SERVER_INTERNAL', message: '서버 오류. 잠시 뒤 다시 하세요. 계속되면 관리자에게 문의하세요' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/^옮길 때의 영향을 읽지 못했습니다\. /));
    expect((goBtn() as HTMLButtonElement).disabled).toBe(true);
  });
  it('[BH-model-425] Esc · [취소] = onCancel', async () => {
    const { api } = apiOf();
    const p = open(api);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(p.onCancel).toHaveBeenCalledTimes(2);
  });
});
