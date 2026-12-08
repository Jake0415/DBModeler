// 엔터티 패널 ‘제약 · 인덱스’ 탭(물리 · 통합 — BH-model-291 · 292 · PH-R03) — 이름은 namesFor(명명 템플릿). 직접 추가 인덱스 · UK 추가는 계약에 칸이 없어 두지 않는다
import type { EntitySnap } from '@neodb/model-doc';
import type { ModelCtx } from '../registry';
import { consOf } from '../phys/physView';
import { usePhysCtx } from '../phys/usePhys';

export function ConstraintTab({ ctx, entity }: { ctx: ModelCtx; entity: EntitySnap }) {
  const pc = usePhysCtx(ctx);
  const c = consOf(ctx.items, entity, pc);
  if (c.warn)
    return (
      <div className="banner warning" id="cons-warn">
        <div>{c.warn}</div>
      </div>
    );
  return (
    <>
      <table className="tbl" id="cons">
        <thead>
          <tr>
            <th>종류</th>
            <th>이름</th>
            <th>컬럼</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {c.rows.map((r, i) => (
            <tr key={i} data-kind={r.kind}>
              <td>
                <span className={`badge${r.kind === 'FK' ? (r.warn ? ' b-warning' : ' b-info') : ''}`}>{r.kind}</span>
              </td>
              <td className={r.cols === '—' ? '' : 'mono'}>{r.name}</td>
              <td className="mono">{r.cols}</td>
              <td className={r.cols === '—' ? 'caption' : 'mono faint'}>{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex u-mt-8">
        <span className="grow" />
        <span className="caption muted">이름은 명명 템플릿을 따릅니다</span>
      </div>
    </>
  );
}
