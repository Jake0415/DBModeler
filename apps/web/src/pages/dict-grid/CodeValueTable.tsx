/**
 * 직접 등록 — 코드값 표(T-P3-903 — 목업 dict-grid.html 128 ~ 132 · 753 ~ 819). 코드 탭에서 고른 코드 행의 값을 쓴다.
 * 값은 부르는 쪽(DictGridPage)의 행이 들고 있다 — 여기서는 새 목록을 onChange로 준다.
 */
import { useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import type { CheckDictEntry } from '@neodb/domain';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { VAL_COLS, filledCount, pasteVals, specOfDom, vFilled, valProbs, vblank, type ValField, type ValRow } from './codeValues';

export interface CodeValueTableProps {
  /** 고른 코드 행의 값 — 코드 행이 없으면 null */
  vals: readonly ValRow[] | null;
  name: string;
  /** 도메인 이름 또는 ‘자체 규격 …’ */
  dom: string;
  /** 사전 항목 — 도메인의 타입 · 길이 · 허용값(없으면 도메인 이름으로 본다) */
  dict?: readonly CheckDictEntry[];
  /** 서버가 지금 값을 통과시켰다 — 규격(길이 · 허용값)을 화면에서 다시 막지 않는다 */
  passed?: boolean;
  /** 담김 · 조회 전용 · 판정 대기 — 칸을 잠근다 */
  lock: boolean;
  /** 고치기 행에서 값이 바뀌었다 */
  edited: boolean;
  onChange: (vals: ValRow[]) => void;
}

export function CodeValueTable({ vals, name, dom, dict, passed, lock, edited, onChange }: CodeValueTableProps) {
  const toast = useToast();
  const vb = useRef<HTMLTableSectionElement>(null);
  const anchor = useRef<{ r: number; c: number } | null>(null);
  /** 그린 뒤 포커스할 칸 */
  const want = useRef<{ r: number; c: number } | null>(null);
  const focusAt = (r: number, c: number) => {
    const el = vb.current?.querySelector<HTMLInputElement>(`.gi[data-r="${r}"][data-c="${c}"]`);
    if (!el || el.disabled) return;
    el.focus();
    el.select?.();
  };
  useLayoutEffect(() => {
    const w = want.current;
    want.current = null;
    if (w) focusAt(w.r, w.c);
  });

  const L = vals ?? [];
  const put = (next: ValRow[], r: number, c: number) => {
    want.current = { r, c };
    onChange(next);
  };
  const set = (i: number, f: ValField, x: string) => onChange(L.map((r, j) => (j === i ? { ...r, [f]: x } : r)));
  const add = (at: number, c: number) => put([...L.slice(0, at), vblank(), ...L.slice(at)], at, c);
  const del = (i: number) => {
    const next = L.filter((_, j) => j !== i);
    onChange(next.length ? next : [vblank()]);
  };

  const onKey = (e: KeyboardEvent<HTMLTableSectionElement>) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (!el.classList.contains('gi') || e.nativeEvent.isComposing || e.keyCode === 229) return;
    const i = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    if (el.tagName === 'SELECT' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const o = [...(el as HTMLSelectElement).options].find((x) => x.value === e.key.toUpperCase());
      if (o) {
        e.preventDefault();
        set(i, 'st', o.value);
      }
      return;
    }
    if (e.key === 'Tab') {
      if (anchor.current?.r !== i) anchor.current = { r: i, c };
      const all = [...(vb.current?.querySelectorAll<HTMLInputElement>('.gi') ?? [])].filter((x) => !x.disabled);
      const to = all[all.indexOf(el as HTMLInputElement) + (e.shiftKey ? -1 : 1)];
      if (to) {
        e.preventDefault();
        to.focus();
        to.select?.();
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const tc = anchor.current?.r === i ? anchor.current.c : c;
      anchor.current = null;
      if (e.ctrlKey || e.metaKey) {
        if (!lock) add(i + 1, 0);
      } else if (i + 1 < L.length) focusAt(i + 1, tc);
      else if (!lock) add(i + 1, tc);
      return;
    }
    if (e.key === 'Delete' && !lock && L.length > 1 && !vFilled(L[i]!) && (el.tagName === 'SELECT' || !el.value)) {
      e.preventDefault();
      put(L.filter((_, j) => j !== i), Math.min(i, L.length - 2), c);
    }
  };
  const onPaste = (e: ClipboardEvent<HTMLTableSectionElement>) => {
    const el = e.target as HTMLElement;
    if (!el.classList.contains('gi') || lock) return;
    const body = (e.clipboardData.getData('text/plain') || e.clipboardData.getData('text') || '').replace(/\r/g, '').replace(/\n+$/, '');
    if (!/[\t\n]/.test(body)) return;
    e.preventDefault();
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    const p = pasteVals(L, r, c, body);
    put(p.vals, r, c);
    toast(`코드값 ${p.n}행을 붙여 넣었습니다 — 길이 · 중복을 바로 검사했습니다`, 'info');
  };

  const probs = valProbs(L, dom, dict, passed);
  const n = filledCount(L);
  const len = dom ? (specOfDom(dom, dict)?.length ?? null) : null;
  const title = vals ? `코드값 — ${name.trim() || '(코드명 없음)'} · ${dom ? `${/^자체 규격/.test(dom) ? '' : '도메인 '}${dom}${len ? ` (길이 ${len})` : ''}` : '도메인 미지정'}` : '코드값';

  return (
    <div className="vpane" id="vpane">
      <div className="vhead">
        <span className="u-fw-600" id="v-title">
          {title}
        </span>
        {vals && lock ? null : (
          <button type="button" className="btn sm" id="b-vadd" disabled={!vals} onClick={() => add(L.length, 0)}>
            <Icon name="plus" size={14} />값 추가
          </button>
        )}
        <span className="caption muted">Tab · Enter · Ctrl+Enter · 빈 행 Delete는 위 표와 같습니다 · "01⇥문서" 줄을 복사해 붙여 넣으면 그 칸부터 채웁니다 · 앞자리 0은 그대로 보존</span>
      </div>
      <div className="vscroll">
        <table className="tbl grid" id="vgrid">
          <thead>
            <tr>
              <th className="c-no">#</th>
              {VAL_COLS.map((c) => (
                <th key={c.f}>{c.l}</th>
              ))}
              <th>
                <span className="sr-only">행 작업</span>
              </th>
            </tr>
          </thead>
          <tbody id="vb" ref={vb} onKeyDown={onKey} onPaste={onPaste} onMouseDown={() => (anchor.current = null)}>
            {vals ? (
              L.map((x, i) => {
                const ps = probs.get(x.rid) ?? [];
                return (
                  <tr key={x.rid} className={`gr${lock ? ' locked' : ''}`} data-vr={i}>
                    <td className="c-no">{i + 1}</td>
                    {VAL_COLS.map((c, ci) => {
                      const mine = ps.filter((p) => p.f === c.f);
                      const bl = mine.some((p) => p.lvl === 'block');
                      const common = { className: c.mono ? 'gi mono' : 'gi', 'data-r': i, 'data-c': ci, 'aria-label': `코드값 ${c.l} ${i + 1}행`, 'aria-invalid': bl, disabled: lock, value: x[c.f] };
                      return (
                        <td key={c.f} className={`cc w-${c.w}${bl ? ' er' : mine.length ? ' wn' : ''}`} data-c={ci} title={mine.map((p) => p.msg).join('\n') || undefined}>
                          {c.f === 'st' ? (
                            <select {...common} onChange={(e) => set(i, 'st', e.target.value)}>
                              <option value="Y">Y</option>
                              <option value="N">N</option>
                            </select>
                          ) : (
                            <input {...common} placeholder={c.f === 'v' ? '01' : undefined} autoComplete="off" spellCheck={false} onChange={(e) => set(i, c.f, e.target.value)} />
                          )}
                        </td>
                      );
                    })}
                    <td className="c-act">
                      {lock ? null : (
                        <button type="button" className="btn sm ghost u-w-28 u-p-0 u-jc-c" data-vdel={i} aria-label={`값 ${i + 1}행 삭제`} title="값 행 삭제" onClick={() => del(i)}>
                          <Icon name="x" size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr className="er">
                <td colSpan={6}>위 표에서 코드 행을 고르면 그 코드의 값을 여기서 씁니다</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="vmsg" id="vmsg" role="status" aria-live="polite">
        {!vals ? null : probs.size ? (
          L.flatMap((x, i) =>
            (probs.get(x.rid) ?? []).map((p, j) => (
              <span key={`${x.rid}${j}`} className={`msg ${p.lvl === 'block' ? 'er' : 'wn'}`}>
                <span className="ml">
                  {i + 1}행 {VAL_COLS.find((c) => c.f === p.f)!.l}
                </span>
                {p.msg}
              </span>
            )),
          )
        ) : (
          <span className="caption muted">
            {n ? `값 ${n}개 · 길이 · 중복 · 이름 정상` : '값을 쓰거나 "01⇥문서" 줄을 붙여 넣으세요'}
            {edited ? ' · 바뀐 값은 코드값 변경(전후 목록)으로 신청됩니다' : ''}
          </span>
        )}
      </div>
    </div>
  );
}
