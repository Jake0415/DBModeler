// @vitest-environment jsdom
// 모달 공용(TP109-02) — 배경 inert · Tab 초점 가둠
import { afterEach, describe, expect, it } from 'vitest';
import type { KeyboardEvent } from 'react';
import { inertOutside, trapTab } from '../src/shell/modal';

afterEach(() => {
  document.body.innerHTML = '';
});

const key = (k: string, shiftKey = false) => {
  let prevented = false;
  return { e: { key: k, shiftKey, preventDefault: () => (prevented = true) } as unknown as KeyboardEvent, prevented: () => prevented };
};

describe('inertOutside', () => {
  it('[TP109-02] 창 · 토스트와 그 조상만 남기고 옆 가지를 inert로, 풀면 붙인 것만 뗀다', () => {
    document.body.innerHTML = '<div id="app"><nav id="nav"></nav><main id="main"><div id="dlg"></div><p id="side"></p></main><div id="toasts"></div></div><aside id="pre" inert></aside><script></script>';
    const release = inertOutside([document.getElementById('dlg'), document.getElementById('toasts'), null]);
    const inert = (id: string) => document.getElementById(id)!.hasAttribute('inert');
    expect([inert('nav'), inert('side'), inert('main'), inert('app'), inert('dlg'), inert('toasts')]).toEqual([true, true, false, false, false, false]);
    expect(document.querySelector('script')!.hasAttribute('inert')).toBe(false);
    release();
    expect([inert('nav'), inert('side'), inert('pre')]).toEqual([false, false, true]);
  });
});

describe('trapTab', () => {
  it('[TP109-02] 끝에서 Tab → 처음, 처음에서 Shift+Tab → 끝, 가운데는 그대로, Tab 아닌 키 · 빈 상자는 처리 안 함', () => {
    document.body.innerHTML = '<button id="out">밖</button><div id="box"><button id="a">a</button><input id="b"><button id="c" disabled>c</button><button id="d">d</button></div><div id="empty"></div>';
    const box = document.getElementById('box');
    const el = (id: string) => document.getElementById(id)!;
    el('d').focus();
    let k = key('Tab');
    expect(trapTab(k.e, box)).toBe(true);
    expect(k.prevented()).toBe(true);
    expect(document.activeElement).toBe(el('a'));
    k = key('Tab', true);
    expect(trapTab(k.e, box)).toBe(true);
    expect(document.activeElement).toBe(el('d'));
    el('b').focus();
    k = key('Tab');
    expect(trapTab(k.e, box)).toBe(false);
    expect(k.prevented()).toBe(false);
    el('out').focus();
    expect(trapTab(key('Tab').e, box)).toBe(true);
    expect(document.activeElement).toBe(el('a'));
    el('out').focus();
    expect(trapTab(key('Tab', true).e, box)).toBe(true);
    expect(document.activeElement).toBe(el('d'));
    expect(trapTab(key('Enter').e, box)).toBe(false);
    expect(trapTab(key('Tab').e, el('empty'))).toBe(false);
    expect(trapTab(key('Tab').e, null)).toBe(false);
  });
});
