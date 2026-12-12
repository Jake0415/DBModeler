// @vitest-environment jsdom
// 공통표준 새 판 반영 · 적재 이력 · 이전 판 보기(T-P3-604 · SC-18) — 목업 std-common.html 91 ~ 135 · 333 ~ 470줄.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CommonEdition, DictItemDetail } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { commonEdition, detailOf, fakeDict, searchItem } from './dictServer';
import { batch, fakeCommon, row, type FakeCommon } from './commonServer';
import { switchIdentity } from '../src/session/sessionIdentity';
import { applyText, batchHist, openRef, rowView, submitBlock, submitProblems, uploadBlock, verOfFile } from '../src/pages/std-common/newEdition';
import { supplementBody, type CommonBatch } from '../src/pages/std-common/port';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const CUR = { ver: '2025.11', round: 8 };
const DOC = { id: 'REQ-2026-0031', step: 'da' as const, title: '공통표준 9차(2026.05) 반영 — 4건', n: 4 };
const XLSX = '공공데이터 공통표준(2026.05월).xlsx';
const DONE = { state: 'done' as const, done: 4, error: null, at: null };

describe('판정 · 문구', () => {
  it('파일 이름에서 판 표기를 읽는다', () => {
    expect(verOfFile(XLSX)).toBe('2026.05');
    expect(verOfFile('공통표준(2025.5월).xlsx')).toBe('2025.05');
    expect(verOfFile('공통표준_202611.xlsx')).toBe('2026.11');
    expect(verOfFile('공통표준.xlsx')).toBeNull();
    expect(verOfFile('공통표준_2026.13.xlsx')).toBeNull();
    expect(verOfFile('공통표준_20260512.xlsx')).toBeNull();
  });
  it('올릴 수 없는 까닭 — rules commonUploadDeny의 done · open을 목업 문구로', () => {
    expect(uploadBlock({ ver: '2026.05', current: CUR, open: null })).toBeNull();
    expect(uploadBlock({ ver: '2025.11', current: CUR, open: null, curDoc: 'REQ-1' })).toMatchObject({ kind: 'done', msg: '공통표준 2025.11는 이미 현재 판입니다(반영 문서 REQ-1) — 더 새 판 파일을 다시 고르세요.' });
    expect(uploadBlock({ ver: '2025.05', current: CUR, open: null })!.msg).toContain('지금 판 2025.11보다 앞선 판');
    expect(uploadBlock({ ver: null, current: CUR, open: DOC })).toMatchObject({ kind: 'open', msg: '공통표준 신청 REQ-2026-0031(DA 승인 차례)가 진행 중입니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.' });
  });
  it('신청할 수 없는 까닭 — rules commonSubmitDeny · commonRoundProblem 순서', () => {
    const x = { role: true, ver: '2026.05', round: 9, current: CUR, open: null, picked: 4, blocked: 0, stale: false, why: '개정' };
    expect(submitBlock(x)).toBeNull();
    expect(submitBlock({ ...x, round: 8 })).toEqual({ code: 'round', text: '제정 차수는 지금 차수(8차)보다 커야 합니다' });
    expect(submitBlock({ ...x, picked: 0 })).toEqual({ code: 'empty', text: '반영할 항목을 하나 이상 고르세요' });
    expect(submitBlock({ ...x, blocked: 2 })).toEqual({ code: 'blocked', text: '검사에서 막힌 항목 2건이 있습니다' });
    expect(submitBlock({ ...x, why: ' ' })).toEqual({ code: 'why', text: '신청 사유를 입력해야 올릴 수 있습니다' });
    expect(submitBlock({ ...x, stale: true })!.code).toBe('stale');
    expect(submitBlock({ ...x, role: false })!.code).toBe('role');
    expect(submitBlock({ ...x, open: DOC })!.code).toBe('open');
  });
  it('표 행 — 지금 · 새 판 글, 빠진 항목의 이유', () => {
    expect(rowView(row({ n: 1, name: 'x', kind: 'term', abbr: 'A_B', values: { domain: '명V100' } }))).toMatchObject({ now: ['—'], next: ['A_B · 명V100'] });
    expect(rowView(row({ n: 1, name: 'x', kind: 'domain', abbr: '', values: { dataType: 'NUMERIC', length: 18, scale: 2 } })).next).toEqual(['NUMERIC(18,2)']);
    expect(rowView(row({ n: 1, name: 'x', change: 'change', fields: { description: { before: '', after: '새 설명' } } }))).toMatchObject({ now: ['설명: (빈 값)'], next: ['설명: 새 설명'] });
    expect(rowView(row({ n: 1, name: 'x', kind: 'code', change: 'change', fields: { values: { before: [{ value: '1', meaning: '가' }], after: [{ value: '1', meaning: '가' }, { value: '2', meaning: '나' }] } } }))).toMatchObject({ now: ['코드값 1개'], next: ['코드값 2개 (+2 나)'] });
    expect(rowView(row({ n: 1, name: 'x', kind: 'code', abbr: 'C', values: { values: [{ value: '1', meaning: '가' }] } })).next).toEqual(['C · 코드값 1개']);
    const r = rowView(row({ n: 1, name: 'x', change: 'retire', missing: true }));
    expect(r.next).toEqual(['사용 중지']);
    expect(r.why).toContain('원본에 없는 항목');
  });
  it('이력 · 반영 글', () => {
    const st = (o: Partial<CommonBatch>) => batchHist(batch({ status: 'submitted', round: 9, ...o }));
    expect(applyText({ state: 'running', done: 1200, error: null, at: null })).toBe('반영 중 · 1,200건');
    expect(applyText({ state: 'queued', done: 0, error: null, at: null })).toBe('반영 대기');
    expect(applyText({ state: 'failed', done: 0, error: '사전이 바뀜', at: null })).toBe('반영 실패 — 사전이 바뀜');
    expect(applyText({ state: 'none', done: 0, error: null, at: null })).toBe('');
    expect(st({ doc: DOC })).toMatchObject({ ver: '9차(2026.05)', kind: '새 판 신청', state: 'DA 승인 차례', docId: DOC.id });
    expect(st({ doc: { ...DOC, step: 'done' }, apply: DONE })).toMatchObject({ state: '반영됨', content: `${DOC.title} · 반영 4건` });
    expect(st({ doc: { ...DOC, step: 'final' }, apply: { state: 'failed', done: 0, error: 'x', at: null } }).state).toBe('반영 실패');
    expect(st({ doc: { ...DOC, step: 'rejected' } }).state).toBe('반려됨');
    expect(st({ doc: { ...DOC, step: 'withdrawn' } }).state).toBe('회수됨');
    expect(st({}).docId).toBeNull();
  });
  it('서버가 막은 항목 목록 · 보완 본문은 계약 칸만', () => {
    expect(submitProblems({ items: [{ key: 'a', name: '탄소', msg: '단어가 없음' }, { key: 'add:term:감축금액:X', problems: [{ msg: 'ㄱ' }, 'ㄴ'] }, '셋'] })).toEqual(['탄소 · 단어가 없음', '감축금액 · ㄱ · ㄴ', '셋']);
    expect(submitProblems(undefined)).toEqual([]);
    expect(supplementBody([{ value: '1', meaning: '가', sort: 1, parentValue: null, status: 'active', validFrom: '2026-01-01', validTo: null }])).toEqual({ values: [{ value: '1', meaning: '가', sort: 1, parentValue: null, status: 'active' }] });
  });
});

