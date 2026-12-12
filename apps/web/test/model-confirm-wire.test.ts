// @vitest-environment jsdom
// T-P2-603w — 603 부품을 /model 화면에 꽂은 결과(머리 #confirm-btn · PN-38 · 잠금 띠 #ban-lock · 버전 배지)와 꽂는 자리 값(host.ts).
// 가짜 catalog(영역 · 시스템) + 가짜 모델 버전 서버(versions · snapshot · approvals) + 메모리 포트.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Responder } from './render';
import { renderApp } from './render';
import { ME_QUERY_KEY, applyIdentity } from '../src/session/sessionIdentity';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { fakeVersions, meta, modelDoc, sentOf, snapshot, ver } from './modelVersionsServer';
import { SNAP_RO, confirmHostOf, saveStateOf, snapOf } from '../src/pages/model-confirm/host';
import * as Y from 'yjs';
import { addEntity, transactAtomic, type AttrSnap, type EntitySnap } from '@neodb/model-doc';
import { createDocView } from '../src/pages/model/docView';
import { setAttr, setEntityDesc } from '../src/pages/model/edits';
import type { SessionState } from '../src/pages/model/collabPort';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  areaHold = null;
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });
const DOC2 = 'AP-2026-0012';

function versionsFor(who: string) {
  const f = fakeVersions(meOf(who), {
    versions: [ver({ ver: 3, baseVer: 2 }), ver({ ver: 2, state: 'confirmed', snapshot: meta({ ver: 2, areaId: 'a1' }), docId: DOC2 })],
    latestConfirmed: 2,
    snapshots: [{ snap: snapshot({ meta: meta({ ver: 2, areaId: 'a1' }), kind: 'confirmed', docId: DOC2 }) }],
    docs: [{ doc: modelDoc({ id: DOC2, area: 'a1', step: 'done', title: '통합ERP › 인사관리 v2 확정' }), visible: true }],
    seq: 0,
  });
  f.areaId = 'a1';
  return f;
}

// 화면 모델 검증(603x)에 막음이 없는 작업본 — 고객(정의 · PK · 속성 정의). 관계 없음은 경고뿐
const A = (o: Partial<AttrSnap> & Pick<AttrSnap, 'id' | 'name' | 'phys'>): AttrSnap => ({ type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const CUST: EntitySnap = {
  id: 'e-cust',
  name: '고객',
  phys: 'CUST',
  desc: '고객 기본 정보를 담는 엔터티',
  ref: null,
  imp: null,
  attrs: [A({ id: 'a-cno', name: '고객번호', phys: 'CUST_NO', pk: true, nn: true, desc: '고객을 구별하는 번호' }), A({ id: 'a-cnm', name: '고객명', phys: 'CUST_NM', len: 100, desc: '고객의 이름' })],
};
/** 사원 — 정의 없음 · PK 없음(entDef · noPk 막음 2) */
const EMP: EntitySnap = { id: 'e-emp', name: '사원', phys: 'EMP', desc: '', ref: null, imp: null, attrs: [A({ id: 'a-enm', name: '사원명', phys: 'EMP_NM', desc: '사원의 이름' })] };
const clean = (extra: EntitySnap[] = []) =>
  sampleSnapshot({ entities: [CUST, ...extra], relations: [], views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'e-cust', x: 40, y: 40 }, ...extra.map((e, i) => ({ entity: e.id, x: 400 + i * 300, y: 40 }))] }] });

/** 영역 · 시스템 GET을 붙잡는 약속(F-722) — null이면 바로 */
let areaHold: Promise<void> | null = null;
async function open(path: string, who = 'tmod', seed = clean(), tweak?: (fv: ReturnType<typeof versionsFor>) => void, a1 = A1) {
  const mp = useMemoryPort({ seed });
  restores.push(mp.restore);
  const cat = fakeCatalog(meOf(who), [ERP], [a1]);
  const fv = versionsFor(who);
  tweak?.(fv);
  // 모델 버전 · 사본 · 결재 문서는 버전 서버, 그 밖(영역 · 시스템 · 사전)은 catalog
  const responder: Responder = async (url, init) => {
    // F-722: 영역 · 시스템 다시 읽기를 붙잡는다(계정 정체가 바뀐 뒤 재조회가 늦은 경우)
    const ap = new URL(url, 'http://x').pathname;
    if (areaHold && (ap.startsWith('/api/v1/areas/a1') || ap.startsWith('/api/v1/systems')) && !ap.includes('/versions')) await areaHold;
    const p = new URL(url, 'http://x').pathname;
    if (/^\/api\/v1\/areas\/[^/]+\/versions/.test(p) || p.startsWith('/api/v1/approvals') || p === '/api/v1/rule-policy') return fv.responder(url, init);
    return cat.responder(url, init);
  };
  const view = renderApp(path, responder);
  await waitFor(() => expect($('#world .react-flow__node') ?? $('#cv-start')).toBeTruthy());
  return Object.assign(fv, { control: mp.control, view, cat });
}
const confirmReady = () =>
  waitFor(() => {
    const el = $('#confirm-btn');
    expect(el?.textContent).toBe('확정 신청');
    return el!;
  });

