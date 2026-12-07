/** 같은 값 일괄 변경 창(목업 #mo-same 208줄 · DX-18) — 고른 항목의 공통 칸 하나를 같은 방식으로 바꾸고, 바뀌는 항목만 바구니에 변경으로 담는다 */
import { useMemo, useState } from 'react';
import type { DictSearchItem } from '@neodb/api-client';
import { DICT_KIND_NAME } from '@neodb/domain';
import { FormDialog } from '../../system/FormDialog';
import { sameCur, sameFields } from './change';
import { SAME_MODES, samePreview, type SameMode } from './same';
import { DimButton } from './RequestPanel';

export function SameDialog(props: { items: DictSearchItem[]; onClose: () => void; onApply: (field: string, rows: Array<{ it: DictSearchItem; cur: string; next: string }>) => void }) {
  const F = sameFields(props.items);
  const [f, setF] = useState(F[0] ?? '설명');
  const [m, setM] = useState<SameMode>('set');
  const [find, setFind] = useState('');
  const [v, setV] = useState('');
  const prev = useMemo(() => samePreview(props.items.map((it) => ({ id: it.id, name: it.name, cur: sameCur(it, f), it })), m, find, v), [props.items, f, m, find, v]);
  return (
    <FormDialog
      id="mo-same"
      title="같은 값 일괄 변경"
      focusId="same-v"
      backTo="#bk-same"
      onClose={props.onClose}
      foot={
        <>
          <span className="caption muted">바뀌는 항목만 바구니에 변경으로 담깁니다</span>
          <span className="grow" />
          <button className="btn" type="button" onClick={props.onClose}>
            취소
          </button>
          <DimButton id="same-go" className="btn primary" reason={prev.length ? null : '바뀌는 항목이 없습니다'} onClick={() => props.onApply(f, prev.map((x) => ({ it: x.it, cur: x.cur, next: x.next })))}>
            바구니에 담기
          </DimButton>
        </>
      }
    >
      <div className="caption muted u-mb-8" id="same-sub">
        {props.items.length}건 · {[...new Set(props.items.map((d) => DICT_KIND_NAME[d.kind]))].join(' · ')} — 공통 칸만 고를 수 있습니다
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="same-f">바꿀 칸</label>
          <select className="input" id="same-f" value={f} onChange={(e) => setF(e.target.value)}>
            {F.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="same-m">방식</label>
          <select className="input" id="same-m" value={m} onChange={(e) => setM(e.target.value as SameMode)}>
            {SAME_MODES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field-row">
        <div className="field" id="same-find-f" hidden={m !== 'rep'}>
          <label htmlFor="same-find">찾을 글자</label>
          <input className="input" id="same-find" value={find} onChange={(e) => setFind(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="same-v">값</label>
          <input className="input" id="same-v" value={v} onChange={(e) => setV(e.target.value)} />
        </div>
      </div>
      <div className="section-t">
        미리보기 <span className="badge" id="same-n">{prev.length}</span>
      </div>
      <div className="scroll u-mh-240">
        <table className="tbl">
          <thead>
            <tr>
              <th>이름</th>
              <th>지금</th>
              <th>바뀐 값</th>
            </tr>
          </thead>
          <tbody id="same-prev">
            {prev.length ? (
              prev.map((x) => (
                <tr key={x.id}>
                  <td>{x.name}</td>
                  <td className="old-v">{x.cur || '(빈 값)'}</td>
                  <td>{x.next || '(빈 값)'}</td>
                </tr>
              ))
            ) : (
              <tr className="er">
                <td colSpan={3} className="caption muted">
                  바뀌는 항목이 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </FormDialog>
  );
}
