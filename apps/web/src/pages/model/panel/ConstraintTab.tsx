// 엔터티 패널 ‘제약 · 인덱스’ 탭(물리 · 통합 — BH-model-291 · 292 · 293 · PH-R03 — 목업 consRows 1179 ~ 1190 · ix-add 1242) — 이름은 namesFor(명명 템플릿).
// 직접 추가 인덱스 = model-doc EntitySnap.ix(602m) — [+ 인덱스]는 ‘<테이블>_IX9n’ 이름으로 둘째 컬럼(없으면 첫 컬럼) 한 줄을 더한다.
// [+ UK](T-P5-406 · BH-model-553 · 554) = 창에서 컬럼 묶음을 골라 EntitySnap.uks에 더한다(rules ukCheck를 제출 전에 — W2Dialogs.UkDialog).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { UkDialog } from './W2Dialogs';
import { refEditWhy } from './w2More';
import type { EntitySnap } from '@neodb/model-doc';
import * as ed from '../edits';
import type { ModelCtx } from '../registry';
import { consOf } from '../phys/physView';
import { usePhysCtx } from '../phys/usePhys';

/** 다음 직접 추가 인덱스 이름(목업 1242 — 90부터) */
export const nextIxName = (e: EntitySnap): string => `${e.phys}_IX${String(90 + (e.ix?.length ?? 0)).padStart(2, '0')}`;

export function ConstraintTab({ ctx, entity }: { ctx: ModelCtx; entity: EntitySnap }) {
  const pc = usePhysCtx(ctx);
  const [uk, setUk] = useState(false);
  const c = consOf(ctx.items, entity, pc);
  const ro = ctx.access.state !== 'show';
  const ukDim = entity.ref ? refEditWhy(entity.name) : ctx.access.state === 'dim' ? ctx.access.reason : null;
  if (c.warn)
    return (
      <div className="banner warning" id="cons-warn">
        <div>{c.warn}</div>
      </div>
    );
  const colName = (id: string) => {
    const a = entity.attrs.find((x) => x.id === id);
    return a ? a.phys || a.name : id;
  };
  const addIx = () => {
    if (ro || !ctx.actions.guard()) return;
    // 참조 엔터티는 버튼을 두고 누르면 막는다(BH-model-435 — 목업 554 refGuard)
    if (entity.ref) return ctx.actions.toast(`‘${entity.name}’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`, 'info');
    const col = entity.attrs[1] ?? entity.attrs[0];
    if (!col) return ctx.actions.toast('인덱스를 걸 컬럼이 없습니다 — 컬럼을 먼저 추가하세요', 'info');
    ed.setEntityIx(ctx.doc, entity.id, [...(entity.ix ?? []), { n: nextIxName(entity), c: [col.id] }]);
    ctx.actions.edited('인덱스를 추가했습니다 · 이름은 명명 템플릿을 따릅니다');
  };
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
          {(entity.ix ?? []).map((x) => (
            <tr key={`ix-${x.n}`} data-kind="IX">
              <td>
                <span className="badge">IX</span>
              </td>
              <td className="mono">{x.n}</td>
              <td className="mono">{x.c.map(colName).join(', ')}</td>
              <td className="faint">직접 추가</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex u-mt-8">
        {!ro && (
          <button type="button" className="btn sm" id="ix-add" onClick={addIx}>
            + 인덱스
          </button>
        )}
        {/* T-P5-406 · BH-model-553 · 554 · 33 §2: 편집 역할 없음 = 없음, 막힘 · 참조 엔터티 = 흐리게 + 이유(누르면 토스트) */}
        {ctx.access.state !== 'hidden' && (
          <button type="button" className={`btn sm${ukDim ? ' disabled' : ''}`} id="uk-add" aria-disabled={ukDim ? true : undefined} title={ukDim ?? undefined} onClick={() => (ukDim ? ctx.actions.toast(ukDim, 'info') : ctx.actions.guard() && setUk(true))}>
            + UK
          </button>
        )}
        {uk && createPortal(<UkDialog ctx={ctx} e={entity} pc={pc} onClose={() => setUk(false)} />, document.body)}
        <span className="grow" />
        <span className="caption muted">
          이름은{' '}
          <Link to="/settings#sys" aria-label="이름은 명명 템플릿을 따릅니다">
            명명 템플릿
          </Link>
          을 따릅니다
        </span>
      </div>
    </>
  );
}