describe('꽂는 자리 값(host.ts)', () => {
  const base: SessionState = { conn: 'online', save: { kind: 'ok', at: null, why: null, retry: false }, readOnly: null, lock: null, kept: false, unsaved: 0, others: [], ackSeq: 42 };
  it('[BH-model-494][BH-model-509] 세션 상태 → 저장 상태(서버 순번 · 저장 대기 · 저장 안 됨 · 보관본 · 끊김)', () => {
    expect(saveStateOf(base)).toEqual({ serverSeq: 42, unsaved: null, localCopies: 0, syncPending: null, offline: false });
    expect(saveStateOf({ ...base, ackSeq: undefined }).serverSeq).toBe(0);
    expect(saveStateOf({ ...base, unsaved: 2 }).unsaved).toBe('');
    expect(saveStateOf({ ...base, pending: 1 }).unsaved).toBe('');
    expect(saveStateOf({ ...base, save: { ...base.save, kind: 'run' } }).unsaved).toBe('');
    expect(saveStateOf({ ...base, save: { ...base.save, kind: 'err' }, unsaved: 1 }).unsaved).toBe('저장 안 됨');
    expect(saveStateOf({ ...base, kept: true }).localCopies).toBe(1);
    expect(saveStateOf({ ...base, save: { ...base.save, kind: 'kept' } }).localCopies).toBe(1);
    expect(saveStateOf({ ...base, conn: 'connecting' }).offline).toBe(true);
  });
  it('[BH-model-494][BH-model-004] 영역 · 시스템 · 엔터티 수(참조 사본 뺌) · ?snap=', () => {
    const h = confirmHostOf({ area: A1, system: ERP, state: base, entities: [{ ref: null }, { ref: { sys: 'X' } }, { ref: null }], search: '?area=a1&snap=AP-1', demo: false, onFocus: () => {}, onOpenPanel: () => {} });
    expect(h).toMatchObject({ areaId: 'a1', systemCode: 'ERP', systemName: '통합ERP', areaName: '인사관리', ver: 3, entityCount: 2, snap: 'AP-1', flowbandPrimary: false, demo: false });
    expect(snapOf('?area=a1')).toBeNull();
    expect(snapOf('?area=a1&snap=')).toBe('');
  });
  it('[BH-model-327][BH-model-338][BH-model-351] 검증 입력은 문서의 표준 표시(s · reqDoc · exReason)를 함께 넘긴다 — 화면 읽기(docView)에 없는 칸은 문서에서 보충 · 같은 항목이면 같은 객체', () => {
    const d = new Y.Doc();
    transactAtomic(d, (x) => {
      addEntity(x, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '고객 정보', attrs: [
        { id: 'a1', name: '고객가나', phys: 'CUST_GN', type: 'V', len: 10, desc: '설명', s: 'ex', exReason: '연계 컬럼' },
        { id: 'a2', name: '고객지비', phys: 'CUST_ZB', type: 'V', len: 10, desc: '설명', s: 'req', reqDoc: 'REQ-2026-0001' },
      ] });
      addEntity(x, { id: 'e2', name: '가맹점', phys: '', desc: '가맹점 정보', reqDoc: 'D-ENT', attrs: [] });
    });
    const items = createDocView(d).get();
    const input = { area: A1, system: ERP, state: base, entities: items.entities, items, search: '', demo: false, onFocus: () => {}, onOpenPanel: () => {} };
    const h = confirmHostOf({ ...input, doc: d });
    const e1 = h.items!.entities.find((e) => e.id === 'e1')!;
    expect(e1.attrs.find((a) => a.id === 'a1')).toMatchObject({ s: 'ex', exReason: '연계 컬럼' });
    expect(e1.attrs.find((a) => a.id === 'a2')).toMatchObject({ s: 'req', reqDoc: 'REQ-2026-0001' });
    expect(h.items!.entities.find((e) => e.id === 'e2')).toMatchObject({ reqDoc: 'D-ENT' });
    // 같은 화면 항목이면 같은 객체(검증 재계산 · 422 리비전 비교가 객체로 한다)
    expect(confirmHostOf({ ...input, doc: d }).items).toBe(h.items);
    // 문서를 주지 않으면 받은 항목 그대로
    expect(confirmHostOf(input).items).toBe(items);
    expect(confirmHostOf({ ...input, items: null, doc: d }).items).toBeNull();
  });
});

