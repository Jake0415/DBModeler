// @vitest-environment jsdom
// T-P4-003c F-1344 — 공통표준 · 사전 화면의 실패 문구: 자리표시가 있는 domain code(error.validation.format {label})도
// 화면을 깨뜨리지 않는다(MessageParamError). 자리 값은 detail에서, 모자라면 서버 message(같은 문구 표로 만든 글)로.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, configure, screen } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict } from './dictServer';
import { formatMessage } from '@neodb/domain';
import { ListError, failText } from '../src/pages/dictionary/fail';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());

/** 오류 사전 문구의 첫 문장(동작)을 이 화면의 동작으로 바꾼 전체 문구 — 원인 · 다음 행동은 사전 그대로 */
const fromDict = (key: 'error.server.internal' | 'error.notFound', head = '불러오지 못했습니다') => {
  const text = formatMessage(key);
  return `${head}${text.slice(text.indexOf('. '))}`;
};
const FMT = { code: 'VALIDATION_FORMAT', message: '저장하지 않았습니다. 판 표기 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요', field: 'ver' } as const;

describe('[F-1344] failText — 자리표시가 있는 domain code', () => {
  it('detail에 자리 값이 없으면 서버 message의 뒷 문장으로(예외 없음)', () => {
    expect(failText(new ListError(400, FMT))).toBe('불러오지 못했습니다. 판 표기 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요');
  });
  it('detail에 자리 값(label)이 있으면 문구 표대로 채운다', () => {
    expect(failText(new ListError(400, { ...FMT, message: '', detail: { label: '제정 차수' } }), '고르지 못했습니다')).toBe('고르지 못했습니다. 제정 차수 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요');
  });
  it('자리 값도 서버 message도 없으면 일시적 오류 문구', () => {
    expect(failText(new ListError(400, { ...FMT, message: '' }))).toBe(fromDict('error.server.internal'));
    expect(fromDict('error.server.internal')).toBe('불러오지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
  });
  it('자리표시 없는 domain code는 그대로 문구 표(NOT_FOUND = 대상 없음 원인 · 새로고침 안내 — 일시적 오류와 다르다)', () => {
    expect(failText(new ListError(404, { code: 'NOT_FOUND', message: 'x' }))).toBe(fromDict('error.notFound'));
    expect(fromDict('error.notFound')).toBe('불러오지 못했습니다. 찾는 대상이 없습니다 — 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 목록을 새로고침하거나 홈에서 다시 시작하세요');
  });
});

describe('[F-1344] /std-common — 코드 목록이 VALIDATION_FORMAT으로 실패해도 화면이 열린다', () => {
  it('[F-1344] 행정표준코드 목록 400 → 화면 제목 · 실패 문구', async () => {
    const d = fakeDict(fakeAuth(meOf('tda')));
    const responder: Responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/dictionary/search' ? { status: 400, body: FMT } : d.responder(url, init);
    renderApp('/std-common', responder);
    expect(await screen.findByRole('heading', { level: 1, name: '공통표준 · 행정표준코드' })).toBeTruthy();
    expect(await screen.findByText(/판 표기 형식이 맞지 않습니다/)).toBeTruthy();
  });
});
