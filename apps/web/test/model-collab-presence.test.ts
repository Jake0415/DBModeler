// @vitest-environment jsdom
// T-P2-407g 화면 시험 — 실제 포트(hocusPort) + 가짜 서버(collabFake)로 함께 편집 표시를 확인한다.
// ① 내 선택 = 편집 중(조회 전용은 제외)으로 인식 정보에 실림 ② 다른 사람의 편집 중 = 태그 · 패널 문구 · 삭제 경고 ③ 서버에서 온 속성 추가 = 토스트 · 새 항목 표시.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { fromSnapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot } from './modelFixtures';
import { installCollabPort, type Participant } from '../src/pages/model/collabPort';
import { hocusPort, type LinkFactory } from '../src/pages/model/collab/hocusPort';
import { FakeServer } from './collabFake';

const AREA = '0b6f3c1e-2d4a-4b8e-9c1f-3a5d7e9f1b2c';
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: AREA, name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
const node = (id: string) => $(`#n-${id}`)!;
const cv = () => $('#cv')!;
const ready = () => waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
const HONG: Participant = { id: 'u2', name: '홍설계', mode: 'edit', editing: 'e-cust', color: 'var(--p-1)' };

async function open(who: string, o: { readOnly?: boolean } = {}) {
  let srv: FakeServer | null = null;
  const factory: LinkFactory = ({ name, feed }) => {
    srv ??= new FakeServer(name, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(sampleSnapshot({ meta: { systemCode: 'ERP', area: AREA, ver: 3 } })))));
    return srv.makeLink(feed());
  };
  restores.push(installCollabPort(hocusPort({ link: factory, url: () => 'ws://x/collab' })));
  renderApp(`/model?area=${AREA}`, fakeCatalog(meOf(who), [ERP], [A1]).responder, undefined, undefined);
  await waitFor(() => expect(srv?.last.connects).toBe(1));
  const s = srv!;
  act(() => {
    if (o.readOnly) s.roUser = true;
    s.accept();
  });
  await ready();
  return s;
}

/** 다른 사람의 속성 추가 — 서버 문서에 반영하고 열린 연결에 방송 */
function addAttr(d: Y.Doc) {
  const attrs = (d.getMap('entities').get('e-cust') as Y.Map<unknown>).get('attrs') as Y.Map<unknown>;
  const m = new Y.Map<unknown>();
  m.set('id', 'a-new');
  m.set('name', '등급');
  m.set('phys', 'GRD');
  m.set('ord', 9);
  attrs.set('a-new', m);
}

describe('함께 편집 표시 — 실제 포트(T-P2-407g)', () => {
  it('[BH-model-145] 편집 권한 있는 사람의 선택 = 인식 정보의 편집 중 엔터티 · 선택 풀면 비움', async () => {
    const srv = await open('tmod');
    fireEvent.click(node('e-cust'));
    expect(srv.last.local).toEqual({ selected: 'e-cust', editing: 'e-cust' });
    fireEvent.click($('.react-flow__pane')!);
    await waitFor(() => expect(srv.last.local).toEqual({ selected: null, editing: null }));
  });
  it('[BH-model-145][model.edit] 조회 전용(model.edit 없음 · 서버 readOnly)의 선택 = 편집 중으로 퍼지지 않음', async () => {
    const srv = await open('tview', { readOnly: true });
    fireEvent.click(node('e-cust'));
    expect(srv.last.local).toEqual({ selected: 'e-cust', editing: null });
  });
  it('[BH-model-145][BH-model-216] 다른 사람이 편집 중 = 태그 · 우측 패널 문구 · 삭제 확인 창 경고', async () => {
    const srv = await open('tmod');
    act(() => srv.last.feed.others([HONG]));
    await waitFor(() => expect(node('e-cust').querySelector('.rtag')?.textContent).toBe('홍설계 편집 중'));
    fireEvent.click(node('e-cust'));
    await waitFor(() => expect($('#rp')!.textContent).toContain('홍설계가 이 엔터티를 편집 중입니다. 같이 고칠 수 있고, 같은 칸을 동시에 고치면 마지막 입력이 남습니다.'));
    fireEvent.keyDown(cv(), { key: 'Delete' });
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toContain('홍설계가 이 엔터티를 편집 중입니다');
  });
  it('[BH-model-145] 조회 전용 접속자의 선택(편집 중 엔터티가 실려 와도) = 태그 없음', async () => {
    const srv = await open('tmod');
    act(() => srv.last.feed.others([{ ...HONG, mode: 'view' }]));
    await waitFor(() => expect($('#avcap')!.textContent).toContain('2명 접속'));
    expect(node('e-cust').querySelector('.rtag')).toBeNull();
  });
  it('[BH-model-146] 서버에서 온 다른 사람의 속성 추가 = 토스트 ‘<이름>가 ‘<엔터티>’에 ‘<속성>’을 추가했습니다’ · 새 항목 표시', async () => {
    const srv = await open('tmod');
    act(() => srv.last.feed.others([HONG]));
    act(() => srv.remote(addAttr));
    await waitFor(() => expect(toasts()).toContain('홍설계가 ‘고객’에 ‘등급’을 추가했습니다'));
    expect(node('e-cust').querySelector('[data-a="a-new"]')!.className).toContain('new');
  });
  it('[BH-model-145] 권한이 사라지면(서버 readOnly 전환) 선택은 남아도 편집 중은 비움', async () => {
    const srv = await open('tmod');
    fireEvent.click(node('e-cust'));
    expect(srv.last.local).toEqual({ selected: 'e-cust', editing: 'e-cust' });
    act(() => srv.last.notice({ t: 'state', state: 'edit', readOnly: true }));
    await waitFor(() => expect(srv.last.local).toEqual({ selected: 'e-cust', editing: null }));
  });
});