/** 주문 — 정의 · PK 있음, 고객과 비식별 관계(FK 짝 없음). noFk = FK 제외 사유 */
const ORD: EntitySnap = { id: 'e-ord', name: '주문', phys: 'ORD', desc: '고객의 주문 정보', ref: null, imp: null, attrs: [A({ id: 'a-ono', name: '주문번호', phys: 'ORD_NO', pk: true, nn: true, desc: '주문을 구별하는 번호' })] };
const withRel = (noFk?: string) => {
  const s = clean([ORD]);
  return { ...s, relations: [{ id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '주문하다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [], ...(noFk ? { noFk } : {}) }] };
};

describe('화면 모델 검증 포트(T-P2-603x — rules.modelCheck)', () => {
  it('[TP2603x-01] 관계 FK 제외 사유(noFk)가 화면 검증 입력까지 전달 — 사유 있음 = 막음 0 · 사유 없음 = fkMiss 막음', async () => {
    await open('/model?area=a1', 'tmod', withRel('외부 시스템 키라 FK를 두지 않음'));
    await confirmReady();
    expect($('#confirm-btn .cb-n')).toBeNull();
    cleanup();
    restores.forEach((r) => r());
    restores = [];
    await open('/model?area=a1', 'tmod', withRel());
    await waitFor(() => expect($('#confirm-btn .cb-n')?.textContent).toBe('1'));
    fireEvent.click($('#confirm-btn')!);
    await waitFor(() => expect($('#pn-check')?.textContent).toContain('주문하다'));
  });
  it('[BH-model-465][TPG6F02-09] 작업 패널(지운 항목)을 열어 둔 채 검증 패널 [관계 열기] — 작업 패널이 아니라 그 관계 패널이 보인다', async () => {
    await open('/model?area=a1&trash', 'tmod', withRel());
    await waitFor(() => expect($('#pn-work')).not.toBeNull());
    await waitFor(() => expect($('#confirm-btn .cb-n')?.textContent).toBe('1'));
    fireEvent.click($('#confirm-btn')!);
    await waitFor(() => expect($('#pn-check')?.textContent).toContain('주문하다'));
    fireEvent.click(screen.getByRole('button', { name: '관계 열기' }));
    await waitFor(() => expect($<HTMLInputElement>('#rel-name')?.value).toBe('주문하다'));
    expect($('#pn-check')).toBeNull();
    expect($('#pn-work')).toBeNull();
  });
  it('[TP2603x-02] 422 항목은 제출한 문서 리비전에만 — 같은 리비전이면 유지, 편집으로 리비전이 바뀌면 머리 배지 · #pn-check가 화면 검증 결과로', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    const item = { grp: 'std', lvl: 'block', code: 'attrStd', msg: '표준 용어가 아닙니다', e: 'e-cust', en: '고객', a: '고객명', ai: 'a-cnm' };
    fv.queue.submit = [{ status: 422, body: { code: 'VALIDATION_MODEL_CHECK', message: '확정 신청하지 않았습니다. 모델 검증에서 막음이 있습니다. 모델 검증을 확인하세요', detail: { block: 1, warn: 0, items: [item] } } }];
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    fireEvent.click((await screen.findAllByRole('button', { name: '모델 검증 열기' }))[0]!);
    await waitFor(() => expect($('#pn-check')?.textContent).toContain('표준 용어가 아닙니다'));
    // 같은 리비전 — 422 항목 유지(머리 배지 1)
    await waitFor(() => expect($('#confirm-btn .cb-n')?.textContent).toBe('1'));
    // 편집 — 리비전이 바뀌면 화면 검증(막음 0)으로
    act(() => fv.control.remote((doc) => setEntityDesc(doc, 'e-cust', '고객 기본 정보를 담는 엔터티(수정)')));
    await waitFor(() => expect($('#confirm-btn .cb-n')).toBeNull());
    expect($('#pn-check')?.textContent ?? '').not.toContain('표준 용어가 아닙니다');
  });
  it('[F-609][TP2603x-02] 제출 중(응답 전) 편집 → 그 뒤 422 도착 — 제출한 리비전이 아니므로 422 항목을 머리 배지 · #pn-check에 쓰지 않는다', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    const item = { grp: 'std', lvl: 'block', code: 'attrStd', msg: '표준 용어가 아닙니다', e: 'e-cust', en: '고객', a: '고객명', ai: 'a-cnm' };
    fv.queue.submit = [{ status: 422, body: { code: 'VALIDATION_MODEL_CHECK', message: '확정 신청하지 않았습니다. 모델 검증에서 막음이 있습니다. 모델 검증을 확인하세요', detail: { block: 1, warn: 0, items: [item] } } }];
    // 신청 응답을 붙잡는다 — 그 사이 편집
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    let held = 0;
    const orig = fv.responder;
    fv.responder = async (url, init) => {
      if (/\/versions\/\d+\/submit$/.test(new URL(url, 'http://x').pathname)) {
        held += 1;
        await hold;
      }
      return orig(url, init);
    };
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await waitFor(() => expect(held).toBe(1));
    // 응답 전 편집 — 문서 리비전이 바뀐다
    act(() => fv.control.remote((doc) => setEntityDesc(doc, 'e-cust', '고객 기본 정보를 담는 엔터티(제출 중 수정)')));
    await act(async () => {
      release();
      await hold;
    });
    // 422는 도착했다(실패 안내) — 그러나 옛 리비전의 항목이라 화면 검증(막음 0)이 그대로
    await waitFor(() => expect(sentOf(fv, 'POST', '/api/v1/areas/a1/versions/3/submit')).toHaveLength(1));
    // F-930: POST · 머리 문구만이 아니라 422 처리(재검사 토스트)가 끝난 뒤에 확인한다
    const toastOf = () => [...document.querySelectorAll('#toasts .toast')].find((t) => (t.textContent ?? '').includes('제출 직전 재검사: 막음 1건'));
    await waitFor(() => expect(toastOf()).toBeDefined());
    await waitFor(() => expect($('#confirm-btn')?.textContent).toBe('확정 신청'));
    expect($('#confirm-btn .cb-n')).toBeNull();
    expect(document.body.textContent ?? '').not.toContain('표준 용어가 아닙니다');
    // 토스트의 [모델 검증 열기] → 검증 패널은 지금 리비전의 화면 검증(422 항목 없음)
    fireEvent.click(within(toastOf() as HTMLElement).getByRole('button', { name: '모델 검증 열기' }));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#pn-check')!.textContent ?? '').not.toContain('표준 용어가 아닙니다');
  });
  it('[BH-model-054][BH-model-330][BH-model-342][F-598] 사원(정의 · PK 없음) → ‘확정 신청 2’(.cb-n) · 누르면 #pn-check(entDef · noPk 행 각각) / 정의 · PK를 채우면 막음 0 → PN-38', async () => {
    const fv = await open('/model?area=a1', 'tmod', clean([EMP]));
    await waitFor(() => expect($('#confirm-btn .cb-n')?.textContent).toBe('2'));
    expect($('#confirm-btn')!.getAttribute('aria-label')).toBe('확정 신청 — 신청 전 풀 것 2건, 모델 검증 열기');
    fireEvent.click($('#confirm-btn')!);
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#pn-confirm')).toBeNull();
    const txt = $('#pn-check')!.textContent ?? '';
    expect(txt).toContain('사원');
    expect($('#ck-n')!.textContent).toContain('2');
    // F-598: 행마다 [대상 · 이유] — entDef(정의가 비어 있음) · noPk(PK 지정 필요) 둘 다 사원 행
    const rows = [...document.querySelectorAll('#pn-check tr')]
      .filter((tr) => tr.querySelector('td.caption'))
      .map((tr) => [tr.querySelector('td')!.textContent!.trim(), tr.querySelector('td.caption')!.textContent!.trim()]);
    expect(rows).toContainEqual(['사원', '정의가 비어 있음']);
    expect(rows).toContainEqual(['사원', 'PK 지정 필요']);
    expect(txt).toContain('엔터티 정의 없음');
    expect(txt).toContain('식별자 없음');
    // 고침 — 정의 · PK(다른 접속자의 편집으로 반영 — 문서 변경에 맞춰 다시 계산)
    act(() =>
      fv.control.remote((doc) => {
        setEntityDesc(doc, 'e-emp', '회사에 고용된 직원 정보');
        setAttr(doc, 'e-emp', 'a-enm', { pk: true, nn: true });
      }),
    );
    await waitFor(() => expect($('#confirm-btn .cb-n')).toBeNull());
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
  });
  it('[BH-model-359] 화면 막음 0이어도 서버 422 detail.items(표준 항목)가 오면 #pn-check에 그 항목', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    const item = { grp: 'std', lvl: 'block', code: 'attrStd', msg: '표준 용어가 아닙니다', e: 'e-cust', en: '고객', a: '고객명', ai: 'a-cnm' };
    fv.queue.submit = [{ status: 422, body: { code: 'VALIDATION_MODEL_CHECK', message: '확정 신청하지 않았습니다. 모델 검증에서 막음이 있습니다. 모델 검증을 확인하세요', detail: { block: 1, warn: 0, items: [item] } } }];
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    const open2 = (await screen.findAllByRole('button', { name: '모델 검증 열기' }))[0]!;
    fireEvent.click(open2);
    await waitFor(() => expect($('#pn-check')?.textContent).toContain('표준 용어가 아닙니다'));
  });
});

