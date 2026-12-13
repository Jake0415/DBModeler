// @vitest-environment jsdom
// 저장된 검수 기준을 읽는 화면(T-P3-304) — 모델 검증 패널(BH-model-450) · 사전 엑셀 검토의 도메인 이름
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { checkPolicyOf, defaultPolicyBody } from '@neodb/domain';
import { addEntity, liveItems, transactAtomic } from '@neodb/model-doc';
import { policyOf } from '@neodb/rules';
import { modelCheck } from '../../src/pages/model-confirm/modelCheckPort';
import { preOk, suggestFix } from '../../src/pages/excel-import/review';
import { COUNTS, batchOf, fakeBatches, rowOf, sentTo } from '../dictBatchServer';
import { meOf } from '../fixtures';
import { renderConfirm } from '../modelConfirmHarness';
import { fakeVersions } from '../modelVersionsServer';
import { renderApp, type Responder } from '../render';
import { bodyWith, pol, rulesServer } from './server';

afterEach(cleanup);
const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);

/** 정의가 빈 엔터티 · 8자 설명의 속성 */
const items = () => {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, { id: 'e1', name: '고객', phys: 'CUST', desc: '', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별 값' }] });
  });
  return liveItems(d);
};
const strict = bodyWith((b) => (b.modelInput = { defEmpty: 'warn', defShort: 'block', minLen: 30 }));
/** 검수 기준 요청만 rulesServer가 답한다 */
const withRules = (base: Responder, rules: ReturnType<typeof rulesServer>): Responder => (url, init) => (url.includes('/rule-policy') ? rules.responder(url, init) : base(url, init));

describe('모델 검증 — 저장된 기준', () => {
  it('modelCheck에 넘긴 기준으로 판정한다', () => {
    const lv = (policy?: ReturnType<typeof checkPolicyOf>) =>
      modelCheck({ areaId: 'a', ver: 1, items: items(), ...(policy ? { policy } : {}) })!
        .filter((x) => x.grp === 'name')
        .map((x) => `${x.a ?? x.en}:${x.lvl}`);
    expect(lv()).toEqual(['고객:block']);
    expect(lv(checkPolicyOf(pol(4, strict)))).toEqual(['고객:warn', '고객번호:block']);
  });
  it('패널이 저장된 기준으로 판정하고 기준을 안내한다', async () => {
    const r = rulesServer(meOf('tmod'), { policies: [pol(3), pol(4, strict)] });
    const f = fakeVersions(meOf('tmod'));
    renderConfirm(meOf('tmod'), withRules(f.responder, r), { host: { items: items() } });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#ck-basis')!.textContent).toContain('정의 · 설명 기준: 비어 있음 = 경고 · 이름과 같음 · 30자 미만 = 막음'));
    expect($('#ck-basis')!.textContent).not.toContain('읽지 못해');
    expect($('details[data-g="name"]')!.textContent).toContain('고객번호');
    // 기준이 바뀐 뒤 [다시 검사] — 새 기준으로
    r.st.policies.push(pol(5, bodyWith((b) => (b.modelInput.defShort = 'off'))));
    fireEvent.click($('#rev-run')!);
    await waitFor(() => expect($('#ck-basis')!.textContent).toContain('비어 있음 = 막음 · 이름과 같음 · 5자 미만 = 검사 안 함'));
  });
  it('기준을 읽지 못하면 기본값으로 판정하고 그렇게 알린다', async () => {
    const r = rulesServer(meOf('tmod'));
    r.st.next.get.push(...Array.from({ length: 9 }, () => ({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } })));
    const f = fakeVersions(meOf('tmod'));
    renderConfirm(meOf('tmod'), withRules(f.responder, r), { host: { items: items() } });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#ck-basis')!.textContent).toContain('저장된 기준을 읽지 못해 기본값으로 판정했습니다'));
    expect($('#ck-basis')!.textContent).toContain('비어 있음 = 막음 · 이름과 같음 · 5자 미만 = 경고');
  });
  it('저장한 적이 없으면 기본값', () => {
    expect(policyOf(null).body).toEqual(defaultPolicyBody());
  });
});

