/**
 * 406g 도구 막대 등록 — [다이어그램 | 표](목업 89줄 #vw · BH-model-098) · 다이어그램 보기 고르기(95줄 #viewsel · BH-model-114 · 115).
 * ‘＋ 새 보기…’는 편집할 수 있을 때만(역할 없음 · 지금 못 함 = 숨김 — 목업 canEdit()).
 */
import { registerToolbar, type ModelCtx } from '../registry';

const NEW = '__new';

function ViewSelect({ ctx }: { ctx: ModelCtx }) {
  const g = ctx.g;
  return (
    <label className="vsel" title="다이어그램 보기 — 같은 영역을 목적별로 나눠 그린 그림">
      <select
        id="viewsel"
        aria-label="다이어그램 보기"
        value={ctx.viewId}
        onChange={(ev) => {
          const v = ev.target.value;
          if (v === NEW) return g.ask({ kind: 'new' });
          g.setView(v);
        }}
      >
        {g.views.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name} · {v.count}
          </option>
        ))}
        {ctx.access.state === 'show' && <option value={NEW}>＋ 새 보기…</option>}
      </select>
    </label>
  );
}

export function registerViews(): void {
  registerToolbar({
    id: 'vw',
    order: 50,
    render: (ctx) => (
      <span className="seg tseg" id="vw" role="group" aria-label="보기">
        <button type="button" className={ctx.g.grid ? undefined : 'on'} data-v="erd" aria-pressed={!ctx.g.grid} onClick={() => ctx.g.closeGrid()}>
          다이어그램
        </button>
        <button type="button" className={ctx.g.grid ? 'on' : undefined} data-v="grid" id="b-grid" aria-pressed={ctx.g.grid} title="표 보기 · 일괄편집 · 찾기/바꾸기 (Ctrl+F)" onClick={() => ctx.g.openGrid()}>
          표
        </button>
      </span>
    ),
  });
  registerToolbar({ id: 'sep-v', order: 79, render: () => <span className="sep" /> });
  registerToolbar({ id: 'viewsel', order: 80, render: (ctx) => <ViewSelect ctx={ctx} /> });
}
