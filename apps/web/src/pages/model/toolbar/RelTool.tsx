/**
 * 도구 막대(406c) — 관계 버튼 + 종류 메뉴(#relmenu — 목업 77 ~ 86줄) · 논리/물리/통합(#lp 90줄) · [시스템 전체](93줄).
 * 관계 도구는 편집 도구(역할 없음 = 숨김 · 지금 못 함 = 흐리게 + 이유 — 406 EditButton). 배타 관계 묶기(model-doc xg — T-P2-G6F01)는 메뉴 맨 아래.
 */
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { EditButton } from '../ext/builtin';
import type { ModelCtx } from '../registry';
import { enterMode, startXor } from '../relations/flows';
import { REL_LABEL, type RelType } from '../relations/relOps';
import { setRel, useRel } from '../relations/relStore';
import { usePhysCtx } from '../phys/usePhys';
import type { Mode } from '../phys/physView';

const KINDS: Array<[RelType, string]> = [
  ['nonid', '점선'],
  ['id', '실선'],
  ['one', '비식별 · 점선'],
  ['mn', '해소 필요'],
];
export const PARENT_HINT = '부모 엔터티를 클릭하세요 · Esc 취소';
export const CHILD_HINT = '자식 엔터티를 클릭하세요 · 같은 엔터티를 누르면 재귀 관계 · Esc 취소';

/** 관계 도구 켜기 + 종류 메뉴 열기(089) */
export function startRelTool(ctx: ModelCtx) {
  if (!ctx.actions.guard()) return;
  ctx.actions.setTool('rel');
  setRel({ menu: true, parent: null, xor: null });
  ctx.actions.setHint(PARENT_HINT);
}

export function RelToolButton({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  const wrap = useRef<HTMLSpanElement>(null);
  // 메뉴가 열리면 고른 종류로 초점(키보드로 고르기 — TP2406c-08)
  useEffect(() => {
    if (st.menu) wrap.current?.querySelector<HTMLElement>('#relmenu [aria-checked="true"]')?.focus();
  }, [st.menu]);
  useEffect(() => {
    if (!st.menu) return;
    const f = (ev: MouseEvent) => {
      if (!wrap.current?.contains(ev.target as Node)) setRel({ menu: false });
    };
    document.addEventListener('click', f);
    return () => document.removeEventListener('click', f);
  }, [st.menu]);
  if (st.sys) return null;
  const on = ctx.tool === 'rel';
  const back = () => wrap.current?.querySelector<HTMLElement>('#relbtn')?.focus();
  const pick = (k: RelType) => {
    setRel({ relType: k, menu: false, xor: null });
    if (st.xor) ctx.actions.setHint(PARENT_HINT);
    back();
  };
  const onMenuKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    const items = [...ev.currentTarget.querySelectorAll<HTMLElement>('[data-rt]')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (j: number) => items[(j + items.length) % items.length]?.focus();
    if (ev.key === 'ArrowDown') go(i + 1);
    else if (ev.key === 'ArrowUp') go(i - 1);
    else if (ev.key === 'Home') go(0);
    else if (ev.key === 'End') go(items.length - 1);
    else if ((ev.key === 'Enter' || ev.key === ' ') && i >= 0) {
      if (items[i]!.dataset.rt === 'xor') startXor(ctx);
      else pick(items[i]!.dataset.rt as RelType);
    }
    else if (ev.key === 'Escape') {
      setRel({ menu: false });
      back();
    } else if (ev.key === 'Tab') {
      setRel({ menu: false });
      return;
    } else return; // 메뉴가 다루지 않는 키(Alt+1/2/3 등)는 문서 리스너로 그대로(TP2406c-08)
    ev.stopPropagation();
    ev.preventDefault();
  };
  return (
    <span className="u-rel" ref={wrap}>
      <EditButton
        ctx={ctx}
        id="relbtn"
        title="관계 (R)"
        on={on}
        onClick={() => {
          if (!on) return startRelTool(ctx);
          setRel({ menu: !st.menu });
        }}
      >
        <span id="reltype">{REL_LABEL[st.relType]}</span> ▾ <kbd>R</kbd>
      </EditButton>
      {st.menu && ctx.access.state === 'show' && (
        <div className="menu open" id="relmenu" role="menu" aria-label="관계 종류" onKeyDown={onMenuKey}>
          {KINDS.map(([k, t]) => (
            <div
              key={k}
              role="menuitemradio"
              aria-checked={st.relType === k}
              tabIndex={-1}
              className={`mi${st.relType === k ? ' on' : ''}`}
              data-rt={k}
              onClick={() => pick(k)}
            >
              {REL_LABEL[k]} <span className="faint">{t}</span>
            </div>
          ))}
          {/* 배타 관계 묶기(목업 85줄 · 2132줄 — model-doc RelationSnap.xg, BH-model-092) */}
          <div role="menuitem" tabIndex={-1} className={`mi${st.xor ? ' on' : ''}`} data-rt="xor" onClick={() => startXor(ctx)}>
            배타 관계 묶기 <span className="faint">관계선 2개</span>
          </div>
        </div>
      )}
    </span>
  );
}

const MODES: Array<[Mode, string, string]> = [
  ['L', '논리', '논리 (Alt+1)'],
  ['P', '물리', '물리 (Alt+2)'],
  ['A', '통합', '논리 · 물리 통합 (Alt+3)'],
];
export function ModeSeg({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  const pc = usePhysCtx(ctx);
  return (
    <span className="seg tseg" id="lp" role="group" aria-label="논리 · 물리 · 통합">
      {MODES.map(([m, l, t]) => (
        <button key={m} type="button" className={ctx.layout === m ? 'on' : ''} data-v={m} aria-pressed={ctx.layout === m} title={t} disabled={st.sys || (m !== 'L' && pc.ready === false)} onClick={() => enterMode(ctx, m, pc)}>
          {l}
        </button>
      ))}
    </span>
  );
}

export function SysButton({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  return (
    <button
      type="button"
      className={`tb${st.sys ? ' on' : ''}`}
      id="b-sys"
      aria-pressed={st.sys}
      onClick={() => {
        setRel({ sys: !st.sys, menu: false, parent: null, picker: null });
        if (!st.sys) {
          ctx.actions.setTool('select');
          ctx.actions.select(null);
          // 표 보기도 푼다(목업 2705 closeGrid — 숨은 단추를 코드가 누르는 경로: 참조 가져오기 · ?sys=1, BH-model-108)
          if (ctx.g.grid) ctx.g.closeGrid();
        }
      }}
    >
      시스템 전체
    </button>
  );
}