describe('/model 화면에 꽂음(S-25 ① ④)', () => {
  it('[BH-model-054][BH-model-350][PN-38] 모델러 — 머리 #confirm-btn ‘확정 신청’ → PN-38 → 신청 201(expectedSeq = 서버 저장 순번)', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    const b = await waitFor(() => {
      const el = $('#confirm-btn');
      expect(el?.textContent).toBe('확정 신청');
      return el!;
    });
    expect(b.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(b);
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    expect($('#rp')).toBeNull();
    fireEvent.change($('#cf-why')!, { target: { value: '인사 테이블 추가에 따른 확정' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await waitFor(() => expect(sentOf(fv, 'POST', '/api/v1/areas/a1/versions/3/submit')).toHaveLength(1));
    const s = sentOf(fv, 'POST', '/api/v1/areas/a1/versions/3/submit')[0]!;
    expect(s.body).toMatchObject({ expectedRev: 3, expectedSeq: 0, why: '인사 테이블 추가에 따른 확정' });
    expect(s.headers.get('idempotency-key')).toMatch(/.{8,}/);
    await waitFor(() => expect($('#pn-confirm')).toBeNull());
    await waitFor(() => expect($('#confirm-btn')?.textContent).toBe('회수'));
    // 검토 중 — 잠금 띠
    await waitFor(() => expect($('#ban-lock')?.textContent).toContain('확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입니다'));
  });
  it.each(['tbiz', 'tview'])('[BH-model-057][R-17][F-858] model.submit 역할이 없는 %s — #confirm-btn 숨김(D-092 덧붙임 5)', async (id) => {
    const fv = await open('/model?area=a1', id);
    await waitFor(() => expect($('#ver')?.textContent).toBe('v3 · 작업 중'));
    // 버전 목록을 읽은 뒤에도 없다
    await waitFor(() => expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeNull());
    await waitFor(() => expect(sentOf(fv, 'GET', '/api/v1/areas/a1/versions').length).toBeGreaterThan(0));
    expect($('#confirm-btn')).toBeNull();
    expect(document.querySelectorAll('#confirm-btn')).toHaveLength(0);
  });
  it('[BH-model-057][R-17][F-858] 대조 — model.submit이 있는 모델러(tmod)는 같은 화면에서 #confirm-btn이 보인다', async () => {
    await open('/model?area=a1', 'tmod');
    await waitFor(() => expect($('#confirm-btn')?.textContent).toContain('확정 신청'));
  });
  it('[BH-model-045] ⋯ 메뉴 — ‘v2 확정본 보기’ = /model?area=&snap=<확정 문서>', async () => {
    await open('/model?area=a1', 'tmod');
    await waitFor(() => expect($('#confirm-btn')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    const mi = await screen.findByRole('menuitem', { name: 'v2 확정본 보기' });
    expect(mi.getAttribute('href')).toBe(`/model?area=a1&snap=${DOC2}`);
  });
  it('[BH-model-004][BH-model-123][BH-model-499] /model?snap=<확정 문서> — 잠금 띠 #ban-lock ‘v2 확정본’ · 버전 배지', async () => {
    await open(`/model?area=a1&snap=${DOC2}`, 'tmod');
    await waitFor(() => expect($('#ban-lock')).not.toBeNull());
    expect($('#ban-lock')!.textContent).toContain(`${DOC2} · v2 확정본`);
    expect($('#ban-lock')!.textContent).toContain('지금 작업 버전은 v3입니다');
    expect($('#ver')!.textContent).toBe('v2 확정본');
  });
  it('[TP2603w-01][BH-model-028] 저장 끝난 상태에서 실시간 잠금(검토 중) 수신 — [확정 신청] 흐리게 + 이유 · 열린 PN-38 제출 막음(요청 0건) · 버전 목록 다시 읽음', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    const lists = sentOf(fv, 'GET', '/api/v1/areas/a1/versions').length;
    act(() => fv.control.lock('review'));
    await waitFor(() => expect($('#confirm-btn')!.getAttribute('aria-disabled')).toBe('true'));
    expect($('#confirm-btn')!.getAttribute('data-tip')).toBe('v3은 확정 신청돼 결재 중입니다 — 이 탭에서는 확정 신청할 수 없습니다');
    await waitFor(() => expect(sentOf(fv, 'GET', '/api/v1/areas/a1/versions').length).toBeGreaterThan(lists));
    expect($('#cf-lock')!.textContent).toBe('v3은 확정 신청돼 결재 중입니다 — 이 탭에서는 확정 신청할 수 없습니다');
    // D-070 2 · BH-model-362: 흐리게(aria-disabled) + 누르면 이유 토스트 — 요청은 보내지 않는다
    expect($('#cf-go')!.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    expect(sentOf(fv, 'POST', '/api/v1/areas/a1/versions/3/submit')).toHaveLength(0);
  });
  it('[TP2603w-01] 잠금 전환 감지는 원본 사유 + 버전으로 — confirmed → next(같은 안내 문구) 재조회 1회 · 버전만 바뀌어도 재조회 · 그대로면 재조회 없음', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    await confirmReady();
    const n = () => sentOf(fv, 'GET', '/api/v1/areas/a1/versions').length;
    const c0 = n();
    act(() => fv.control.lock('confirmed'));
    await waitFor(() => expect(n()).toBe(c0 + 1));
    let c = n();
    act(() => fv.control.lock('next', 4));
    await waitFor(() => expect(n()).toBe(c + 1));
    c = n();
    act(() => fv.control.lock('next', 5));
    await waitFor(() => expect(n()).toBe(c + 1));
    c = n();
    act(() => fv.control.lock('next', 5));
    await new Promise((r) => setTimeout(r, 100));
    expect(n()).toBe(c);
  });
  it('[TP2603w-02][BH-model-004] 담당 모델러가 ?snap=<이전 확정본>을 열면 조회 전용 — 편집 도구 흐리게 · 키보드 지우기도 문서를 바꾸지 않음', async () => {
    const fv = await open(`/model?area=a1&snap=${DOC2}`, 'tmod');
    await waitFor(() => expect($('#ban-lock')).not.toBeNull());
    expect($('#b-undo')!.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: /엔터티/ }).getAttribute('aria-disabled')).toBe('true');
    // T-P2-604f: 캔버스는 사본 본문(사원 e1)을 그린다 — 작업본(고객)은 열지 않음
    expect(fv.control.session).toBeNull();
    expect($('#n-e-cust')).toBeNull();
    fireEvent.click($('#n-e1')!);
    fireEvent.keyDown($('#cv')!, { key: 'Delete' });
    await waitFor(() => expect([...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent)).toContain(SNAP_RO));
    expect($('#n-e1')).not.toBeNull();
  });
  it('[TP2603w-02] 같은 영역에서 사본 주소로 옮기면 열린 PN-38을 닫는다', async () => {
    await open('/model?area=a1', 'tmod');
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'v2 확정본 보기' }));
    await waitFor(() => expect($('#ban-lock')?.textContent).toContain('v2 확정본'));
    expect($('#pn-confirm')).toBeNull();
  });
  it('[BH-model-006] /model?snap=(빈 값) — 위험 띠 ‘열 수 없음’(작업본으로 대신하지 않음)', async () => {
    await open('/model?area=a1&snap=', 'tmod');
    await waitFor(() => expect($('#ban-lock')?.className).toContain('danger'));
    expect($('#ban-lock')!.textContent).toContain('작업본을 대신 보여 주지 않습니다');
  });
});