describe('사전 엑셀 검토 — 도메인 이름의 소수점 기호', () => {
  const row = () => rowOf({ n: 1, st: 'err', rule: 'D-NAMERULE', bad: 'name', why: '도메인명 규칙', values: { name: '금액', dg: '금액', type: 'N', len: '18', scale: '2' } });
  const under = checkPolicyOf(pol(4, bodyWith((b) => (b.naming.scaleSep = '_'))));
  it('저장된 기준의 기호로 만든다', () => {
    expect(suggestFix('domain', row())!.values).toEqual({ name: '금액N18,2' });
    expect(suggestFix('domain', row(), under)!.values).toEqual({ name: '금액N18_2' });
    expect(preOk('domain', row(), 'name', '금액N18_2', under)).toBe('');
    expect(preOk('domain', row(), 'name', '금액N18,2', under)).toBe('도메인명은 분류+타입+길이(금액N18_2)로 계산합니다');
  });
  it('검토 화면이 저장된 기준을 읽어 제안한다', async () => {
    const me = meOf('tmod');
    const r = rulesServer(me, { policies: [pol(3), pol(4, bodyWith((b) => (b.naming.scaleSep = '_')))] });
    const f = fakeBatches(me);
    f.rows = [row()];
    f.state.batch = batchOf({ kind: 'domain', status: 'ready', counts: { ...COUNTS, err: 1 } });
    renderApp('/excel-import?resume=b-new', withRules(f.responder, r));
    await waitFor(() => expect(document.body.textContent).toContain('금액N18_2'));
  });
  /** 서버처럼 — 계산 칸은 건너뛰고, 도메인명은 판정할 때 다시 계산한다 */
  const openDomain = async () => {
    const me = meOf('tmod');
    const r = rulesServer(me, { policies: [pol(3), pol(4, bodyWith((b) => (b.naming.scaleSep = '_')))] });
    const f = fakeBatches(me);
    f.rows = [row()];
    f.state.batch = batchOf({ kind: 'domain', status: 'ready', counts: { ...COUNTS, err: 1 } });
    f.skip = (e) => (e.values && 'name' in e.values ? '계산 칸은 고치지 않습니다' : null);
    f.judge = (n) => ({ ...n, values: { ...n.values, name: '금액N18_2' }, st: 'new', rule: null, bad: null, why: '신규' });
    renderApp('/excel-import?resume=b-new', withRules(f.responder, r));
    await waitFor(() => expect($('#pn-sug')?.textContent).toContain('금액N18_2'));
    const bodies = () => sentTo(f, 'POST', /\/fixes$/).map((s) => s.body as { preview?: boolean; edits: unknown[] });
    return { f, bodies };
  };
  it('[제안 적용] — 이름 칸이 아니라 이름을 다시 계산하는 칸을 보내 실제로 저장된다', async () => {
    const { f, bodies } = await openDomain();
    await waitFor(() => expect($('#pn-sug')!.textContent).toContain('검사: 통과'));
    fireEvent.click($('#apply-fix')!);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('보정했습니다'));
    const saved = bodies().filter((b) => !b.preview);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.edits).toEqual([{ n: 1, values: { dg: '금액' } }]);
    expect(f.rows[0]!.values.name).toBe('금액N18_2');
    await waitFor(() => expect($('#grid-body')!.textContent).toContain('금액N18_2'));
    // D-138 ② · 목업 excel-import.html 690 · 723 — 이름 다시 계산 제안 적용도 [실행 취소]로 되돌린다(앞 도메인명을 실어 보낸다 — F-1390)
    const undo = [...document.querySelectorAll<HTMLButtonElement>('#toasts button')].reverse().find((b) => b.textContent === '실행 취소');
    expect(undo).toBeTruthy();
    // 서버처럼 — 되돌리기는 편집 전 상태 덩어리를 복원한다(계산 칸을 건너뛰지 않는다)
    f.skip = null;
    f.judge = (n, _p, s) => (s === 'undo' ? { ...n, st: 'err', rule: 'D-NAMERULE', bad: 'name', why: '도메인명 규칙' } : n);
    fireEvent.click(undo!);
    await waitFor(() => expect(sentTo(f, 'POST', /\/fixes$/).map((s) => s.body as { source?: string; edits: unknown[] }).filter((b) => b.source === 'undo')).toEqual([{ source: 'undo', edits: [{ n: 1, values: { name: '금액' } }] }]));
    await waitFor(() => expect(f.rows[0]!.values.name).toBe('금액'));
    expect(f.rows[0]!.st).toBe('err');
    await waitFor(() => expect($('#grid-body')!.textContent).not.toContain('금액N18_2'));
  });
  it('자동 수정 — 미리보기 · 저장', async () => {
    const { f, bodies } = await openDomain();
    fireEvent.click($('#auto-all')!);
    await waitFor(() => expect($('#auto-body')?.textContent).toContain('금액N18_2'));
    fireEvent.click($('#auto-go')!);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('자동 수정 1건 적용'));
    expect(bodies().filter((b) => !b.preview)[0]!.edits).toEqual([{ n: 1, values: { dg: '금액' } }]);
    expect(f.rows[0]!.values.name).toBe('금액N18_2');
  });
  it('이미 있는 항목의 쉼표 이름은 바꾸라고 하지 않는다', () => {
    const had = { ...row(), itemId: 'D-1', values: { ...row().values, name: '금액N18,2' } };
    expect(suggestFix('domain', had, under)).toBeNull();
  });
});
