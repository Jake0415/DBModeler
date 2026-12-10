// @vitest-environment jsdom
// F-604(TP2504-09): 표준 맞추기 일괄 막대(.sbulk) · 현재값/제안값 두 줄(.cv) · 더 보기 메뉴(.sd-more) 제품 스타일 — 목업 standardize.html <style> 12 ~ 20줄
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../../src/pages/standardize/standardize.css'), 'utf8');

function mount(html: string): void {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  document.body.innerHTML = html;
}
const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('standardize.css — 목업 12 ~ 20줄', () => {
  it('[F-604] 현재 → 제안 한 칸 두 줄(.cv): 세로 두 줄 · 윗줄 취소선 흐림 · 아랫줄 진하게', () => {
    mount('<span class="cv" id="c"><s id="s">OLD</s><b id="b">NEW</b></span>');
    expect(cs('#c').display).toBe('flex');
    expect(cs('#c').flexDirection).toBe('column');
    expect(cs('#c').lineHeight).toBe('18px');
    expect(css).toContain('.cv s { color:var(--fg-3); }');
    expect(cs('#b').fontWeight).toBe('600');
  });
  it('[F-604] 일괄 막대(.sbulk): 가로 배치 · 위 경계선 · 회색 바탕 · hidden이면 숨김', () => {
    mount('<div class="sbulk" id="a"><span class="mline" id="m"></span></div><div class="sbulk" id="h" hidden></div>');
    expect(cs('#a').display).toBe('flex');
    expect(cs('#a').alignItems).toBe('center');
    expect(cs('#a').gap).toBe('8px');
    expect(cs('#a').padding).toBe('8px 16px');
    expect(css).toContain('padding:8px 16px; background:var(--surface-2); border-top:1px solid var(--border);');
    expect(cs('#m').margin).toBe('0px 0px 0px 8px');
    expect(cs('#h').display).toBe('none');
  });
  it('[F-604] 더 보기 메뉴(.sd-more): 폭 200 · 막대 위로 펼침(bottom 36px) · 적용 창 폭 620', () => {
    mount('<div class="menu sd-more" id="mm"></div><div id="mo-apply"><div class="modal" id="md"></div></div>');
    expect(cs('#mm').width).toBe('200px');
    expect(cs('#mm').top).toBe('auto');
    expect(cs('#mm').bottom).toBe('36px');
    expect(cs('#md').width).toBe('620px');
  });
});
