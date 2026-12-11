/** ‘엑셀 논리명 · 설명 불일치 — 값 고르기’ 창(목업 model.html xdiffPick 1458 ~ 1495줄 — BH-model-489) */
import { useState } from 'react';
import type { EntitySnap } from '@neodb/model-doc';
import { Dialog } from '../../shell/Dialog';
import type { XdiffPick } from './xdiff';

/** 지금 값 + 엑셀의 다른 값(같은 값은 한 번) */
const optionsOf = (cur: string, alts: readonly string[]) => [cur, ...alts.filter((v) => v !== cur)];

export function XdiffDialog(p: { rows: readonly EntitySnap[]; onClose(): void; /** 막는 문구 — 정리했으면 null */ onSave(plan: XdiffPick[]): string | null }) {
  const [rows] = useState(() => [...p.rows]);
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
    const plan = rows.map((e) => {
      const at = (f: 'n' | 'd', cur: string) => optionsOf(cur, e.xDiff?.[f] ?? [])[sel[`${e.id}-${f}`] ?? 0] ?? cur;
      // 빈 논리명은 물리명으로(가져오기와 같은 규칙)
      const name = at('n', e.name).trim() || (e.phys && e.phys !== '—' ? e.phys : e.name);
      return { e: e.id, name, desc: at('d', e.desc) };
    });
    const bad = p.onSave(plan);
    if (bad) setMsg(bad);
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
