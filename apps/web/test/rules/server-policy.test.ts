// @vitest-environment jsdom
// 저장된 검수 기준(서버 — T-P3-302)을 따르는 화면(T-P3-304 잇기): 결재 재검사 안내 · 사전 엑셀 다시 검증 · 사전 신청 · 직접 등록 · 준수율 막대
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { checkPolicyOf } from '@neodb/domain';
import type { EntitySnap } from '@neodb/model-doc';
import { transitionFailure } from '../../src/pages/approvals/apprRules';
import { domName } from '../../src/pages/dict-grid/grid';
import { rulesCheckPort } from '../../src/pages/dictionary/request/check';
import { domainName, domainRow } from '../../src/pages/dictionary/request/forms';
import { compOf, firstBad, hasBadAttr } from '../../src/pages/model/CompBar';
import { DECIDE, doc, fakeAppr, item } from '../apprServer';
import { fakeAuth } from '../authServer';
import { COUNTS, batchOf, fakeBatches, rowOf, sentTo, type FakeBatches } from '../dictBatchServer';
import { fakeRequest } from '../dictRequestServer';
import { fakeDict } from '../dictServer';
import { meOf } from '../fixtures';
import { renderApp, type Responder } from '../render';
import { bodyWith, pol, rulesServer } from './server';

configure({ asyncUtilTimeout: 4000 });
afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);
const toasts = () => $('#toasts')?.textContent ?? '';
/** 검수 기준 요청만 rulesServer가 답한다 */
const withRules = (base: Responder, rules: ReturnType<typeof rulesServer>): Responder => (url, init) => (url.includes('/rule-policy') ? rules.responder(url, init) : base(url, init));

describe('결재 — 승인은 최신 검수 기준으로 다시 판정한다', () => {
  const d = doc({ id: 'REQ-1' });
  const fail = (type: 'dict' | 'model', at?: number, now?: number) =>
    transitionFailure(
      { status: 409, error: { code: 'CONFLICT_STATE', message: 'm', detail: { recheck: [{ key: 'k1' }, { key: 'k2' }], ...(at ? { rulesVerAtSubmit: at } : {}), ...(now ? { rulesVer: now } : {}) } } as never },
      { kind: 'approve', doc: { ...d, type }, me: meOf('tda'), nowStep: 'da' },
    );
  it('재검사 실패 알림에 신청 때 판과 지금 판을 보인다(사전 · 모델)', () => {
    expect(fail('dict', 3, 5)).toMatchObject({ text: '재검사 실패 2건(검수 기준 신청 시점 v3 · 현재 v5). 사전에 반영하지 않았습니다. [검사 결과] 탭과 이력을 확인하고 반려하세요' });
    expect(fail('model', 3, 5)).toMatchObject({ text: '재검사 실패(검수 기준 신청 시점 v3 · 현재 v5). 제출된 모델에 미준수 2건이 있어 승인하지 않았습니다. 이력에 남겼습니다' });
  });
  it('판이 하나뿐이면 있는 것만, 같은 판이거나 없으면 예전 글', () => {
    expect(fail('dict', undefined, 5)).toMatchObject({ text: expect.stringContaining('재검사 실패 2건(검수 기준 현재 v5). ') });
    expect(fail('dict', 4, 4)).toMatchObject({ text: expect.stringContaining('재검사 실패 2건(검수 기준 v4). ') });
    expect(fail('dict')).toMatchObject({ text: expect.stringContaining('재검사 실패 2건. ') });
  });
  it('사전 문서 검사 결과 탭 — 신청 시점 판(rulesVerAtSubmit) · 현재 판 · [무엇이 바뀌었나]', async () => {
    const one = doc({
      id: 'REQ-2026-0016', myTurn: true, actions: { ...DECIDE }, items: [item({ key: 'k1', name: '고객', abbr: 'CUST', after: { name: '고객', abbr: 'CUST' } })],
      rulesVerAtSubmit: 3, recheck: { rulesVer: 5, items: [{ key: 'k1', problems: [] }] },
    });
    renderApp('/approvals', fakeAppr(meOf('tda'), [{ doc: one, boxes: ['queue'] }]).responder, '2026-12-07');
    await waitFor(() => expect($('#pn-doc [data-tab="check"]')).not.toBeNull());
    fireEvent.click($('#pn-doc [data-tab="check"]')!);
    expect($('#dp-check')!.textContent).toContain('검수 기준: 신청 시점 v3 · 현재 v5. 신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다');
    expect(screen.getByRole('link', { name: '무엇이 바뀌었나' }).getAttribute('href')).toBe('/rules?from=3');
  });
});