const rel0 = { items: [], total: 0 };
const CODE = detailOf('code', {
  id: 'C-S001', src: 'common', name: '가족관계', abbr: 'FAM_REL',
  code: { codeType: '행정표준', values: [{ value: '01', meaning: '본인', sort: 1, parentValue: null, status: 'active', validFrom: '2026-01-01', validTo: null }], scope: 'common', targetSystem: null, structure: 'flat', orgName: '행정안전부', partial: true },
  relations: { words: rel0, terms: rel0, domain: { id: 'D-1', kind: 'domain', name: '코드C2', abbr: '' }, codes: rel0 },
} as unknown as Partial<DictItemDetail>);
const DOM = detailOf('domain', { id: 'D-1', src: 'common', name: '코드C2' } as Partial<DictItemDetail>);
Object.assign(DOM.domain!, { dataType: 'CHAR', length: 2, scale: null, allowed: '' });

const open = (id: string, path: string, batches: Array<Partial<CommonBatch>> = [], o: { eds?: CommonEdition[]; set?: (c: FakeCommon) => void } = {}) => {
  const d = fakeDict(fakeAuth(meOf(id)), [searchItem({ id: 'C-S001', kind: 'code', src: 'common', name: '가족관계', abbr: 'FAM_REL' })], [CODE, DOM], o.eds);
  const c = fakeCommon(d.responder, batches.map((b) => batch(b)));
  o.set?.(c);
  return { ...renderApp(path, c.responder), c };
};
const NEW = '/std-common?tab=new';
const FIRST = '원본 파일 고르기';
const pickFile = (name = XLSX) => {
  const input = $<HTMLInputElement>('#nv-file')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], name)] });
  fireEvent.change(input);
};
const sentTo = (c: FakeCommon, method: string, end: string) => c.sent.filter((s) => s.method === method && s.path.endsWith(end));
const tableRows = () => [...document.querySelectorAll<HTMLElement>('.diff-tbl tbody tr[data-key]')];
const ckOf = (i: number) => tableRows()[i]!.querySelector('input')!;
const ready = async () => waitFor(() => expect(tableRows().length).toBeGreaterThan(0));
const firstOpen = () => screen.findByRole('button', { name: FIRST });

