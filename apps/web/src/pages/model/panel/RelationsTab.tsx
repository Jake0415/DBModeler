// 엔터티 패널 ‘관계’ 탭(BH-model-299) — 이 엔터티의 관계마다 ‘<부모> → <자식> (종류)’, 누르면 그 관계 패널. 없으면 ‘관계 없음’
import type { EntitySnap } from '@neodb/model-doc';
import type { ModelCtx } from '../registry';
import { focusRel } from '../relations/flows';
import { relKindText } from '../relations/relOps';

export function RelationsTab({ ctx, entity }: { ctx: ModelCtx; entity: EntitySnap }) {
  const nm = (id: string) => ctx.items.entities.find((e) => e.id === id)?.name ?? id;
  const list = ctx.items.relations.filter((r) => r.from === entity.id || r.to === entity.id);
  if (!list.length) return <div className="caption muted" id="rel-none">관계 없음</div>;
  return (
    <ul className="ag-imp" id="rel-list">
      {list.map((r) => (
        <li key={r.id}>
          <a
            href="#"
            data-rel={r.id}
            onClick={(e) => {
              e.preventDefault();
              focusRel(ctx, r.id);
            }}
          >
            {nm(r.from)} → {nm(r.to)}
          </a>{' '}
          <span className="faint">({relKindText(r)})</span>
        </li>
      ))}
    </ul>
  );
}
