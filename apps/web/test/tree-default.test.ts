// @vitest-environment jsdom
// 모델 트리 기본 접힘 — 저장된 사용자 선택이 우선, 없으면
//  · 홈: model.edit를 못 하는 사용자는 접어서 시작(목업 home.html 63줄 E8) — 판정은 canUser(역할 이름 비교 없음)
//  · 모델 화면: 1920보다 좁으면 접어서 시작, 주소에 tree= 가 있으면 펼침(목업 app.js 3550 · 3551)
// 수정 1: UX-1 · TP107-04(F-149)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { defaultTreeMin, viewportWidth } from '../src/shell/treeMin';
import { renderApp } from './render';
import { meOf } from './fixtures';

const meResponder = (id: string) => (url: string) => (url.endsWith('/api/v1/auth/me') ? { status: 200, body: meOf(id) } : { status: 404 });
const realWidth = window.innerWidth;
const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });

async function treeMinOn(path: string, id: string): Promise<boolean> {
  const { container } = renderApp(path, meResponder(id));
  await screen.findByRole('navigation', { name: '모델 트리' });
  const min = container.querySelector('#app')!.classList.contains('treemin');
  cleanup();
  return min;
}

beforeEach(() => {
  localStorage.clear();
  setWidth(1920);
});
afterEach(() => {
  cleanup();
  setWidth(realWidth);
});

describe('기본 접힘 함수 defaultTreeMin', () => {
  it('홈: model.edit가 없으면 접힘, 있으면 펼침 — 폭과 무관', () => {
    expect(defaultTreeMin({ mockup: 'home.html', canEditModel: false, treeParam: false, width: 1920 })).toBe(true);
    expect(defaultTreeMin({ mockup: 'home.html', canEditModel: true, treeParam: false, width: 1600 })).toBe(false);
  });

  it('모델 화면: 1920보다 좁으면 접힘 · tree= 가 있으면 펼침 · 1920이면 펼침', () => {
    expect(defaultTreeMin({ mockup: 'model.html', canEditModel: true, treeParam: false, width: 1600 })).toBe(true);
    expect(defaultTreeMin({ mockup: 'model.html', canEditModel: true, treeParam: false, width: 1919 })).toBe(true);
    expect(defaultTreeMin({ mockup: 'model.html', canEditModel: true, treeParam: true, width: 1600 })).toBe(false);
    expect(defaultTreeMin({ mockup: 'model.html', canEditModel: false, treeParam: false, width: 1920 })).toBe(false);
  });

  it('시스템 홈은 기본 접힘 규칙이 없다', () => {
    expect(defaultTreeMin({ mockup: 'system.html', canEditModel: false, treeParam: false, width: 1600 })).toBe(false);
  });

  it('화면 폭 = 창 폭과 문서 폭 중 작은 값(문서 폭을 모르면 창 폭)', () => {
    setWidth(1600);
    expect(viewportWidth()).toBe(1600);
  });
});

describe('홈 — 역할별 기본 접힘(UX-1)', () => {
  it('저장된 선택이 없으면 model.edit 없는 Admin · DA · 기관 담당자 · 감리는 접어서, 모델러 · 업무 담당자 · 겸임은 펼쳐서 시작', async () => {
    const got: Record<string, boolean> = {};
    for (const id of ['tadm', 'tda', 'town', 'taud', 'tmod', 'tbiz', 'tmulti']) got[id] = await treeMinOn('/', id);
    expect(got).toEqual({ tadm: true, tda: true, town: true, taud: true, tmod: false, tbiz: false, tmulti: false });
  });

  it('저장된 선택이 우선 — Admin이 펼쳐 둔 것(0)은 펼친 채, 모델러가 접어 둔 것(1)은 접은 채', async () => {
    localStorage.setItem('neodb-tree-min-tadm', '0');
    localStorage.setItem('neodb-tree-min-tmod', '1');
    expect(await treeMinOn('/', 'tadm')).toBe(false);
    expect(await treeMinOn('/', 'tmod')).toBe(true);
  });

  it('기본 접힘은 저장하지 않는다 — [»]로 펼치면 그때 사용자 선택(0)을 저장', async () => {
    renderApp('/', meResponder('tadm'));
    const exp = await screen.findByRole('button', { name: '왼쪽 칸 펼치기 (Ctrl+B)' });
    expect(localStorage.getItem('neodb-tree-min-tadm')).toBeNull();
    exp.click();
    expect(localStorage.getItem('neodb-tree-min-tadm')).toBe('0');
  });
});

describe('모델 화면 — 화면 폭별 기본 접힘(TP107-04 · F-149)', () => {
  it('저장된 선택이 없으면 1600에서 접어서, 1920에서 펼쳐서 시작', async () => {
    setWidth(1600);
    expect(await treeMinOn('/model', 'tmod')).toBe(true);
    setWidth(1920);
    expect(await treeMinOn('/model', 'tmod')).toBe(false);
  });

  it('1600이라도 주소에 tree= 가 있거나 저장된 선택(0)이 있으면 펼친 채', async () => {
    setWidth(1600);
    expect(await treeMinOn('/model?tree=1', 'tmod')).toBe(false);
    localStorage.setItem('neodb-tree-min-tmod', '0');
    expect(await treeMinOn('/model', 'tmod')).toBe(false);
  });

  it('1600의 시스템 홈은 접지 않는다(모델 화면만)', async () => {
    setWidth(1600);
    expect(await treeMinOn('/system', 'tmod')).toBe(false);
  });
});