// T-P2-604f — S-06 ③ · ⑦ 결함: 캔버스가 사본 본문을 그림 · 결재 중 열람 범위 밖이 되면 제출본(공동 편집 문서)을 내려놓음
describe('사본 그리기 · 결재 중 숨김 전환(T-P2-604f)', () => {
  const memo = (id: string, text: string) => ({ id, text, view: null, x: 600, y: 300, imp: null });
  const memoTexts = () => [...document.querySelectorAll<HTMLTextAreaElement>('.memo textarea')].map((t) => t.value);
  const rel = { id: 'r1', from: 'e1', to: 'e2', kind: 'nonid', name: '소속', card: '1:N', opt: 'N', onDelete: 'restrict', imp: null, fk: [] };
  const dept = { id: 'e2', name: '부서', phys: 'TB_DEPT', desc: '', ref: null, imp: null, attrs: [{ id: 'a21', name: '부서코드', phys: 'DEPT_CD', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null }] };
  /** v2 확정본 사본 — 사원 · 부서 · 관계 · 메모 */
  const v2Body = (b: Record<string, unknown>) => ({ ...b, entities: [...(b.entities as unknown[]), dept], relations: [rel], memos: [memo('m-v2', 'v2-확정본-메모')] });

  it('[BH-model-004][T-P2-604f] ?snap=<확정 문서> — 캔버스가 사본 본문(엔터티 · 관계 · 메모)을 그리고 작업본 내용은 없음', async () => {
    const seed = { ...clean(), memos: [memo('m-work', '작업본-메모')] };
    await open(`/model?area=a1&snap=${DOC2}`, 'tmod', seed, (fv) => {
      fv.snapshots[0]!.snap.body = v2Body(fv.snapshots[0]!.snap.body);
    });
    await waitFor(() => expect(memoTexts()).toEqual(['v2-확정본-메모']));
    expect($('#n-e1')).not.toBeNull();
    expect($('#n-e2')).not.toBeNull();
    expect($('#n-e-cust')).toBeNull();
    expect(document.querySelectorAll('#world .react-flow__edge').length).toBe(1);
  });

  it('[BH-model-008][T-P2-604f] 열린 작업본 화면이 결재 중 열람 범위 밖이 되면(잠금) — 제출본 내용을 내려놓고 마지막 확정본(v2)만 조회 전용', async () => {
    const seed = { ...clean(), memos: [memo('m-sub', '제출본-메모')] };
    const fv = await open('/model?area=a1', 'taud', seed, (f) => {
      f.snapshots[0]!.snap.body = v2Body(f.snapshots[0]!.snap.body);
    });
    await waitFor(() => expect(memoTexts()).toEqual(['제출본-메모']));
    // tmod가 확정 신청 — 이 사람에게는 v3 사본이 보이지 않음(snapshot null) · 서버는 공동 편집 연결을 닫음(잠금)
    fv.versions[0] = ver({ ver: 3, baseVer: 2, state: 'review', docId: null, snapshot: null });
    act(() => fv.control.lock('review'));
    await waitFor(() => expect($('#ver')!.textContent).toBe('v2 확정본'));
    await waitFor(() => expect(memoTexts()).toEqual(['v2-확정본-메모']));
    expect($('#ban-lock')!.textContent).toContain('마지막 확정본 v2을 조회 전용으로 보여 줍니다');
    // 제출본 내용이 화면 상태 · DOM에 남지 않음
    expect(document.body.innerHTML).not.toContain('제출본-메모');
    expect($('#n-e-cust')).toBeNull();
    expect($('#n-e1')).not.toBeNull();
    // 공동 편집 문서는 닫힘 — 늦게 온 갱신도 화면에 오지 않음
    act(() => fv.control.remote((doc) => setEntityDesc(doc, 'e-cust', '늦은 갱신')));
    expect(document.body.innerHTML).not.toContain('늦은 갱신');
  });

  it('[BH-model-008][T-P2-604f] 확정본이 없으면 빈 캔버스 — 작업본으로 대신하지 않음', async () => {
    const seed = { ...clean(), memos: [memo('m-sub', '제출본-메모')] };
    const fv = await open('/model?area=a1', 'taud', seed);
    await waitFor(() => expect(memoTexts()).toEqual(['제출본-메모']));
    fv.versions.splice(0, fv.versions.length, ver({ ver: 3, baseVer: null, state: 'review', docId: null, snapshot: null }));
    fv.latestConfirmed = null;
    act(() => fv.control.lock('review'));
    await waitFor(() => expect($('#ver')!.textContent).toBe('열람 제한'));
    await waitFor(() => expect(memoTexts()).toEqual([]));
    expect($('#n-e-cust')).toBeNull();
  });

  it('[TP3024-R1-01][BH-model-108] ?snap=<확정본>&sys=1 — 지금 영역 카드는 과거 사본의 엔터티 수가 아니라 현재 버전의 서버 집계(목업 model.html 2713 !snapDoc)', async () => {
    // 작업본 1(고객) · v2 사본 2(e1 · 부서) · 서버 집계 5 — 셋이 모두 달라야 어느 값을 썼는지 가린다
    await open(`/model?area=a1&snap=${DOC2}&sys=1`, 'tmod', clean(), (fv) => {
      fv.snapshots[0]!.snap.body = v2Body(fv.snapshots[0]!.snap.body);
    }, { ...A1, tables: 5, bad: 9 });
    await waitFor(() => expect($('#n-e2')).not.toBeNull());
    const sv = await waitFor(() => $('#sysview')!);
    await waitFor(() => expect(sv.querySelector('[data-area="a1"] .caption')?.textContent).toBe('엔터티 5 · 미준수 9 · v3 작업 중'));
    expect(sv.querySelectorAll('[data-area="a1"] .sys-chip')).toHaveLength(5);
  });
  it('[TP3024-R1-01][BH-model-108] 작업본 ?sys=1 — 지금 영역 카드는 라이브 엔터티 수(서버 집계 아님)', async () => {
    await open('/model?area=a1&sys=1', 'tmod', clean(), undefined, { ...A1, tables: 5, bad: 9 });
    const sv = await waitFor(() => $('#sysview')!);
    await waitFor(() => expect(sv.querySelector('[data-area="a1"] .caption')?.textContent).toBe(`엔터티 1 · 미준수 ${$('#c-bad')!.textContent} · v3 작업 중`));
    expect($('#c-bad')!.textContent).not.toBe('9');
  });
});

