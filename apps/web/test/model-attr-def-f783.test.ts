// @vitest-environment jsdom
// T-P6-G6B2 수정 1 — F-783 PH-R04(TP6G6B2-01): 속성 상세 기본값 칸(#ag-def) 검사 실패 → 기존 값 복원 + aria-invalid="true" + 포커스를 돌려준다,
// 저장에 성공하면 aria-invalid를 푼다(목업 model.html 1097 · 1111).
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DefInput } from '../src/pages/model/panel/AttrTab';
import { normalizeDefault } from '../src/pages/model/modelRules';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** 화면과 같은 판정(normalizeDefault) — 실패면 null(토스트는 부르는 쪽), 성공이면 칸에 보일 값 */
const saverOf = (type: string, saved: string[]) => (raw: string) => {
  const r = normalizeDefault(raw, type);
  if (!r.ok) return null;
  saved.push(r.value);
  return r.value;
};

describe('F-783 PH-R04 기본값 칸 오류 표시', () => {
  it('F-783 숫자 타입에 숫자가 아닌 값 → 기존 값 복원 · aria-invalid="true" · 칸에 포커스가 돌아온다', () => {
    vi.useFakeTimers();
    const saved: string[] = [];
    render(createElement('div', null, createElement(DefInput, { saved: '0', save: saverOf('N', saved) }), createElement('button', { id: 'next' }, '다음')));
    const inp = document.querySelector<HTMLInputElement>('#ag-def')!;
    expect(inp.getAttribute('aria-invalid')).toBeNull();
    inp.focus();
    fireEvent.change(inp, { target: { value: 'abc' } });
    // Tab처럼 포커스가 다음 칸으로 옮겨 가며 blur
    act(() => document.querySelector<HTMLButtonElement>('#next')!.focus());
    expect(document.activeElement?.id).toBe('next');
    act(() => {
      vi.runAllTimers();
    });
    expect(inp.value).toBe('0');
    expect(inp.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(inp);
    expect(saved).toEqual([]);
  });

  it('F-783 오류 뒤 올바른 값을 저장하면 aria-invalid를 푼다(목업 1111)', () => {
    vi.useFakeTimers();
    const saved: string[] = [];
    render(createElement(DefInput, { saved: '', save: saverOf('N', saved) }));
    const inp = document.querySelector<HTMLInputElement>('#ag-def')!;
    fireEvent.change(inp, { target: { value: 'x1' } });
    fireEvent.blur(inp);
    act(() => {
      vi.runAllTimers();
    });
    expect(inp.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(inp, { target: { value: '12' } });
    fireEvent.blur(inp);
    expect(inp.getAttribute('aria-invalid')).toBeNull();
    expect(inp.value).toBe('12');
    expect(saved).toEqual(['12']);
  });

  it('F-783 Esc는 저장하지 않고 기존 값으로 되돌린다 · Enter는 저장', () => {
    const saved: string[] = [];
    render(createElement(DefInput, { saved: '5', save: saverOf('N', saved) }));
    const inp = document.querySelector<HTMLInputElement>('#ag-def')!;
    inp.focus();
    fireEvent.change(inp, { target: { value: '9' } });
    fireEvent.keyDown(inp, { key: 'Escape' });
    expect(inp.value).toBe('5');
    expect(saved).toEqual([]);
    inp.focus();
    fireEvent.change(inp, { target: { value: '7' } });
    fireEvent.keyDown(inp, { key: 'Enter' });
    expect(saved).toEqual(['7']);
  });
});
