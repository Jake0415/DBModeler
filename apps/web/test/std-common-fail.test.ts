// @vitest-environment jsdom
// T-P4-003c F-1344 — 공통표준 · 사전 화면의 실패 문구: 자리표시가 있는 domain code(error.validation.format {label})도
// 화면을 깨뜨리지 않는다(MessageParamError). 자리 값은 detail에서, 모자라면 서버 message(같은 문구 표로 만든 글)로.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, configure, screen } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict } from './dictServer';
import { ListError, failText } from '../src/pages/dictionary/fail';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());

const FMT = { code: 'VALIDATION_FORMAT', message: '저장하지 않았습니다. 판 표기 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요', field: 'ver' } as const;

describe('[F-1344] failText — 자리표시가 있는 domain code', () => {
  it('detail에 자리 값이 없으면 서버 message의 뒷 문장으로(예외 없음)', () => {
    expect(failText(new ListError(400, FMT))).toBe('불러오지 못했습니다. 판 표기 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요');
  });
  it('detail에 자리 값(label)이 있으면 문구 표대로 채운다', () => {
    expect(failText(new ListError(400, { ...FMT, message: '', detail: { label: '제정 차수' } }), '고르지 못했습니다')).toBe('고르지 못했습니다. 제정 차수 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요');
  });
  it('자리 값도 서버 message도 없으면 일시적 오류 문구', () => {
    expect(failText(new ListError(400, { ...FMT, message: '' }))).toMatch(/^불러오지 못했습니다\. /);
  });
  it('자리표시 없는 domain code는 그대로 문구 표', () => {
    expect(failText(new ListError(404, { code: 'NOT_FOUND', message: 'x' }))).toMatch(/^불러오지 못했습니다\. /);
  });
});

describe('[F-1344][SC-18] /std-common — 코드 목록이 VALIDATION_FORMAT으로 실패해도 화면이 열린다', () => {
  it('[F-1344][SC-18] 행정표준코드 목록 400 → 화면 제목 · 실패 문구', async () => {
    const d = fakeDict(fakeAuth(meOf('tda')));
    const responder: Responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/dictionary/search' ? { status: 400, body: FMT } : d.responder(url, init);
    renderApp('/std-common', responder);
    expect(await screen.findByRole('heading', { level: 1, name: '공통표준 · 행정표준코드' })).toBeTruthy();
    expect(await screen.findByText(/판 표기 형식이 맞지 않습니다/)).toBeTruthy();
  });
});
