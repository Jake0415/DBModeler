/**
 * 5단계 창 두 개 — 자동 수정 미리보기 · 찾아 바꾸기(목업 excel-import.html #mo-auto · #mo-fr, 07 E3).
 * 판정(‘검사’)은 서버 미리보기(POST fixes preview — 결재 재검사와 같은 재판정) 결과를 받아 보여 준다.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DictBatchKind } from '@neodb/domain';
import { Dialog } from '../../shell/Dialog';
import type { DictBatchEdit, DictBatchRow } from './types';
import { fieldLabel, frBlock, frCols, frEdits, frMatches, frRegExp, frScopeLine, ruleLabel, val, verdict, type FrMatch, type FrOpts } from './review';

/* ---------- 자동 수정 미리보기(BH-095 ~ 100) ---------- */

export interface AutoItem {
  r: DictBatchRow;
  fix: Record<string, string>;
  /** 실제로 보낼 값 — 계산 칸 제안이면 구성 칸(review.ts suggestFix) */
  send?: Record<string, string>;
  /** 서버 미리보기 — 고친 뒤 판정 */
  sim: DictBatchRow;
}

const tone = (s: Pick<DictBatchRow, 'st' | 'warn'>) => (s.st === 'err' ? 'u-danger' : s.st === 'pre' || s.warn ? 'u-warning' : 'u-success');