describe('[F-722 ①] 같은 사람의 정체(담당 범위)만 바뀜 — 실제 화면 캐시(D-056)', () => {
  it('[F-722][D-056] 확정 신청 사유를 넣은 뒤 담당 범위만 넓어지고 영역 다시 읽기가 늦어도 편집기 · 신청 창 · 입력이 그대로다', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.change($('#cf-why')!, { target: { value: '범위만 바뀜 사유' } });
    let release!: () => void;
    areaHold = new Promise<void>((r) => (release = r));
    const wider = { ...meOf('tmod'), systems: [...meOf('tmod').systems, 'HR'] };
    fv.cat.me = wider;
    act(() => {
      // 제품 순서(useMe): 정체 판정 → 새 나를 캐시에
      applyIdentity(fv.view.queryClient, wider);
      fv.view.queryClient.setQueryData(ME_QUERY_KEY, wider);
    });
    // 다시 읽기를 기다리는 동안 — 편집기를 내리지 않는다
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect($('#world .react-flow__node')).not.toBeNull();
    expect($<HTMLTextAreaElement>('#cf-why')?.value).toBe('범위만 바뀜 사유');
    await act(async () => {
      release();
      areaHold = null;
      await new Promise((r) => setTimeout(r, 50));
    });
    await waitFor(() => expect($('#world .react-flow__node')).not.toBeNull());
    expect($<HTMLTextAreaElement>('#cf-why')?.value).toBe('범위만 바뀜 사유');
  });
  it('[F-722][D-056] 다른 사람으로 바뀌면(사용자 id 다름) 앞 계정 화면을 붙잡지 않는다 — 다시 읽는 동안 편집기를 내림', async () => {
    const fv = await open('/model?area=a1', 'tmod');
    fireEvent.click(await confirmReady());
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    fireEvent.change($('#cf-why')!, { target: { value: '앞 사람 사유' } });
    let release!: () => void;
    areaHold = new Promise<void>((r) => (release = r));
    const other = { ...meOf('tmod'), id: 'tmod2', name: '다른 모델러' };
    fv.cat.me = other;
    act(() => {
      applyIdentity(fv.view.queryClient, other);
      fv.view.queryClient.setQueryData(ME_QUERY_KEY, other);
    });
    await waitFor(() => expect($('#pn-confirm')).toBeNull());
    await act(async () => {
      release();
      areaHold = null;
      await new Promise((r) => setTimeout(r, 50));
    });
    await waitFor(() => expect($('#world .react-flow__node')).not.toBeNull());
    expect($('#cf-why')).toBeNull();
  });
});