describe('사전 엑셀 — 검증한 뒤 검수 기준이 바뀐 묶음', () => {
  const open = async (prep: (f: FakeBatches) => void) => {
    const me = meOf('tmod');
    const f = fakeBatches(me);
    f.readSteps = 1;
    f.rows = [rowOf({ n: 1, st: 'err', rule: 'D-NOTFOUND', bad: 'dom', why: '도메인 없음', values: { name: '제출일자', dom: '연월일C9' } })];
    f.state.batch = batchOf({ id: 'b-7', status: 'ready', state: '임시 저장', counts: { ...COUNTS, err: 1 }, rev: 3 });
    prep(f);
    renderApp('/excel-import?resume=b-7', f.responder);
    await waitFor(() => expect($('#grid-body tr[data-n="1"] td[data-f="dom"]')).not.toBeNull());
    return f;
  };
  const editCell = () => {
    const td = $('#grid-body tr[data-n="1"] td[data-f="dom"]')!;
    td.focus();
    td.textContent = '명V50';
    fireEvent.keyDown(td, { key: 'Enter' });
  };
  const conflict = (detail: object) => ({ status: 409, body: { code: 'CONFLICT_STATE', message: '검증한 뒤 검수 기준이 바뀌었습니다', detail } });

  it('한 행 고치기가 409(reason = policy)면 [다시 검증]으로 이어진다 — 다른 탭 탓으로 알리지 않는다', async () => {
    const f = await open((x) => (x.fixAnswer = Array.from({ length: 4 }, () => conflict({ reason: 'policy', from: 3, to: 4 }))));
    editCell();
    await waitFor(() => expect(toasts()).toContain('검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다 — [다시 검증]한 뒤 고치세요'));
    expect(toasts()).not.toContain('다른 탭에서');
    expect($('#stale-banner')!.textContent).toContain('이 묶음을 검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다');
    expect($('#saved')!.textContent).toBe('저장 안 함 · 검수 기준 바뀜');
    f.fixAnswer = [];
    fireEvent.click($('#revalidate')!);
    await waitFor(() => expect(toasts()).toContain('현재 기준으로 다시 검증했습니다 — 고친 값은 유지'));
    expect(sentTo(f, 'POST', /\/revalidate$/)).toHaveLength(1);
    expect($('#stale-banner')).toBeNull();
    await waitFor(() => expect($('#saved')!.textContent).not.toContain('저장 안 함'));
  });

  it('묶음이 스스로 다시 읽는 중이면(보류가 풀림) 끝날 때까지 기다려 새 결과를 보인다', async () => {
    const f = await open((x) => (x.fixAnswer = Array.from({ length: 4 }, () => ({ ...conflict({ status: 'reading' }), then: (b) => Object.assign(b!, { status: 'reading', state: '검증 중', rev: 9 }) }))));
    f.rows = [rowOf({ n: 1, st: 'err', rule: 'T-UNKWORD', bad: 'name', why: '새 기준으로 막힘' })];
    editCell();
    await waitFor(() => expect(toasts()).toContain('기준이 바뀌어 이 묶음을 다시 검증하고 있습니다 — 끝나면 새 결과를 보여 줍니다'));
    await waitFor(() => expect(toasts()).toContain('현재 기준으로 다시 검증했습니다 — 고친 값은 유지'));
    await waitFor(() => expect($('#grid-body')!.textContent).toContain('새 기준으로 막힘'));
    expect(toasts()).not.toContain('다른 탭에서');
    expect(sentTo(f, 'POST', /\/revalidate$/)).toHaveLength(0);
  });
});

