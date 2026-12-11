/** ‘엑셀 논리명 · 설명 불일치 — 값 고르기’ 창(목업 model.html xdiffPick 1458 ~ 1495줄 — BH-model-489) */
import { useState } from 'react';
import type { EntitySnap } from '@neodb/model-doc';
import { Dialog } from '../../shell/Dialog';
import type { XdiffPick } from './xdiff';

/** 지금 값 + 엑셀의 다른 값(같은 값은 한 번) */
const optionsOf = (cur: string, alts: readonly string[]) => [cur, ...alts.filter((v) => v !== cur)];

/** 막은 이유 — rows = 다시 고를 행(동료가 그사이 바꿈) */
export interface XdiffBlocked {
  msg: string;
  rows?: EntitySnap[];
}

export function XdiffDialog(p: { rows: readonly EntitySnap[]; onClose(): void; /** 다 정리했거나 쓸 수 없으면 null */ onSave(plan: XdiffPick[]): XdiffBlocked | null }) {
  const [rows, setRows] = useState(() => [...p.rows]);
  const [sel, setSel] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState('');
  const field = (e: EntitySnap, f: 'n' | 'd', cur: string, label: string) => {
    const alts = e.xDiff?.[f] ?? [];
    if (!alts.length) return null;
    return (
      <div className="xd-f" role="radiogroup" aria-label={`${e.name} ${label}`}>
        <span className="caption muted">{label}</span>
        {optionsOf(cur, alts).map((v, j) => (
          <label className="dw-opt" key={j}>
            <input type="radio" name={`xd-${e.id}-${f}`} checked={(sel[`${e.id}-${f}`] ?? 0) === j} onChange={() => (setMsg(''), setSel((s) => ({ ...s, [`${e.id}-${f}`]: j })))} />
            <span>
              {v || '(비어 있음)'}
              {j === 0 && <span className="faint"> — 지금 값</span>}
            </span>
          </label>
        ))}
      </div>
    );
  };
  const save = () => {
    const plan = rows.map((e): XdiffPick => {
      // ‘지금 값’(0번)을 그대로 둔 칸은 쓰지 않는다 — 고른 칸만
      const at = (f: 'n' | 'd', cur: string) => {
        const j = sel[`${e.id}-${f}`] ?? 0;
        return j ? optionsOf(cur, e.xDiff?.[f] ?? [])[j] : undefined;
      };
      const n = at('n', e.name), desc = at('d', e.desc);
      // 빈 논리명은 물리명으로(가져오기와 같은 규칙)
      const name = n === undefined ? undefined : n.trim() || (e.phys && e.phys !== '—' ? e.phys : e.name);
      return {
        e: e.id,
        ...(name === undefined ? {} : { name }),
        ...(desc === undefined ? {} : { desc }),
        alts: e.xDiff ?? { n: [], d: [] },
        seen: [
          ...(e.xDiff?.n.length ? [{ e: e.id, ai: null, f: 'name' as const, was: e.name }] : []),
          ...(e.xDiff?.d.length ? [{ e: e.id, ai: null, f: 'desc' as const, was: e.desc }] : []),
        ],
      };
    });
    const r = p.onSave(plan);
    if (!r) return;
    if (r.rows) {
      // 남은 행 = 동료가 바꾼 행 — 지금 값으로 다시 그리고 처음부터 고르게
      setRows(r.rows);
      setSel({});
    }
    setMsg(r.msg);
  };
  return (
    <Dialog
      labelledBy="xd-t"
      width={640}
      onClose={p.onClose}
      head={<h3 id="xd-t">엑셀 논리명 · 설명 불일치 — 값 고르기 ({rows.length}건)</h3>}
      foot={
        <>
          <span className="needs-msg" id="xd-msg" role="alert">
            {msg}
          </span>
          <button type="button" className="btn" id="xd-no" onClick={p.onClose}>
            취소 (Esc)
          </button>
          <button type="button" className="btn primary" id="xd-ok" onClick={save}>
            고른 값으로 정리
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">엑셀의 여러 행이 같은 컬럼을 다르게 적었습니다. 행마다 남길 값을 고르세요 — 고르면 불일치 표시는 지워집니다.</div>
      <div className="dw-rows">
        {rows.map((e) => (
          <div className="dw-row" key={e.id}>
            <div className="dw-h">
              <b>{e.name}</b>
              {e.phys && <span className="mono faint">{e.phys}</span>}
            </div>
            {field(e, 'n', e.name, '엔터티명')}
            {field(e, 'd', e.desc, '설명')}
          </div>
        ))}
      </div>
    </Dialog>
  );
}
