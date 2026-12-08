/**
 * 키보드 관계 만들기 — 엔터티 선택 후 R → ‘<부모> → 자식 고르기’(목업 childPicker 2964 ~ 2989).
 * 관계 종류 칩(1 비식별 · 2 식별 · 3 1:1 · ←→), 이름 거르기, 이 보기의 엔터티(자기 자신 = ‘(재귀)’). Esc = 닫고 부모 엔터티로 초점.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { ModelCtx } from '../registry';
import { focusNode, makeRel } from './flows';
import { REL_LABEL, type RelType } from './relOps';
import { setRel, useRel } from './relStore';

const RT: Array<[RelType, string, string]> = [
  ['nonid', '비식별', '1:N 비식별 — 자식 FK는 일반 속성'],
  ['id', '식별', '1:N 식별 — 자식 FK가 식별자에 들어감'],
  ['one', '1:1', '1:1 — 자식 FK에 UK'],
];

export function PickerOverlay({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  if (!st.picker) return null;
  return <ChildPicker key={st.picker} ctx={ctx} parent={st.picker} />;
}

function ChildPicker({ ctx, parent }: { ctx: ModelCtx; parent: string }) {
  const st = useRel();
  const rt: RelType = RT.some((x) => x[0] === st.relType) ? st.relType : 'nonid';
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inp = useRef<HTMLInputElement>(null);
  const p = ctx.items.entities.find((e) => e.id === parent);
  useEffect(() => {
    if (rt !== st.relType) setRel({ relType: rt });
    inp.current?.focus();
    // 한 번만
  }, []);
  if (!p) return null;
  const list = ctx.items.entities.filter((e) => !e.ref && e.name.includes(q.trim()));
  const at = Math.min(idx, Math.max(0, list.length - 1));
  const close = () => {
    setRel({ picker: null });
    focusNode(parent);
  };
  const pick = (id: string) => {
    setRel({ picker: null });
    makeRel(ctx, parent, id, id === parent ? 'nonid' : rt);
  };
  const setRT = (k: RelType) => setRel({ relType: k });
  const onKey = (ev: KeyboardEvent) => {
    ev.stopPropagation();
    if (ev.nativeEvent.isComposing) return;
    if (['1', '2', '3'].includes(ev.key) && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      return setRT(RT[Number(ev.key) - 1]![0]);
    }
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && (ev.target as HTMLElement).closest('.cp-rt')) {
      ev.preventDefault();
      const i = RT.findIndex((x) => x[0] === rt), j = (i + (ev.key === 'ArrowRight' ? 1 : RT.length - 1)) % RT.length;
      setRT(RT[j]![0]);
      return;
    }
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setIdx(Math.min(at + 1, list.length - 1));
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setIdx(Math.max(at - 1, 0));
    } else if (ev.key === 'Enter' && list[at]) {
      ev.preventDefault();
      pick(list[at]!.id);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      close();
    }
  };
  return (
    <div className="pop" role="dialog" aria-label="관계 만들기" id="cpick" style={{ left: 16, top: 52, width: 320 }} onKeyDown={onKey}>
      <b>{p.name} → 자식 고르기</b>
      <div className="cp-rt u-mt-8" role="radiogroup" aria-label="관계 종류 (1 · 2 · 3)">
        {RT.map(([k, l, t], i) => (
          <button
            key={k}
            type="button"
            className={`chip${k === rt ? ' on' : ''}`}
            role="radio"
            aria-checked={k === rt}
            data-cprt={k}
            title={t}
            tabIndex={k === rt ? 0 : -1}
            onClick={() => {
              setRT(k);
              inp.current?.focus();
            }}
          >
            <kbd>{i + 1}</kbd>
            {l}
          </button>
        ))}
      </div>
      <div className="caption muted u-mt-4">자기 자신을 고르면 재귀 · M:N · 배타는 도구 막대의 관계 ▾</div>
      <input
        ref={inp}
        className="input u-mt-8"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="cp-list"
        aria-autocomplete="list"
        aria-label="자식 엔터티 찾기"
        aria-activedescendant={list.length ? `cp-o${at}` : undefined}
        placeholder="이름으로 거르기"
        value={q}
        onChange={(ev) => {
          setQ(ev.target.value);
          setIdx(0);
        }}
      />
      <div className="vlist" id="cp-list" role="listbox" aria-label="자식 엔터티">
        {list.length ? (
          list.map((e, i) => (
            <div key={e.id} role="option" id={`cp-o${i}`} className={`ac-opt${i === at ? ' on' : ''}`} aria-selected={i === at} data-e={e.id} onClick={() => pick(e.id)}>
              {e.name}
              {e.id === parent && <span className="faint"> (재귀)</span>}
            </div>
          ))
        ) : (
          <div className="caption muted">맞는 엔터티가 없습니다</div>
        )}
      </div>
      <div className="flex">
        <button type="button" className="btn sm" data-no="" onClick={close}>
          취소 (Esc)
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        관계 종류 {REL_LABEL[rt]}
      </span>
    </div>
  );
}