describe('1 원본 올리기', () => {
  it('[BH-std-common-031][BH-std-common-035] 올리기 전 — 1단계가 현재, 2 · 3 카드는 흐리고 안내', async () => {
    open('tda', NEW);
    await firstOpen();
    expect($('#nv-steps .step.cur')!.textContent).toContain('원본 올리기');
    expect($('#st2')!.className).toContain('dim');
    expect($('#st3')!.className).toContain('dim');
    expect(screen.getByText('원본을 올리면 지금 판과 다른 항목이 여기에 나옵니다.')).toBeTruthy();
    expect(screen.getByText('비교 결과에서 반영할 항목을 고르면 신청을 올릴 수 있습니다.')).toBeTruthy();
  });
  it('[BH-std-common-032][BH-std-common-031] 파일을 고르면 판 표기와 함께 올리고, 읽기가 끝나면 검사 4줄 · 비교 · 알림', async () => {
    const { c } = open('tda', NEW);
    await firstOpen();
    pickFile();
    await ready();
    expect((sentTo(c, 'POST', '/common-batches')[0]!.body as { ver: string }).ver).toBe('2026.05');
    expect(screen.getByRole('button', { name: '다시 고르기' })).toBeTruthy();
    expect($('#fname')!.textContent).toBe(XLSX);
    expect(document.querySelectorAll('#hchk li')).toHaveLength(4);
    expect($('#hchk')!.textContent).toContain('판 표기 2026.05 — 지금 판 2025.11보다 새 판');
    expect(await screen.findByText(`${XLSX} — 머리글 검사 통과 · 판 비교를 만들었습니다`)).toBeTruthy();
    expect($('#nv-steps .step.cur')!.textContent).toContain('신청하기');
  });
  it('[BH-std-common-033] 다시 고르기 — 앞 묶음을 취소하고 새로 올린다', async () => {
    const { c } = open('tda', NEW, [{}]);
    await ready();
    pickFile();
    expect(await screen.findByText('원본을 다시 읽었습니다 — 고른 항목을 처음 상태로 되돌렸습니다')).toBeTruthy();
    expect(sentTo(c, 'POST', '/b1/discard')).toHaveLength(1);
    expect(sentTo(c, 'POST', '/common-batches')).toHaveLength(1);
  });
  it('[BH-std-common-028] 지금 판과 같은 판은 올리지 않고 경고 · ✕ 판 표기 줄 · 같은 문구 알림, [원본 파일 고르기]는 흐리지 않고 [다시 고르기]로 더 새 판을 고른다(T-P4-010 · F-1263)', async () => {
    const { c } = open('tda', NEW);
    await firstOpen();
    await waitFor(() => expect($('#ed-card')!.textContent).toContain('8차(2025.11)'));
    const OLD = '공통표준(2025.11월).xlsx';
    pickFile(OLD);
    const msg = '공통표준 2025.11는 이미 현재 판입니다(반영 문서 —) — 더 새 판 파일을 다시 고르세요.';
    await waitFor(() => expect($('#nv-block .banner.warning')!.textContent).toBe(msg));
    expect(await screen.findByText(`${OLD} — ${msg}`)).toBeTruthy();
    expect(sentTo(c, 'POST', '/common-batches')).toHaveLength(0);
    expect($('#fname')!.textContent).toBe(OLD);
    expect($('#hchk li')!.textContent).toBe('✕판 표기 2025.11 — 지금 판 2025.11보다 새 판이 아님(신청할 수 없음 · 다시 고르기)');
    const pick = $('#b-pick')!;
    expect(pick.getAttribute('aria-disabled')).not.toBe('true');
    expect(pick.textContent).toBe('다시 고르기');
    // 더 새 판 파일을 다시 고르면 파일 이름이 바뀌고 ‘머리글 검사 통과 · 판 비교를 새로 만들었습니다’
    pickFile();
    await ready();
    expect(sentTo(c, 'POST', '/common-batches')).toHaveLength(1);
    expect(await screen.findByText(`${XLSX} — 머리글 검사 통과 · 판 비교를 새로 만들었습니다`)).toBeTruthy();
    expect($('#fname')!.textContent).toBe(XLSX);
    expect($('#nv-block .banner.warning')).toBeNull();
    expect($('#hchk li')!.textContent).toContain('판 표기 2026.05 — 지금 판 2025.11보다 새 판');
  });
  it('[BH-std-common-028] 새 판 비교가 준비된 뒤 현재 판 파일을 고르면 — 거부한 파일을 보이는 동안 앞 비교의 항목 고르기 · 신청을 막는다(TP4003-01)', async () => {
    const { c } = open('tda', NEW, [{}]);
    await ready();
    const OLD = '공통표준(2025.11월).xlsx';
    pickFile(OLD);
    const msg = '공통표준 2025.11는 이미 현재 판입니다(반영 문서 —) — 더 새 판 파일을 다시 고르세요.';
    await waitFor(() => expect($('#nv-block .banner.warning')!.textContent).toBe(msg));
    expect($('#fname')!.textContent).toBe(OLD);
    // 앞 비교의 항목 · 머리 체크 · 차수 · 사유는 흐리고, [신청하기]는 같은 이유로 흐린다
    expect(ckOf(0).disabled).toBe(true);
    expect($<HTMLInputElement>('#ck-all')!.disabled).toBe(true);
    expect($<HTMLTextAreaElement>('#nv-reason')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#nv-round')!.disabled).toBe(true);
    const go = screen.getByRole('button', { name: '신청하기' });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect($('#nv-why')!.textContent).toBe(msg);
    fireEvent.click(ckOf(0));
    fireEvent.click(go);
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(sentTo(c, 'POST', '/picks')).toHaveLength(0);
    expect(sentTo(c, 'POST', '/submit')).toHaveLength(0);
    // 더 새 판을 다시 고르면 잠금이 풀린다
    pickFile();
    await waitFor(() => expect($('#nv-block .banner.warning')).toBeNull());
    await ready();
    await waitFor(() => expect(ckOf(0).disabled).toBe(false));
  });
  it('[BH-std-common-030] 권한을 판 상태보다 먼저 본다 — dict.common이 없으면 이미 현재 판 파일이어도 경고 대신 조회 전용 안내만', async () => {
    open('tmod', NEW);
    await firstOpen();
    await waitFor(() => expect($('#ed-card')!.textContent).toContain('8차(2025.11)'));
    pickFile('공통표준(2025.11월).xlsx');
    await waitFor(() => expect($('#nv-block .banner.violet')!.textContent).toContain('공통표준 새 판 신청은 DA · Admin만 작성합니다'));
    expect($('#nv-block .banner.warning')).toBeNull();
    expect(screen.queryByRole('button', { name: '신청하기' })).toBeNull();
  });
  it('파일 이름에 판이 없으면 판 표기를 묻고, xlsx가 아니면 올리지 않는다', async () => {
    const { c } = open('tda', NEW);
    await firstOpen();
    pickFile('공통표준.csv');
    expect(await screen.findByText(/엑셀\(\.xlsx\) 파일만/)).toBeTruthy();
    pickFile('공통표준.xlsx');
    const input = await screen.findByLabelText('판 표기 *');
    fireEvent.change(input, { target: { value: '2026.5' } });
    expect(screen.getByRole('button', { name: '올리기' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(input, { target: { value: '2026.05' } });
    fireEvent.click(screen.getByRole('button', { name: '올리기' }));
    await ready();
    expect(sentTo(c, 'POST', '/common-batches')).toHaveLength(1);
  });
  it('읽지 못한 원본 — 서버의 이유를 보인다', async () => {
    const bad = batch({ id: 'b9', status: 'failed', errorCode: 'HEADER_MISSING', errorMsg: '용어 시트에 허용값 열이 없습니다', counts: null });
    open('tda', NEW, [], {
      set: (x) => {
        x.onUpload = { status: 202, body: { ...bad, status: 'reading' } };
        x.batches.push(bad);
      },
    });
    await firstOpen();
    pickFile();
    expect((await screen.findAllByText(/용어 시트에 허용값 열이 없습니다/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '다시 고르기' })).toBeTruthy();
  });
  it('[BH-std-common-029] 진행 중인 공통표준 신청 — 경고 + [신청 보기], 고르기 흐림', async () => {
    open('tda', NEW, [{ status: 'submitted', round: 9, doc: DOC }]);
    await waitFor(() => expect($('#nv-block .banner.warning')?.textContent).toContain('공통표준 신청 REQ-2026-0031(DA 승인 차례)가 진행 중입니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.'));
    expect(screen.getByRole('link', { name: '신청 보기' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0031');
    expect(screen.getByRole('button', { name: FIRST }).getAttribute('aria-disabled')).toBe('true');
    // 흐린 이유 — 새 원본을 고를 수 없음, 역할과 상관없이(T-P4-010 수정 1 TP4010-02)
    expect(screen.getByRole('button', { name: FIRST }).getAttribute('title')).toBe('공통표준 신청 REQ-2026-0031(DA 승인 차례)가 진행 중입니다 — 끝날 때까지 새 원본을 고를 수 없습니다.');
    cleanup();
    open('tmod', NEW, [{ status: 'submitted', round: 9, doc: DOC }]);
    await waitFor(() => expect(screen.getByRole('button', { name: FIRST }).getAttribute('aria-disabled')).toBe('true'));
    expect($('#nv-block .banner.violet')).toBeTruthy();
    expect($('#nv-block .banner.warning')).toBeNull();
  });
  it('반영 중 · 실패를 보인다', async () => {
    open('tda', NEW, [{ status: 'submitted', round: 9, doc: { ...DOC, step: 'final' }, apply: { state: 'running', done: 10, error: null, at: null } }]);
    expect(await screen.findByText(/반영 중 · 10건/)).toBeTruthy();
    cleanup();
    open('tda', NEW, [{ status: 'submitted', round: 9, doc: { ...DOC, step: 'final' }, apply: { state: 'failed', done: 0, error: '사전이 바뀜', at: null } }]);
    expect(await screen.findByText(/반영 실패 — 사전이 바뀜/)).toBeTruthy();
  });
  it('[BH-std-common-030] dict.common이 없으면(tmod) 잠금 안내 · 비교는 보이고 체크 · 사유는 흐리고 [신청하기]가 없다', async () => {
    open('tmod', NEW, [{}]);
    await ready();
    expect($('#nv-block .banner.violet')!.textContent).toContain('내용은 읽기만 할 수 있습니다 원본 비교는 볼 수 있지만 항목 고르기와 신청은 할 수 없습니다.');
    expect([...document.querySelectorAll<HTMLInputElement>('.diff-tbl input[type=checkbox]')].every((x) => x.disabled)).toBe(true);
    expect($<HTMLTextAreaElement>('#nv-reason')!.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: '신청하기' })).toBeNull();
    expect(screen.getByRole('button', { name: '다시 고르기' }).getAttribute('aria-disabled')).toBeNull();
  });
});

describe('2 판 비교', () => {
  it('[BH-std-common-036][BH-std-common-040][BH-std-common-051] 요약 · 차수 표기 · 표', async () => {
    open('tda', NEW, [{}]);
    await ready();
    expect($('#st2-sub')!.textContent).toBe('8차(2025.11) → 9차(2026.05) · 차이 6건');
    expect($('#st2-sum')!.textContent).toContain('신규 단어 2 · 신규 용어 1 · 신규 도메인 0');
    expect(screen.getByRole('tab', { name: '새 판 반영 6' })).toBeTruthy();
    const r = tableRows();
    expect(r).toHaveLength(6);
    expect(r[0]!.textContent).toContain('신규');
    expect(r[3]!.textContent).toContain('코드값 2개 (+03 자녀)');
    expect(r[4]!.textContent).toContain('모델 2곳');
    expect($('#nv-picked')!.textContent).toBe('고른 항목 4 / 5');
  });
  it('[BH-std-common-038][BH-std-common-054] 막음은 DA 처리 목록 · 노란 행 · 체크 흐림, 경고는 고를 수 있다', async () => {
    open('tda', NEW, [{}]);
    await ready();
    const ban = (await screen.findByText('기관 항목과 충돌 1건 — DA 처리 목록')).closest('.banner')!;
    expect(ban.textContent).toContain('기관 DLVRBL (W-O0102) ↔ 공통 새 판 OTPT');
    expect(ban.querySelector('a')!.getAttribute('href')).toBe(`/dictionary?q=${encodeURIComponent('산출물')}`);
    expect((await screen.findByText('충돌 검토 경고 1건')).closest('.banner')!.textContent).toContain('요청고객명');
    const cf = tableRows()[1]!;
    expect(cf.className).toContain('cf');
    expect(cf.textContent).toContain('기관 충돌 ①');
    expect(ckOf(1).disabled).toBe(true);
    expect(ckOf(1).title).toBe('기관 항목과 충돌 — DA가 먼저 정리한 뒤 고를 수 있습니다');
    expect(tableRows()[2]!.textContent).toContain('확인 ③');
    expect(ckOf(2).disabled).toBe(false);
  });
  it('폐기 후보(원본에 없는 항목)는 고르지 않은 상태 + 이유', async () => {
    open('tda', NEW, [{}]);
    await ready();
    expect(ckOf(5).checked).toBe(false);
    expect(ckOf(5).disabled).toBe(false);
    expect(tableRows()[5]!.textContent).toContain('원본에 없는 항목');
  });
  it('[BH-std-common-039] 구분 · 종류 칩 — 서버에 걸러 묻고, 없으면 안내 + 모두 지우기', async () => {
    const { c } = open('tda', NEW, [{}]);
    await ready();
    fireEvent.click(within($('#f-g')!).getByRole('button', { name: /폐기/ }));
    await waitFor(() => expect(tableRows()).toHaveLength(2));
    fireEvent.click(within($('#f-k')!).getByRole('button', { name: '코드' }));
    expect(await screen.findByText('필터에 맞는 차이가 없습니다')).toBeTruthy();
    expect(c.sent.some((s) => s.query.get('change') === 'retire' && s.query.get('kind') === 'code')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(tableRows()).toHaveLength(6));
  });
  it('[BH-std-common-041] 행 체크 · 머리 체크 — 연달아 눌러도 앞 응답의 rev로 차례로 보낸다', async () => {
    const { c } = open('tda', NEW, [{}]);
    await ready();
    fireEvent.click(ckOf(0));
    fireEvent.click(ckOf(2));
    await waitFor(() => expect($('#nv-picked')!.textContent).toBe('고른 항목 2 / 5'));
    expect(sentTo(c, 'PUT', '/picks').map((s) => [s.ifMatch, (s.body as { keys: string[] }).keys[0]])).toEqual([['2', 'add:word:탄소:CRBN'], ['3', 'add:term:고객요청명:CUST_REQ_NM']]);
    expect($<HTMLInputElement>('#ck-all')!.indeterminate).toBe(true);
    fireEvent.click($('#ck-all')!);
    await waitFor(() => expect($('#nv-picked')!.textContent).toBe('고른 항목 5 / 5'));
    await waitFor(() => expect($<HTMLInputElement>('#ck-all')!.checked).toBe(true));
    expect((sentTo(c, 'PUT', '/picks').at(-1)!.body as { all: unknown }).all).toEqual({});
  });
  it('고르기의 낡은 rev(409) — 다시 읽고 알린다', async () => {
    const { c } = open('tda', NEW, [{}], { set: (x) => { x.pick = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 바뀌었습니다. 다시 불러오세요' } }; } });
    await ready();
    await waitFor(() => expect(sentTo(c, 'GET', '/b1').length).toBeGreaterThan(0));
    const before = sentTo(c, 'GET', '/b1').length;
    fireEvent.click(ckOf(0));
    expect(await screen.findByText(/최신 내용을 다시 불러왔습니다/)).toBeTruthy();
    expect(sentTo(c, 'GET', '/b1').length).toBeGreaterThan(before);
    await waitFor(() => expect(ckOf(0).checked).toBe(true));
  });
  it('3만 행도 한 쪽(200행)만 그린다 — 다음 · 이전 쪽', async () => {
    open('tda', NEW, [{ counts: { ...batch().counts!, add: 30000, change: 0, retire: 0 } }], { set: (c) => { c.rows = Array.from({ length: 450 }, (_, i) => row({ n: i + 1, name: `단어${i + 1}`, key: `k${i + 1}` })); } });
    await ready();
    const top = () => tableRows()[0]!.textContent;
    expect(tableRows()).toHaveLength(200);
    fireEvent.click(screen.getByRole('button', { name: '다음 쪽' }));
    await waitFor(() => expect(top()).toContain('단어201'));
    fireEvent.click(screen.getByRole('button', { name: '다음 쪽' }));
    await waitFor(() => expect(tableRows()).toHaveLength(50));
    expect(screen.getByRole('button', { name: '다음 쪽' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '이전 쪽' }));
    await waitFor(() => expect(top()).toContain('단어201'));
  });
  it('[BH-std-common-042] 쓰이는 폐기 항목이 있으면 사용 중지 안내', async () => {
    open('tda', NEW, [{}]);
    await ready();
    expect(screen.getByText(/폐기 항목은 지우지 않고 사용 중지로 바꿉니다/)).toBeTruthy();
  });
  it('[BH-std-common-055] 충돌 검토 보고서(CSV) 내려받기', async () => {
    const { c } = open('tda', NEW, [{}]);
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: '충돌 검토 보고서(CSV)' }));
    expect(await screen.findByText('충돌 검토 보고서를 내려받았습니다 — 2건')).toBeTruthy();
    expect(sentTo(c, 'GET', '/conflicts')).toHaveLength(1);
  });
});

describe('3 신청하기', () => {
  it('[BH-std-common-043][BH-std-common-052][BH-std-common-045] 차수 · 사유 · 결재선 · 흐린 이유', async () => {
    open('tda', NEW, [{}]);
    await ready();
    const round = screen.getByLabelText('제정 차수 *') as HTMLInputElement;
    expect(round.value).toBe('9');
    const body = $('#st3-body')!;
    expect(body.textContent).toContain('반영되면 ‘9차(2026.05)’로 표기하고 지금 판은 적재 이력에 읽기 전용으로 보관합니다');
    expect(body.textContent).toContain('담기는 항목 4건');
    expect(body.textContent).toContain('공통표준 신청도 일반 사전 신청과 같은 결재선을 탑니다');
    const go = screen.getByRole('button', { name: '신청하기' });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe('신청 사유를 입력해야 올릴 수 있습니다');
    fireEvent.change(round, { target: { value: '8' } });
    expect(screen.getAllByText('제정 차수는 지금 차수(8차)보다 커야 합니다').length).toBeGreaterThan(0);
    fireEvent.change(round, { target: { value: '10' } });
    expect($('#st2-sub')!.textContent).toContain('→ 10차(2026.05)');
  });
  it('[BH-std-common-046] 사유가 비면 알림 + 사유 칸 포커스, 보내지 않는다', async () => {
    const { c } = open('tda', NEW, [{}]);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
    expect(await screen.findByText('신청 사유를 입력하세요')).toBeTruthy();
    expect(document.activeElement).toBe($('#nv-reason'));
    expect(sentTo(c, 'POST', '/submit')).toHaveLength(0);
  });
  const go = async () => {
    await ready();
    fireEvent.change($('#nv-reason')!, { target: { value: '개정 반영' } });
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
  };
  it('[BH-std-common-047] 신청 — 차수 · 사유를 보내고 결재함의 그 문서로', async () => {
    const { c } = open('tda', NEW, [{}]);
    await go();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('/approvals?'));
    expect(screen.getByTestId('location').textContent).toContain('REQ-2026-0031');
    expect(sentTo(c, 'POST', '/submit')[0]).toMatchObject({ ifMatch: '2', body: { round: 9, why: '개정 반영' } });
  });
  it('[BH-std-common-044] 서버 검사에서 막히면 막힌 항목 목록, 고르기를 바꾸면 사라진다', async () => {
    open('tda', NEW, [{}], { set: (c) => { c.submit = { status: 400, body: { code: 'VALIDATION_FORMAT', message: '신청하지 않았습니다. 값이 맞지 않습니다. 확인하세요', field: 'keys', detail: { reason: 'refs', n: 1, items: [{ key: 'k', name: '감축금액', msg: '도메인이 사전에 없음' }] } } }; } });
    await go();
    expect(await screen.findByText('검사에서 막힌 항목 1건')).toBeTruthy();
    expect($('#st3-body')!.textContent).toContain('감축금액 · 도메인이 사전에 없음');
    expect(screen.getByRole('button', { name: '신청하기' }).getAttribute('title')).toBe('검사에서 막힌 항목 1건이 있습니다');
    fireEvent.click(ckOf(0));
    await waitFor(() => expect(screen.queryByText('검사에서 막힌 항목 1건')).toBeNull());
  });
  it('[BH-std-common-048] 다른 신청이 잡은 항목', async () => {
    open('tda', NEW, [{}], { set: (c) => { c.submit = { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { items: ['탄소', '배출'] } } }; } });
    await go();
    expect(await screen.findByText('다른 신청에서 신청 중인 항목이 있어 올리지 못했습니다: 탄소, 배출')).toBeTruthy();
  });
  it.each([
    ['DICT_BATCH_CHANGED', undefined, /다시 올려야 합니다/],
    ['CONFLICT_STALE_REVISION', undefined, /최신 내용을 다시 불러왔습니다/],
    ['CONFLICT_STATE', { reason: 'open' }, /진행 중인 공통표준 신청이 있어/],
    ['CONFLICT_STATE', { reason: 'done' }, /이미 현재 판/],
  ])('신청 거절 %s %o — 다시 읽고 안내', async (code, detail, text) => {
    const { c } = open('tda', NEW, [{}], { set: (x) => { x.submit = { status: 409, body: { code, message: '하지 않았습니다. 바뀌었습니다. 다시 하세요', detail } }; } });
    await ready();
    const n = sentTo(c, 'GET', '/b1').length;
    await go();
    expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
    await waitFor(() => expect(sentTo(c, 'GET', '/b1').length).toBeGreaterThan(n));
  });
  it('낡은 비교(stale) — 신청이 흐려지고 다시 올리라고 알린다', async () => {
    open('tda', NEW, [{ stale: true }]);
    await ready();
    expect(screen.getByRole('button', { name: '신청하기' }).getAttribute('title')).toContain('다시 올려야 합니다');
  });
});

describe('수정 1 — 계정 바뀜 · 앞선 쓰기 실패 · 진행 중 신청', () => {
  /** 이 경로의 응답을 시험이 풀어 줄 때까지 붙잡는다 */
  const hold = (c: FakeCommon, method: string, end: string) => {
    let release = () => {};
    const gate = new Promise<void>((ok) => (release = ok));
    const inner = c.responder;
    c.responder = async (url, init) => {
      const r = await inner(url, init);
      if ((init.method ?? 'GET') === method && new URL(url, 'http://x').pathname.endsWith(end)) await gate;
      return r;
    };
    return () => release();
  };
  const boot = (batches: Array<Partial<CommonBatch>>, set: (c: FakeCommon) => () => void) => {
    const d = fakeDict(fakeAuth(meOf('tda')), [], []);
    const c = fakeCommon(d.responder, batches.map((b) => batch(b)));
    const release = set(c);
    return { ...renderApp(NEW, (u, i) => c.responder(u, i)), c, release };
  };
  it('[TP3604-01] 앞 묶음을 취소하는 사이 계정이 바뀌면 앞 계정의 파일을 올리지 않는다', async () => {
    const { c, release, queryClient } = boot([{}], (x) => hold(x, 'POST', '/b1/discard'));
    await ready();
    pickFile();
    await waitFor(() => expect(sentTo(c, 'POST', '/b1/discard')).toHaveLength(1));
    act(() => switchIdentity(queryClient));
    release();
    await new Promise((r) => setTimeout(r, 200));
    expect(sentTo(c, 'POST', '/common-batches')).toHaveLength(0);
  });
  it('[TP3604-01] 판 표기를 묻던 파일도 계정이 바뀌면 버린다', async () => {
    const { queryClient } = boot([], () => () => {});
    await firstOpen();
    pickFile('공통표준.xlsx');
    await screen.findByLabelText('판 표기 *');
    act(() => switchIdentity(queryClient));
    await waitFor(() => expect(screen.queryByLabelText('판 표기 *')).toBeNull());
  });
  it('[TP3604-01] 고르기를 기다리던 다음 고르기 · 신청도 보내지 않는다', async () => {
    const { c, release, queryClient } = boot([{}], (x) => hold(x, 'PUT', '/picks'));
    await ready();
    fireEvent.change($('#nv-reason')!, { target: { value: '개정' } });
    fireEvent.click(ckOf(0));
    fireEvent.click(ckOf(2));
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
    await waitFor(() => expect(sentTo(c, 'PUT', '/picks')).toHaveLength(1));
    act(() => switchIdentity(queryClient));
    release();
    await new Promise((r) => setTimeout(r, 200));
    expect(sentTo(c, 'PUT', '/picks')).toHaveLength(1);
    expect(sentTo(c, 'POST', '/submit')).toHaveLength(0);
  });
  it('[TP3604-02] 앞선 고르기가 실패하면 기다리던 신청을 보내지 않고, 다시 누르면 보낸다', async () => {
    const { c, release } = boot([{}], (x) => {
      x.pick = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 바뀌었습니다. 다시 불러오세요' } };
      return hold(x, 'PUT', '/picks');
    });
    await ready();
    fireEvent.change($('#nv-reason')!, { target: { value: '개정' } });
    fireEvent.click(ckOf(0));
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
    release();
    expect(await screen.findByText(/앞선 변경을 저장하지 못해 신청하지 않았습니다/)).toBeTruthy();
    expect(sentTo(c, 'POST', '/submit')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
    await waitFor(() => expect(sentTo(c, 'POST', '/submit')).toHaveLength(1));
  });
  it('[TP3604-R1-01] 같은 사람의 역할 · 범위만 바뀌어도 담아 둔 보완을 비우고 새 세션에서 보내지 않는다', async () => {
    const { c, queryClient } = open('tda', '/std-common?sel=C-S001');
    fireEvent.click(await screen.findByRole('button', { name: /코드값 보완 담기/ }));
    const d = within(await screen.findByRole('dialog'));
    fireEvent.change(d.getByRole('textbox'), { target: { value: '01 : 본인\n03 : 자녀' } });
    await d.findByText('검사 통과 — 새 판 반영에 담을 수 있습니다');
    fireEvent.click(d.getByRole('button', { name: '새 판 반영에 담기' }));
    await screen.findByText('보완 담음');
    act(() => switchIdentity(queryClient));
    await waitFor(() => expect(screen.queryByText('보완 담음')).toBeNull());
    fireEvent.click(await screen.findByRole('tab', { name: /새 판 반영/ }));
    await firstOpen();
    pickFile();
    await ready();
    await new Promise((r) => setTimeout(r, 200));
    expect(c.sent.some((s) => s.path.includes('/supplements/'))).toBe(false);
  });
  const STALE_PICK = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 바뀌었습니다. 다시 불러오세요' } };
  /** 고르기가 실패한 뒤의 다시 읽기(행 목록)를 붙잡는다 */
  const failThenHold = (x: FakeCommon) => {
    x.pick = STALE_PICK;
    const inner = x.responder;
    let gate: Promise<void> | null = null;
    let release = () => {};
    x.responder = async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      const r = await inner(url, init);
      if (p.endsWith('/picks')) gate = new Promise<void>((ok) => (release = ok));
      else if (gate && p.endsWith('/rows')) await gate;
      return r;
    };
    return () => release();
  };
  it('[TP3604-R1-01] 실패 뒤 다시 읽는 사이 정체가 바뀌면 앞 세션의 안내를 띄우지 않는다', async () => {
    const { c, release, queryClient } = boot([{}], failThenHold);
    await ready();
    fireEvent.click(ckOf(0));
    await waitFor(() => expect(sentTo(c, 'PUT', '/picks')).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 50));
    act(() => switchIdentity(queryClient));
    release();
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByText(/최신 내용을 다시 불러왔습니다/)).toBeNull();
  });
  it('[TP3604-R1-02] 고르기가 실패해 다시 읽는 동안 누른 신청은 보내지 않는다', async () => {
    const { c, release } = boot([{}], failThenHold);
    await ready();
    fireEvent.change($('#nv-reason')!, { target: { value: '개정' } });
    const rowsBefore = sentTo(c, 'GET', '/rows').length;
    fireEvent.click(ckOf(0));
    // 실패 응답을 받아 다시 읽기가 시작된 뒤
    await waitFor(() => expect(sentTo(c, 'GET', '/rows').length).toBeGreaterThan(rowsBefore));
    fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
    await new Promise((r) => setTimeout(r, 50));
    release();
    expect(await screen.findByText(/앞선 변경을 저장하지 못해 신청하지 않았습니다/)).toBeTruthy();
    expect(sentTo(c, 'POST', '/submit')).toHaveLength(0);
  });
  it('[TP3604-04] 열어 둔 동안 승인 → 반영 시작 · 완료를 알아채고, 끝나면 다시 읽지 않는다', async () => {
    const { c } = open('tda', NEW, [{ status: 'submitted', round: 9, doc: DOC }]);
    await waitFor(() => expect($('#nv-block')?.textContent).toContain('REQ-2026-0031'));
    Object.assign(c.batches[0]!, { doc: { ...DOC, step: 'final' }, apply: { state: 'running', done: 7, error: null, at: null } });
    await waitFor(() => expect($('#nv-block')!.textContent).toContain('반영 중 · 7건'), { timeout: 6000 });
    Object.assign(c.batches[0]!, { doc: { ...DOC, step: 'done' }, apply: DONE });
    await waitFor(() => expect($('#nv-block')!.textContent).toBe(''), { timeout: 6000 });
    const n = sentTo(c, 'GET', '/common-batches').length;
    await new Promise((r) => setTimeout(r, 3500));
    expect(sentTo(c, 'GET', '/common-batches')).toHaveLength(n);
  }, 25000);
  it('[TP3604-05] 볼 수 없는 신청(doc null) — 진행 중이 확실하면 번호 · 링크 없이 막는다', async () => {
    // F-1223 — 끝난 문서를 못 보는 사람(tmod)도 서버가 준 open으로 미리 안다
    for (const who of ['tda', 'tmod']) {
      open(who, NEW, [{ status: 'submitted', round: 9, doc: null, open: true, submittedAt: '2026-12-10T00:00:00.000Z' }]);
      // 권한을 먼저 본다(T-P4-010 수정 1 TP4010-02) — tmod는 경고 대신 조회 전용 안내, 고르기는 같은 이유로 흐림
      if (who === 'tda') await waitFor(() => expect($('#nv-block .banner.warning')?.textContent).toContain('진행 중인 공통표준 신청이 있습니다'));
      else await waitFor(() => expect($('#nv-block .banner.violet')).toBeTruthy());
      expect(screen.queryByRole('link', { name: '신청 보기' })).toBeNull();
      await waitFor(() => expect(screen.getByRole('button', { name: FIRST }).getAttribute('aria-disabled')).toBe('true'));
      expect(screen.getByRole('button', { name: FIRST }).getAttribute('title')).toBe('진행 중인 공통표준 신청이 있습니다 — 끝날 때까지 새 원본을 고를 수 없습니다.');
      cleanup();
    }
    open('tda', '/std-common?sel=C-S001', [{ status: 'submitted', round: 9, doc: null, open: true }]);
    await waitFor(() => expect(screen.getByRole('button', { name: /코드값 보완 담기/ }).getAttribute('aria-disabled')).toBe('true'));
    expect(screen.queryByRole('link', { name: '신청 보기' })).toBeNull();
  });
  it('[TP3604-05] 목록을 읽은 뒤 시작된 신청은 올릴 때 서버 409 open으로 — 안내에 번호 · 링크가 없다', async () => {
    const { c } = open('tmod', NEW, [{ status: 'submitted', round: 9, doc: null }], { set: (x) => { x.onUpload = { status: 409, body: { code: 'CONFLICT_STATE', message: '업로드하지 않았습니다. 진행 중인 신청이 있습니다. 확인하세요', detail: { reason: 'open', docId: 'REQ-2026-0031' } } }; } });
    await firstOpen();
    await waitFor(() => expect(sentTo(c, 'GET', '/common-batches').length).toBeGreaterThan(0));
    pickFile();
    expect(await screen.findByText('진행 중인 공통표준 신청이 있어 올릴 수 없습니다')).toBeTruthy();
    expect(document.body.textContent).not.toContain('REQ-2026-0031');
    expect(document.querySelector('a[href^="/approvals?doc="]')).toBeNull();
  });
  it('[TP3604-05] 판정 — 볼 수 없는 문서는 서버가 준 open으로만(F-1223), 볼 수 있으면 문서 단계로', () => {
    const old = batch({ id: 'o', status: 'submitted', submittedAt: '2026-12-01T00:00:00.000Z', open: false });
    const open = { ...old, id: 'p', open: true };
    expect(openRef([open])).toEqual({ doc: null, batch: open });
    expect(openRef([old])).toBeNull();
    expect(openRef([old, open])).toEqual({ doc: null, batch: open });
    expect(openRef([{ ...open, status: 'ready' as const }])).toBeNull();
    expect(openRef([{ ...old, doc: { ...DOC, step: 'rejected' as const } }])).toBeNull();
    expect(openRef([{ ...old, doc: DOC }])?.doc).toEqual(DOC);
  });
});

describe('코드값 보완', () => {
  const save = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /코드값 보완 담기/ }));
    const d = within(await screen.findByRole('dialog'));
    fireEvent.change(d.getByRole('textbox'), { target: { value: '01 : 본인\n03 : 자녀' } });
    await d.findByText('검사 통과 — 새 판 반영에 담을 수 있습니다');
    fireEvent.click(d.getByRole('button', { name: '새 판 반영에 담기' }));
  };
  it('[BH-std-common-024][BH-std-common-025][BH-std-common-035] 원본 전 — 화면이 들고 있다가 비교가 만들어지면 보낸다', async () => {
    const { c } = open('tda', '/std-common?sel=C-S001');
    await save();
    expect(await screen.findByText('‘가족관계’ 코드값 2개를 새 판 반영에 담았습니다 — 일반 바구니가 아니라 공통표준 신청으로 올라갑니다')).toBeTruthy();
    expect(screen.getByText('보완 담음')).toBeTruthy();
    expect(c.sent.some((s) => s.path.includes('/supplements/'))).toBe(false);
    fireEvent.click(screen.getAllByRole('button', { name: '새 판 반영 보기' })[0]!);
    expect((await screen.findByText(/행정표준코드 원본 보완/)).textContent).toContain('원본을 올리면 비교 결과에 함께 나오고 같은 신청으로 올라갑니다');
    pickFile();
    await ready();
    await waitFor(() => expect(sentTo(c, 'PUT', '/supplements/C-S001')).toHaveLength(1));
    const sent = sentTo(c, 'PUT', '/supplements/C-S001')[0]!.body as { values: Array<Record<string, unknown>> };
    expect(sent.values.map((v) => [v.value, v.meaning])).toEqual([['01', '본인'], ['03', '자녀']]);
    expect(Object.keys(sent.values[0]!).sort()).toEqual(['meaning', 'parentValue', 'sort', 'status', 'value']);
  });
  it('보내지 못하면 들고 있다가 [다시 보내기]', async () => {
    const { c } = open('tda', '/std-common?sel=C-S001', [{}], { set: (x) => { x.supplement = { status: 500 }; } });
    await save();
    fireEvent.click(await screen.findByRole('tab', { name: /새 판 반영/ }));
    const again = await screen.findByRole('button', { name: '다시 보내기' });
    expect(sentTo(c, 'PUT', '/supplements/C-S001')).toHaveLength(1);
    c.supplement = null;
    fireEvent.click(again);
    await waitFor(() => expect(sentTo(c, 'PUT', '/supplements/C-S001')).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: '다시 보내기' })).toBeNull());
  });
  it('[BH-std-common-016] 다른 항목만 실은 공통표준 신청이 열려 있어도 흐리게 + 그 신청으로 잇는다(F-1208)', async () => {
    open('tda', '/std-common?sel=C-S001', [{ status: 'submitted', round: 9, doc: DOC }]);
    await waitFor(() => expect(screen.getByRole('button', { name: /코드값 보완 담기/ }).getAttribute('aria-disabled')).toBe('true'));
    expect(screen.getAllByText('공통표준 신청 REQ-2026-0031가 결재 중이라 새로 담을 수 없습니다').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: '신청 보기' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0031');
  });
});

