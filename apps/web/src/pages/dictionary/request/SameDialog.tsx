/** 같은 값 일괄 변경 창(목업 #mo-same 208줄 · DX-18) — 고른 항목의 공통 칸 하나를 같은 방식으로 바꾸고, 바뀌는 항목만 바구니에 변경으로 담는다 */
import { useMemo, useState } from 'react';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { DICT_KIND_NAME } from '@neodb/domain';
import { FormDialog } from '../../system/FormDialog';
import { sameCurOf, sameFieldsOf } from './change';
import { SAME_MODES, samePreview, type SameMode } from './same';
import { DimButton } from './RequestPanel';
import { useCheckPolicy } from '../../rules/policyPort';
import { blocking, rulesCheckPort, type DictCheckPort } from './check';
import { useDictCtx } from './ctx';
import { FIELD_KEY } from './submit';

/** 바뀐 값이 칸 규칙(rules itemRuleProblems — 검수 기준)을 어기는가 — 그 칸의 막는 문구들(목업 samePrev: 규칙에 걸린 행은 보이고 빠진다 · TP2204-11) */
function sameProblems(port: DictCheckPort, it: DictSearchItem, d: DictItemDetail, f: string, cur: string, next: string): string[] {
  const key = FIELD_KEY[f] === 'description' ? 'desc' : (FIELD_KEY[f] ?? f);
  const dom = d.kind === 'term' ? d.relations.domain?.name : undefined;
  const ps = port.check({ key: it.id, kind: it.kind, op: 'change', id: it.id, ver: it.ver, name: it.name, abbr: it.abbr, ...(dom ? { dom } : {}), chg: { [f]: [cur, next] } }, []);
  return blocking(ps).filter((p) => p.f === key).map((p) => p.msg);
}

/** items = 고른 항목 + 그 상세(바꿀 칸 · 지금 값은 상세 기준 — BH-dictionary-069) */
export function SameDialog(props: { items: Array<{ it: DictSearchItem; d: DictItemDetail }>; onClose: () => void; onApply: (field: string, rows: Array<{ it: DictSearchItem; cur: string; next: string }>) => void }) {
  const F = sameFieldsOf(props.items.map((x) => x.d));
  const [f, setF] = useState(F[0] ?? '설명');
  const [m, setM] = useState<SameMode>('set');
  const [find, setFind] = useState('');
  const [v, setV] = useState('');
  // TPG6F34-04: 바뀐 값은 사전 문맥(동명 · 약어 겹침 — 자기 자신 제외)으로도 대조한다(목업 samePrev 749 ~ 755 checkItem(…, { self })). 문맥을 못 읽으면 칸 규칙만
  const dctx = useDictCtx();
  const saved = useCheckPolicy();
  const port = useMemo(() => rulesCheckPort(dctx, saved), [dctx, saved]);
  const dByKey = useMemo(() => new Map(props.items.map(({ it, d }) => [it.id, d])), [props.items]);
  const all = useMemo(() => samePreview(props.items.map(({ it, d }) => ({ id: it.id, name: it.name, cur: sameCurOf(d, f), it })), m, find, v).map((x) => ({ ...x, bad: sameProblems(port, x.it, dByKey.get(x.it.id)!, f, x.cur, x.next) })), [props.items, port, dByKey, f, m, find, v]);
  const prev = all.filter((x) => !x.bad.length);
  const out = all.length - prev.length;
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
          <DimButton id="same-go" className="btn primary" reason={prev.length ? null : out ? '모든 행이 규칙에 걸려 담을 수 없습니다' : '바뀌는 항목이 없습니다'} onClick={() => props.onApply(f, prev.map((x) => ({ it: x.it, cur: x.cur, next: x.next })))}>
            바구니에 담기
          </DimButton>
        </>
      }
    >
      <div className="caption muted u-mb-8" id="same-sub">
        {props.items.length}건 · {[...new Set(props.items.map(({ it }) => DICT_KIND_NAME[it.kind]))].join(' · ')} — 공통 칸만 고를 수 있습니다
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
        미리보기 <span className="badge" id="same-n">{prev.length}{out ? ` · 제외 ${out}` : ''}</span>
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
            {all.length ? (
              all.map((x) => (
                <tr key={x.id} className={x.bad.length ? 'u-op-50' : undefined}>
                  <td>{x.name}</td>
                  <td className="old-v">{x.cur || '(빈 값)'}</td>
                  <td>
                    {x.next || '(빈 값)'}
                    {x.bad.length ? <div className="caption u-danger">{x.bad.join(' · ')} — 제외</div> : null}
                  </td>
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