const underBody = bodyWith((b) => {
  b.naming.scaleSep = '_';
  b.fields.word.abbr.max = 3;
});
const under = checkPolicyOf(pol(4, underBody));

describe('사전 신청 · 직접 등록', () => {
  const word = { key: 'k', kind: 'word' as const, op: 'add' as const, name: '고객', abbr: 'CUST', vals: { eng: 'Customer', desc: '서비스를 이용하는 사람' } };
  const blocks = (p: ReturnType<typeof rulesCheckPort>) => p.check(word, []).filter((x) => x.lvl === 'block' && x.f === 'abbr').length;
  it('신청 검사 — 넘긴 기준이 문맥의 기준보다 앞선다', () => {
    expect(blocks(rulesCheckPort(null))).toBe(0);
    expect(blocks(rulesCheckPort(null, under))).toBe(1);
    expect(blocks(rulesCheckPort({ dict: [] }, under))).toBe(1);
    expect(blocks(rulesCheckPort({ dict: [], policy: under }))).toBe(1);
  });
  it('도메인명의 소수점 기호', () => {
    const f = { group: '금액', cls: '금액', type: 'N', len: '15', scale: '2', allow: '', sec: '없음', desc: '' };
    expect(domainName(f)).toBe('금액N15,2');
    expect(domainName(f, under)).toBe('금액N15_2');
    expect(domainRow(f, under)).toMatchObject({ row: { name: '금액N15_2' } });
    expect(domName({ cls: '금액', ty: 'N', len: '15', sc: '2' }, under)).toBe('금액N15_2');
  });
  const app = (path: string) => {
    const me = meOf('tmod');
    const base = fakeRequest(fakeDict({ responder: fakeAuth(me).responder }, [], []).responder);
    renderApp(path, withRules(base.responder, rulesServer(me, { policies: [pol(3), pol(4, underBody)] })));
  };
  it('바구니의 단어 · 도메인 폼이 저장된 기준을 보인다', async () => {
    app('/dictionary?all=1&req=word');
    await waitFor(() => expect($('#wd-lim')!.textContent).toContain('3자 이내'));
    cleanup();
    app('/dictionary?all=1&req=domain');
    await waitFor(() => expect($('#dm-type')).not.toBeNull());
    for (const [id, v] of [['dm-grp', '금액'], ['dm-type', 'N'], ['dm-len', '15'], ['dm-sc', '2']]) fireEvent.change($(`#${id}`)!, { target: { value: v } });
    await waitFor(() => expect($('#dm-name')!.textContent).toBe('금액N15_2'));
  });
  it('직접 등록 표 — 서버 검사 전에도 저장된 기준으로 막는다', async () => {
    app('/dict-grid');
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    fireEvent.click(document.querySelector('#ktabs [data-k="word"]')!); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    fireEvent.change(screen.getByLabelText('단어명 1행'), { target: { value: '고객' } });
    fireEvent.change(screen.getByLabelText('영문약어명 1행'), { target: { value: 'CUST' } });
    await waitFor(() => expect($('#gb tr.mrow .msg.er')?.textContent).toContain('3자'));
  });
});

describe('준수율 막대', () => {
  const ent = { id: 'e', name: '고객', phys: 'CUST', term: 'et1', attrs: [{ id: 'a', name: '고객번호', phys: 'CUST_NO', s: 'ok', term: 't1' }] } as unknown as EntitySnap;
  const items = { entities: [ent], relations: [] };
  const tight = checkPolicyOf(pol(4, bodyWith((b) => {
    b.model.attr.phys.max = 4;
    b.model.attr.phys.lvl = 'block';
  })));
  it('저장된 기준으로 센다 — 이동할 엔터티도 같은 기준', () => {
    const base = compOf(items, 'Oracle');
    expect(compOf(items, 'Oracle', undefined, undefined, tight).bad).toBe(base.bad + 1);
    expect(hasBadAttr(ent, items, 'Oracle')).toBe(false);
    expect(hasBadAttr(ent, items, 'Oracle', undefined, tight)).toBe(true);
    expect(firstBad(items, 'Oracle', undefined, tight)?.id).toBe('e');
  });
});
