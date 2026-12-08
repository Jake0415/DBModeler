// @vitest-environment jsdom
// 직접 등록 표(<table id="grid">)와 모델 화면 표 보기 패널(<div id="grid">)의 id가 같다(목업 그대로).
// model.css의 표 보기 패널 규칙(숨김 · .open이면 보임)이 직접 등록 표를 숨기지 않는지 — T-P2-G6F04.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../src/styles/model.css'), 'utf8');

function mount(html: string): HTMLElement {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  document.body.innerHTML = html;
  return document.getElementById('grid')!;
}

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('model.css #grid 범위', () => {
  it('[BH-dict-grid-002][BH-dict-grid-042] 모델 화면 CSS가 읽혀 있어도 직접 등록 표(table#grid)는 보인다', () => {
    const el = mount('<table class="tbl grid" id="grid"><tbody id="gb"></tbody></table>');
    expect(getComputedStyle(el).display).not.toBe('none');
  });
  it('[BH-dict-grid-084] 모델 화면 표 보기 패널(div#grid)은 그대로 — 닫힘이면 숨김, .open이면 flex', () => {
    const closed = mount('<div id="grid"></div>');
    expect(getComputedStyle(closed).display).toBe('none');
    const open = mount('<div id="grid" class="open"></div>');
    expect(getComputedStyle(open).display).toBe('flex');
    expect(getComputedStyle(open).position).toBe('absolute');
  });
});