describe('적재 이력 · 이전 판 보기', () => {
  const E9 = { ...commonEdition({ ver: '2026.05', round: 9, loadedAt: '2026-12-10T00:00:00.000Z', current: true }), docId: 'REQ-2026-0031' } as CommonEdition;
  const E8 = commonEdition({ current: false });
  it('[BH-std-common-050][BH-std-common-053] 신청 행 · 지난 판 행 · 다음 판에서 바뀐 것', async () => {
    open('tda', '/std-common?tab=hist', [{ status: 'submitted', round: 9, submittedAt: '2026-12-09T00:00:00.000Z', doc: { ...DOC, step: 'done' }, apply: DONE }], { eds: [E9, E8] });
    await waitFor(() => expect($('#h-rows')?.textContent).toContain('새 판 신청'));
    const trs = [...document.querySelectorAll<HTMLElement>('#h-rows tr')];
    expect(trs).toHaveLength(2);
    const [a, b] = trs as [HTMLElement, HTMLElement];
    expect(a.textContent).toContain('9차(2026.05)');
    expect(a.textContent).toContain('반영됨');
    expect(within(a).getByRole('link', { name: 'REQ-2026-0031' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0031');
    expect(b.textContent).toContain('초기 적재');
    expect(within(b).getByRole('link', { name: '다음 판(2026.05)에서 바뀐 것' }).getAttribute('href')).toBe('/dict-history?per=all&q=REQ-2026-0031');
    expect($('#ed-card')!.textContent).toContain('이전 판 8차(2025.11)(적재 이력에 보관) · 반영 문서 REQ-2026-0031');
  });
  it('이전 판 보기 — 그 판의 항목을 읽기 전용으로, 다음 판과 비교', async () => {
    const { c } = open('tmod', '/std-common?tab=hist', [], { eds: [E9, E8], set: (x) => { x.items = [{ id: 'W-C0001', kind: 'word', name: '가격', abbr: 'PRC', retired: false, values: { eng: 'price' } }]; } });
    await waitFor(() => expect(document.querySelectorAll('#h-rows tr')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: '8차(2025.11) 항목 보기' }));
    const d = within(await screen.findByRole('dialog', { name: '공통표준 8차(2025.11) — 읽기 전용' }));
    expect(await d.findByText('가격')).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: '용어' }));
    await waitFor(() => expect(c.sent.some((s) => s.path === '/api/v1/common-editions/2025.11/items' && s.query.get('kind') === 'term')).toBe(true));
    fireEvent.click(d.getByRole('checkbox', { name: '이 차수에 새로 제정된 항목만' }));
    await waitFor(() => expect(c.sent.some((s) => s.query.get('enacted') === 'true')).toBe(true));
    fireEvent.change(d.getByRole('searchbox'), { target: { value: '가' } });
    await waitFor(() => expect(c.sent.some((s) => s.query.get('q') === '가')).toBe(true));
    fireEvent.click(d.getByRole('button', { name: '9차(2026.05)와 비교' }));
    expect(await d.findByText('신규 1 · 변경 0 · 폐기 0')).toBeTruthy();
    expect(d.getByText('탄소')).toBeTruthy();
    const q = c.sent.find((s) => s.path.endsWith('/compare'))!.query;
    expect([q.get('from'), q.get('to')]).toEqual(['2025.11', '2026.05']);
    fireEvent.click(d.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