export function AutoFixDialog(props: { kind: DictBatchKind; items: readonly AutoItem[]; onApply: (picked: AutoItem[]) => void; onClose: () => void; back: () => HTMLElement | null }) {
  const { kind, items } = props;
  // 고쳐도 검사를 통과하지 못하는 행은 처음부터 고르지 않는다(E-01)
  const [pick, setPick] = useState<Set<number>>(() => new Set(items.filter((i) => i.sim.st !== 'err').map((i) => i.r.n)));
  const [rule, setRule] = useState('');
  const body = useRef<HTMLTableSectionElement>(null);
  const focusAfter = useRef<string | null>(null);
  const by = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) m.set(i.r.rule ?? '', (m.get(i.r.rule ?? '') ?? 0) + 1);
    return [...m];
  }, [items]);
  const shown = items.filter((i) => !rule || i.r.rule === rule);
  const fails = items.filter((i) => i.sim.st === 'err').length;
  const n = items.filter((i) => pick.has(i.r.n)).length;
  const out = rule ? items.filter((i) => pick.has(i.r.n) && i.r.rule !== rule).length : 0;
  const all = shown.length > 0 && shown.every((i) => pick.has(i.r.n));
  const some = !all && shown.some((i) => pick.has(i.r.n));
  const ck = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ck.current) ck.current.indeterminate = some;
  });
  // 첫 행 체크박스에 포커스(CX-01 — [적용]이 아니라). Dialog의 첫 입력 포커스 뒤에 돈다(부모 effect)
  useEffect(() => {
    (body.current?.querySelector<HTMLElement>('[data-ap]') ?? document.getElementById('auto-go'))?.focus();
  }, []);
  useEffect(() => {
    if (!focusAfter.current) return;
    document.querySelector<HTMLElement>(focusAfter.current)?.focus();
    focusAfter.current = null;
  });
  const toggle = (k: number, on: boolean) => {
    setPick((p) => {
      const s = new Set(p);
      if (on) s.add(k);
      else s.delete(k);
      return s;
    });
    focusAfter.current = `#mo-auto [data-ap="${k}"]`;
  };
  return (
    <div id="mo-auto">
      <Dialog
        labelledBy="auto-t"
        width={720}
        onClose={props.onClose}
        back={props.back}
        head={
          <>
            <h3 className="sm" id="auto-t">
              자동 수정 미리보기
            </h3>
            <div className="caption muted u-mt-4" id="auto-sub">
              {`지금 표에 보이는 오류 행 중 자동으로 고칠 수 있는 ${items.length}건입니다.${fails ? ` 그중 ${fails}건은 고쳐도 검사를 통과하지 못해 고르지 않았습니다.` : ''} 적용할 행만 고르세요.`}
            </div>
          </>
        }
        foot={
          <>
            <button className="btn" type="button" onClick={props.onClose}>
              취소
            </button>
            <button className="btn primary" type="button" id="auto-go" disabled={!n} onClick={() => props.onApply(items.filter((i) => pick.has(i.r.n)))}>
              {n ? `${n}건 적용${out ? `(다른 규칙 ${out}건 포함)` : ''}` : '적용할 행을 고르세요'}
            </button>
          </>
        }
      >
        <div className="xrules" id="auto-rules" role="group" aria-label="규칙으로 고르기">
          {by.length > 1 ? (
            <>
              <button className={`chip${rule ? '' : ' on'}`} type="button" data-ar="" aria-pressed={!rule} onClick={(e) => { setRule(''); e.currentTarget.focus(); }}>
                전체 {items.length}
              </button>
              {by.map(([k, c]) => (
                <button key={k} className={`chip${rule === k ? ' on' : ''}`} type="button" data-ar={k} aria-pressed={rule === k} onClick={(e) => { setRule(k); e.currentTarget.focus(); }}>
                  <span className="rule">{k}</span> {ruleLabel(k)} {c}
                </button>
              ))}
            </>
          ) : null}
        </div>
        <div className="xprev">
          <table className="tbl">
            <thead>
              <tr>
                <th className="ck">
                  <input
                    type="checkbox"
                    id="auto-ck"
                    ref={ck}
                    aria-label="보이는 대상 모두 고르기"
                    checked={all}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      setPick((p) => {
                        const s = new Set(p);
                        for (const i of shown) if (on) s.add(i.r.n);
                        else s.delete(i.r.n);
                        return s;
                      });
                    }}
                  />
                </th>
                <th>행</th>
                <th>규칙</th>
                <th>칸</th>
                <th>파일 값</th>
                <th>바뀔 값</th>
                <th>검사</th>
              </tr>
            </thead>
            <tbody id="auto-body" ref={body}>
              {shown.flatMap((i) => {
                const fx = Object.entries(i.fix);
                const on = pick.has(i.r.n);
                return fx.map(([k, v], j) => (
                  <tr key={`${i.r.n}-${k}`} className={on ? undefined : 'skip'}>
                    {j === 0 ? (
                      <>
                        <td className="ck" rowSpan={fx.length}>
                          <input type="checkbox" data-ap={i.r.n} aria-label={`${i.r.r ?? '—'}행 ${val(i.r, 'name') || val(i.r, 'v')} 적용 — ${verdict(i.sim)}`} checked={on} onChange={(e) => toggle(i.r.n, e.currentTarget.checked)} />
                        </td>
                        <td className="num" rowSpan={fx.length}>
                          {i.r.r ?? '—'}
                        </td>
                        <td rowSpan={fx.length}>
                          <span className="rule">{i.r.rule}</span>
                        </td>
                      </>
                    ) : null}
                    <td>{fieldLabel(kind, k)}</td>
                    <td className="from">{val(i.r, k)}</td>
                    <td className="to">{v}</td>
                    {j === 0 ? (
                      <td className="chk" rowSpan={fx.length}>
                        <span className={`caption ${tone(i.sim)}`}>{verdict(i.sim)}</span>
                      </td>
                    ) : null}
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
        <div className="caption muted u-mt-8">
          &apos;검사&apos;는 신청 때 결재 재검사와 같은 규칙으로 미리 본 결과입니다. 통과하지 못하는 행은 처음부터 고르지 않습니다. 적용한 작업은 결과 도구 줄의 [되돌리기]나 <kbd>Ctrl+Z</kbd>로 되돌릴 수 있습니다.
        </div>
      </Dialog>
    </div>
  );
}

/* ---------- 찾아 바꾸기(BH-101 ~ 110) ---------- */

/** 미리보기에서 보여 주는 칸 수(CX-02 — 단추 건수는 전체) */
export const FR_CAP = 200;

export interface FrState {
  find: string;
  col: string;
}

/** 서버 미리보기 결과 — 판정한 행(건너뛴 행 제외) · 서버가 건너뛴 행(사유) */
export interface FixPreview {
  rows: Map<number, DictBatchRow>;
  skipped: Map<number, string>;
}

/** 미리보기 결과까지 붙인 바뀔 칸 */
export interface FrRow extends FrMatch {
  res?: DictBatchRow;
  derived?: { from: string; to: string };
}

function hl(s: string, find: string, cs: boolean): ReactNode {
  if (!find) return s;
  const re = frRegExp(find, cs);
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of s.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) out.push(s.slice(at, i));
    out.push(
      <mark className="xhit" key={i}>
        {m[0]}
      </mark>,
    );
    at = i + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}

export function FindReplaceDialog(props: {
  kind: DictBatchKind;
  /** 지금 표에 보이는 행(결재 중 · 충돌 · 빠짐 포함 — 대상에서는 뺀다) */
  rows: readonly DictBatchRow[];
  scope: string;
  /** 범위(보이는 행) · 행 내용 · 묶음 버전이 바뀌면 달라지는 값 — 바뀌면 이전 미리보기를 쓰지 않는다(TP3105-05) */
  scopeKey: string;
  last: FrState;
  /** 서버 미리보기(판정만, 저장 없음) — 행 번호 → 고친 뒤 행 · 건너뛴 행 사유 */
  preview: (edits: DictBatchEdit[]) => Promise<FixPreview | null>;
  onApply: (ok: FrRow[]) => void;
  onClose: (last: FrState) => void;
  back: () => HTMLElement | null;
}) {
  const { kind } = props;
  const [find, setFind] = useState(props.last.find);
  const [rep, setRep] = useState('');
  const [col, setCol] = useState(frCols(kind).some((c) => c.f === props.last.col) ? props.last.col : '');
  const [whole, setWhole] = useState(false);
  const [cs, setCs] = useState(false);
  const [sims, setSims] = useState<{ key: string; m: FixPreview } | null>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const o: FrOpts = { find, rep, col, whole, cs };
  const key = `${JSON.stringify(o)}|${props.scopeKey}`;
  const M = useMemo(() => frMatches(kind, props.rows, o), [kind, props.rows, key]);
  const pre = M.filter((m) => !m.why);
  // 서버 미리보기 — 입력이 멈추면(250ms) 바뀔 행 전체를 판정한다
  useEffect(() => {
    if (!pre.length) return;
    let live = true;
    const t = setTimeout(() => {
      void props.preview(frEdits(pre)).then((m) => {
        if (live && m) setSims({ key, m });
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key]);
  const sim = sims?.key === key ? sims.m : null;
  const rowsOut: FrRow[] = M.map((m) => ({ ...m }));
  if (sim) {
    const byRow = new Map<number, FrRow[]>();
    for (const m of rowsOut) if (!m.why) byRow.set(m.r.n, [...(byRow.get(m.r.n) ?? []), m]);
    for (const [n, ms] of byRow) {
      // 서버가 건너뛴 행 — 서버 사유 그대로(BH-107)
      const skip = sim.skipped.get(n);
      if (skip != null) {
        for (const m of ms) m.why = skip;
        continue;
      }
      const after = sim.rows.get(n);
      if (!after) continue;
      const block = frBlock(ms[0]!.r, after, ms.map((m) => m.f));
      for (const m of ms) {
        if (block) m.why = block;
        else m.res = after;
      }
      if (!block && kind === 'domain' && val(after, 'name') !== val(ms[0]!.r, 'name')) ms[0]!.derived = { from: val(ms[0]!.r, 'name'), to: val(after, 'name') };
    }
  }
  const ok = rowsOut.filter((m) => !m.why);
  const rowsN = new Set(ok.map((m) => m.r.n)).size;
  const der = ok.filter((m) => m.derived).length;
  const ready = !!sim || !pre.length;
  const colLabel = col ? (frCols(kind).find((c) => c.f === col)?.label ?? col) : '';
  const close = () => props.onClose({ find, col });
  useEffect(() => {
    findRef.current?.focus();
    findRef.current?.select();
  }, []);
  return (
    <div id="mo-fr">
      <Dialog
        labelledBy="fr-t"
        width={720}
        onClose={close}
        back={props.back}
        head={
          <>
            <h3 className="sm" id="fr-t">
              찾아 바꾸기
            </h3>
            <div className="caption muted u-mt-4" id="fr-scope">
              {props.scope}
            </div>
          </>
        }
        foot={
          <>
            <button className="btn" type="button" onClick={close}>
              취소
            </button>
            <button
              className="btn primary"
              type="button"
              id="fr-go"
              disabled={!ok.length || !ready}
              onClick={() => {
                props.onClose({ find, col });
                props.onApply(ok);
              }}
            >
              {ok.length && ready ? `${ok.length}칸 바꾸기` : '바꾸기'}
            </button>
          </>
        }
      >
        <div className="frg">
          <div className="field">
            <label htmlFor="fr-find">찾을 값 *</label>
            <input
              className="input"
              id="fr-find"
              autoComplete="off"
              ref={findRef}
              value={find}
              onChange={(e) => setFind(e.currentTarget.value)}
              onKeyDown={(e) => {
                // CX-02: Enter로는 일괄 변경을 하지 않는다 — [바꾸기]로만
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="fr-rep">바꿀 값</label>
            <input className="input" id="fr-rep" autoComplete="off" placeholder="비우면 찾은 글자를 지웁니다" value={rep} onChange={(e) => setRep(e.currentTarget.value)} />
          </div>
        </div>
        <div className="fro">
          <label className="flex" htmlFor="fr-col">
            칸{' '}
            <select className="input" id="fr-col" value={col} onChange={(e) => setCol(e.currentTarget.value)}>
              <option value="">바꿀 수 있는 칸 전체</option>
              {frCols(kind).map((c) => (
                <option key={c.f} value={c.f}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex">
            <input type="checkbox" id="fr-whole" checked={whole} onChange={(e) => setWhole(e.currentTarget.checked)} /> 칸 전체가 같을 때만
          </label>
          <label className="flex">
            <input type="checkbox" id="fr-case" checked={cs} onChange={(e) => setCs(e.currentTarget.checked)} /> 대소문자 구분
          </label>
        </div>
        <div className="caption u-mt-12" id="fr-sum" aria-live="polite">
          <span className="caption muted">{frScopeLine(colLabel, whole, cs)}</span>
          <br />
          {!find ? (
            '찾을 값을 입력하면 바뀔 칸과 검사 결과를 미리 보여 줍니다'
          ) : !M.length ? (
            `‘${find}’ — 보이는 행에서 찾지 못했습니다`
          ) : !ready ? (
            '검사 중…'
          ) : (
            <>
              <b>{ok.length}칸</b>({rowsN}행)을 바꿉니다{der ? ` · 도메인명 ${der}칸이 따라 바뀝니다` : ''}
              {M.length > ok.length ? (
                <>
                  {' · '}
                  <span className="u-warning">{M.length - ok.length}칸은 건너뜁니다(짝짓기 키 · 규칙)</span>
                </>
              ) : null}
            </>
          )}
        </div>
        <div className="xprev">
          <table className="tbl">
            <thead>
              <tr>
                <th>행</th>
                <th>칸</th>
                <th>지금 값</th>
                <th>바뀔 값</th>
                <th>검사</th>
              </tr>
            </thead>
            <tbody id="fr-body">
              {rowsOut.length ? (
                rowsOut.slice(0, FR_CAP).map((m) => (
                  <FrLine key={`${m.r.n}-${m.f}`} kind={kind} m={m} find={find} cs={cs} ready={ready} />
                ))
              ) : (
                <tr className="er none">
                  <td colSpan={5} className="caption muted u-tc u-p-24">
                    {find ? '바뀔 칸이 없습니다' : '찾을 값을 입력하세요'}
                  </td>
                </tr>
              )}
              {rowsOut.length > FR_CAP ? (
                <tr className="er none">
                  <td colSpan={5} className="caption u-warning u-tc" id="fr-cap">
                    {`앞 ${FR_CAP}칸만 보여 줍니다 — 나머지 ${rowsOut.length - FR_CAP}칸도 같은 규칙으로 바뀝니다. 칸이나 필터로 범위를 좁혀 확인하세요`}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Dialog>
    </div>
  );
}

function FrLine({ kind, m, find, cs, ready }: { kind: DictBatchKind; m: FrRow; find: string; cs: boolean; ready: boolean }) {
  return (
    <>
      <tr className={m.why ? 'skip' : undefined}>
        <td className="num">{m.r.r ?? '—'}</td>
        <td>{fieldLabel(kind, m.f)}</td>
        <td className="from">{hl(m.from, find, cs)}</td>
        <td className="to">{m.to || <span className="caption faint">(빈 값)</span>}</td>
        <td className="chk">
          {m.why ? (
            <span className="caption u-warning">건너뜀 · {m.why}</span>
          ) : m.res ? (
            <span className={`caption ${tone(m.res)}`}>{m.res.st === 'err' ? `적용 · 행은 아직 오류: ${m.res.why}` : verdict(m.res)}</span>
          ) : (
            <span className="caption muted">{ready ? '' : '검사 중…'}</span>
          )}
        </td>
      </tr>
      {m.derived ? (
        <tr className="derived">
          <td className="num">{m.r.r ?? '—'}</td>
          <td>
            도메인명 <span className="caption faint">계산</span>
          </td>
          <td className="from">{m.derived.from}</td>
          <td className="to">{m.derived.to}</td>
          <td className="chk">
            <span className="caption">분류·타입·길이에 따라 바뀜</span>
          </td>
        </tr>
      ) : null}
    </>
  );
}
