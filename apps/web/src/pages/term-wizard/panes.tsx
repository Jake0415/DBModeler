/**
 * 용어 자동분석 다섯 단계의 그림(SC-35 — 목업 term-wizard.html p1 ~ p5). 상태 · 서버 호출은 TermWizardPage, 판정 글은 rules.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Area } from '@neodb/api-client';
import type { TermAlt, TermOptions, TermPart, TermRow, TermState } from '@neodb/domain';
import { Dialog } from '../../shell/Dialog';
import { Icon } from '../../shell/icons';
import { itemKey } from './port';
import { altList, partLook, regSum, STATE, statesOf, typeLabel, whyOf, type ApplyRow, type ItemType, type RegItem, type Stale, type WizForm, type modelSum } from './rules';

/** 초점 — 그린 뒤에 */
/** 그려진 뒤 초점 — 비동기 처리 뒤에는 화면이 늦게 그려질 수 있어 잠깐(약 0.5초) 기다린다 */
export function focusSoon(sel: string, tries = 30): void {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(sel);
    if (el) el.focus();
    else if (tries > 0) focusSoon(sel, tries - 1);
  }, tries === 30 ? 0 : 16);
}
const attrSel = (attr: string, v: string | number) => `[${attr}="${CSS.escape(String(v))}"]`;

export function Heading({ n, children, cls = '' }: { n: number; children: ReactNode; cls?: string }) {
  return (
    <h2 className={`tw-h${cls}`} id={`h-p${n}`} tabIndex={-1}>
      {children}
    </h2>
  );
}

/** 긴 목록 — 처음 n개만 그리고 더 보기 */
const CHUNK = 500;
function useMore(total: number, at = -1) {
  const [n, setN] = useState(CHUNK);
  const shown = Math.min(total, Math.max(n, at + 1));
  return { shown, left: total - shown, more: () => setN(shown + CHUNK) };
}

export function Parts({ parts, edit }: { parts: readonly TermPart[]; edit?: { at: number | null; onPick: (i: number) => void } }) {
  return (
    <span className="tw-parts">
      {parts.map((p, i) => {
        const k = partLook(p);
        return (
          <Fragment key={i}>
            {i > 0 && (
              <span className="plus" aria-hidden="true">
                +
              </span>
            )}
            {edit ? (
              <button type="button" className={`badge ${k.cls} tw-pb`} data-pi={i} aria-pressed={edit.at === i} title={k.tip} aria-label={`${p.w} — ${k.tip} · 고치기`} onClick={() => edit.onPick(i)}>
                {k.text}
              </button>
            ) : (
              <span className={`badge ${k.cls}`} title={k.tip}>
                {k.text}
              </span>
            )}
          </Fragment>
        );
      })}
    </span>
  );
}
const StateBadge = ({ s }: { s: TermState }) => <span className={`badge ${STATE[s].cls}`}>{STATE[s].label}</span>;
const Sus = ({ a }: { a: TermAlt | undefined }) => (a?.sus.length ? <span className="badge b-danger">1음절 의심</span> : null);

/** 머리 체크 — 중간 상태 */
export function AllBox(p: { id: string; label: string; n: number; on: number; disabled?: boolean; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const part = p.on > 0 && p.on < p.n;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = part;
  }, [part]);
  return <input ref={ref} type="checkbox" id={p.id} aria-label={p.label} disabled={!p.n || p.disabled} checked={p.n > 0 && p.on === p.n} onChange={(e) => p.onChange(e.target.checked)} />;
}

/* ---------- ① 대상 선택 ---------- */

export interface Ent {
  id: string;
  name: string;
  phys: string;
  attrs: number;
  todo: number;
}
export function TargetPane(p: {
  areas: readonly Area[];
  areaId: string;
  onArea: (id: string) => void;
  ents: readonly Ent[];
  loading: boolean;
  sel: ReadonlySet<string>;
  onSel: (ids: string[]) => void;
  form: WizForm;
  onForm: (f: Partial<WizForm>) => void;
}) {
  const f = p.form;
  const radio = <K extends 'basis' | 'range'>(k: K, v: WizForm[K], label: string) => (
    <label>
      <input type="radio" name={k} value={v} checked={f[k] === v} onChange={() => p.onForm({ [k]: v })} /> {label}
    </label>
  );
  return (
    <section className="tw-pane pad" id="p1" aria-labelledby="h-p1">
      <Heading n={1}>① 대상 선택</Heading>
      <div className="caption muted u-mb-16">분석할 업무 영역·테이블과 이름을 읽는 규칙을 정합니다. 모델은 이 단계에서 바뀌지 않습니다.</div>
      <div className="tw-grid">
        <div className="card">
          <div className="field">
            <label htmlFor="o-area">업무 영역</label>
            <select className="input" id="o-area" value={p.areaId} onChange={(e) => p.onArea(e.target.value)}>
              {p.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {`${a.name} · v${a.version.ver}`}
                </option>
              ))}
            </select>
          </div>
          <div className="flex u-mb-8">
            <span className="tw-glabel" id="lb-ents">
              테이블(엔터티)
            </span>
            <span className="caption muted" id="ents-n">
              {`${p.sel.size}/${p.ents.length}`}
            </span>
            <span className="grow" />
            <button type="button" className="btn sm ghost" id="ents-all" onClick={() => p.onSel(p.ents.map((e) => e.id))}>
              모두 선택
            </button>
            <button type="button" className="btn sm ghost" id="ents-none" onClick={() => p.onSel([])}>
              모두 해제
            </button>
          </div>
          <div className="tw-ents" id="o-ents" role="group" aria-labelledby="lb-ents">
            {p.ents.map((e) => (
              <label key={e.id}>
                <input type="checkbox" value={e.id} checked={p.sel.has(e.id)} onChange={(ev) => p.onSel(p.ents.filter((x) => (x.id === e.id ? ev.target.checked : p.sel.has(x.id))).map((x) => x.id))} /> {e.name}{' '}
                <span className="mono faint">{e.phys || '—'}</span>
                <span className="n">{`속성 ${e.attrs}${e.todo ? ` · 미준수 ${e.todo}` : ''}`}</span>
              </label>
            ))}
            {!p.ents.length && <div className="caption muted u-p-16">{p.loading ? '불러오는 중…' : '이 업무 영역에 테이블이 없습니다'}</div>}
          </div>
          <label className="flex caption u-mt-12">
            <input type="checkbox" id="o-entrow" checked={f.entityRows} onChange={(e) => p.onForm({ entityRows: e.target.checked })} /> 테이블명(엔터티 용어)도 분석
          </label>
        </div>
        <div className="card">
          <div className="tw-sub">
            <div className="field" role="radiogroup" aria-labelledby="lb-basis">
              <span className="tw-glabel" id="lb-basis">
                분석 기준
              </span>
              <div className="tw-radios">
                {radio('basis', 'logical', '논리명')}
                {radio('basis', 'physical', '물리명')}
              </div>
            </div>
            <div className="field" role="radiogroup" aria-labelledby="lb-range">
              <span className="tw-glabel" id="lb-range">
                대상 범위
              </span>
              <div className="tw-radios">
                {radio('range', 'todo', '미준수만')}
                {radio('range', 'all', '전체')}
              </div>
            </div>
            <div className="field">
              <label htmlFor="o-max">항목당 최대 결과 수</label>
              <select className="input" id="o-max" value={f.max} onChange={(e) => p.onForm({ max: Number(e.target.value) })}>
                <option value={3}>3개</option>
                <option value={5}>5개</option>
                <option value={10}>10개</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="o-prio">우선순위</label>
              <select className="input" id="o-prio" value={f.prio} onChange={(e) => p.onForm({ prio: e.target.value as TermOptions['prio'] })}>
                <option value="long">긴 단어 우선</option>
                <option value="common">공통표준 우선</option>
                <option value="org">기관 우선</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="o-conn">
                단어 연결자 <span className="faint">물리명</span>
              </label>
              <input className="input mono" id="o-conn" maxLength={2} value={f.sep} onChange={(e) => p.onForm({ sep: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="o-strip">
                제외 문자 <span className="faint">띄어 써서 나열 · 공백은 ‘공백’</span>
              </label>
              <input className="input mono" id="o-strip" value={f.strip} onChange={(e) => p.onForm({ strip: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="o-suffix">
              Suffix 목록 <span className="faint">테이블명 끝 단어 = 물리명 접미 · 한 줄에 하나</span>
            </label>
            <textarea className="input mono" id="o-suffix" rows={3} value={f.suffix} onChange={(e) => p.onForm({ suffix: e.target.value })} />
          </div>
          <div className="field u-mb-0">
            <label htmlFor="o-na">
              표준 비대상 규칙 <span className="faint">물리명·논리명 패턴(* 와일드카드) · 맞으면 자동으로 비대상</span>
            </label>
            <textarea className="input mono" id="o-na" rows={5} value={f.na} onChange={(e) => p.onForm({ na: e.target.value })} />
            <span className="help">
              검수 기준의 <Link to="/rules">표준 제외 규칙</Link>을 기본값으로 가져옵니다. 여기서 고친 규칙은 이번 분석에만 씁니다.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- ② 분석 결과 ---------- */

export function ResultPane(p: {
  rows: readonly TermRow[];
  basis: TermOptions['basis'];
  domains: Readonly<Record<string, { name: string }>>;
  filter: TermState | null;
  onFilter: (s: TermState | null) => void;
  inc: (r: TermRow) => boolean;
  onInc: (keys: string[], on: boolean) => void;
  onOpen: (key: string) => void;
  isCtx: (r: TermRow) => boolean;
}) {
  const cnt = (s: TermState) => p.rows.filter((r) => r.state === s).length;
  const states = statesOf(p.rows);
  const vis = p.filter ? p.rows.filter((r) => r.state === p.filter) : p.rows;
  const can = vis.filter((r) => r.actionable);
  const m = useMore(vis.length, vis.findIndex(p.isCtx));
  const onKey = (e: React.KeyboardEvent<HTMLTableRowElement>, r: TermRow) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const sib = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
      (sib as HTMLElement | null)?.focus();
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      p.onOpen(r.key);
    } else if (e.key === ' ') {
      e.preventDefault();
      if (r.actionable) p.onInc([r.key], !p.inc(r));
    }
  };
  return (
    <section className="tw-pane" id="p2" aria-labelledby="h-p2">
      <div className="pad u-pb-0">
        <Heading n={2}>② 분석 결과</Heading>
        <div className="mline" id="r-sum">
          <span>
            <b>{p.rows.length}</b>분석
          </span>
          {states.map((s) => (
            <span key={s}>
              <b>{cnt(s)}</b>
              {STATE[s].label}
            </span>
          ))}
          <span>
            <b>{p.rows.filter(p.inc).length}</b>포함
          </span>
        </div>
      </div>
      <div className="toolbar" id="r-chips" role="group" aria-label="상태로 거르기">
        {([null, ...states] as Array<TermState | null>).map((s) => (
          <button key={s ?? 'all'} type="button" className={`chip${p.filter === s ? ' on' : ''}`} data-f={s ?? ''} aria-pressed={p.filter === s} onClick={() => p.onFilter(s)}>
            {s ? STATE[s].label : '전체'} <span className="n">{s ? cnt(s) : p.rows.length}</span>
          </button>
        ))}
        <span className="grow" />
        <span className="caption muted">체크한 행이 ④ 용어 등록·⑤ 모델 반영 대상 · 행을 열어 분해 대안 확인</span>
      </div>
      <div className="tw-x" id="r-wrap">
        <table className="tbl tw-tbl flat" id="r-tbl">
          <thead>
            <tr>
              <th>
                <AllBox id="r-all" label="보이는 행 중 처리할 수 있는 행 모두 포함" n={can.length} on={can.filter(p.inc).length} onChange={(on) => p.onInc(can.map((r) => r.key), on)} />
              </th>
              <th>상태</th>
              <th>테이블</th>
              <th>현재 이름</th>
              <th>현재 물리명</th>
              <th>최적 후보 용어</th>
              <th>약어(물리명)</th>
              <th>도메인</th>
              <th className="num">점수</th>
              <th>근거</th>
              <th>
                <span className="sr-only">단어 구성</span>
              </th>
            </tr>
          </thead>
          <tbody id="r-rows">
            {vis.slice(0, m.shown).map((r) => {
              const a = r.alts[0];
              const why = whyOf(r, p.basis);
              const dom = r.kind === 'entity' ? '엔터티 용어' : a?.domainId ? (p.domains[a.domainId]?.name ?? a.domainId) : null;
              return (
                <tr key={r.key} tabIndex={0} data-key={r.key} className={[r.state === 'na' || r.state === 'ex' ? 'row-mute' : '', p.isCtx(r) ? 'thl' : ''].filter(Boolean).join(' ') || undefined} onKeyDown={(e) => onKey(e, r)}>
                  <td>
                    <input type="checkbox" checked={p.inc(r)} disabled={!r.actionable} aria-label={`${r.entityName}.${r.name} 포함`} onChange={(e) => p.onInc([r.key], e.target.checked)} />
                  </td>
                  <td>
                    <StateBadge s={r.state} />
                    {r.state === 'std' && r.actionable && <span className="sub2">사전에 있음 · 모델 반영 필요</span>}
                  </td>
                  <td>
                    {r.entityName}
                    {r.kind === 'entity' && <span className="muted"> · 테이블명</span>}
                  </td>
                  <td className="tw-nm" title={r.name}>
                    {r.name}
                  </td>
                  <td className="mono tw-ph" title={r.phys || '—'}>
                    {r.phys || '—'}
                  </td>
                  <td>
                    {a ? (
                      <>
                        {a.term} <Sus a={a} />
                      </>
                    ) : (
                      <span className="faint">후보 없음</span>
                    )}
                  </td>
                  <td className="mono tw-ph" title={a?.phys}>
                    {a?.phys}
                  </td>
                  <td className="mono">{a && dom ? dom : <span className="faint">—</span>}</td>
                  <td className="num mono">{a?.score}</td>
                  <td className="tw-why" title={why}>
                    <span className="clamp">{why}</span>
                  </td>
                  <td>
                    <button type="button" className="btn sm ghost" onClick={() => p.onOpen(r.key)}>
                      대안 {r.altTotal}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!vis.length && (
              <tr className="er none">
                <td colSpan={11}>이 상태의 항목이 없습니다</td>
              </tr>
            )}
          </tbody>
        </table>
        {m.left > 0 && (
          <div className="pad">
            <button type="button" className="btn sm" onClick={m.more}>
              나머지 {m.left.toLocaleString('ko-KR')}건 더 보기
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- ③ 단어 구성 ---------- */

export interface WordEdit {
  at: number | null;
  setAt: (i: number | null) => void;
  /** 다른 단어로 바꾸기 — 끝나면 true */
  swap: (i: number, w: string) => void;
  /** 새 단어로 지정 · 약어 바꾸기 — 틀리면 false(칸에 초점) */
  setNew: (w: string, abbr: string) => boolean;
  unsetNew: (w: string) => void;
  suggest: (w: string) => string;
  search: (q: string) => Promise<Array<{ name: string; tip: string }>>;
}
export function WordsPane(p: {
  rows: readonly TermRow[];
  inc: (r: TermRow) => boolean;
  onInc: (keys: string[], on: boolean) => void;
  listAll: boolean;
  onListAll: (on: boolean) => void;
  current: string | null;
  onCurrent: (key: string) => void;
  options: TermOptions;
  domains: Readonly<Record<string, { name: string }>>;
  types: ReadonlyMap<string, ItemType>;
  onPick: (r: TermRow, a: TermAlt) => void;
  edit: WordEdit;
}) {
  const list = p.listAll ? p.rows : p.rows.filter(p.inc);
  const cur = list.find((r) => r.key === p.current) ?? list[0] ?? p.rows.find((r) => r.key === p.current) ?? p.rows[0] ?? null;
  const m = useMore(list.length, list.findIndex((r) => r.key === cur?.key));
  const move = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const to = list[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!to) return;
    p.onCurrent(to.key);
    focusSoon(`#l-items ${attrSel('data-li', to.key)}`);
  };
  return (
    <section className="tw-pane tw-words" id="p3" aria-labelledby="h-p3">
      <div className="tw-list">
        <div className="tw-lhead">
          <Heading n={3} cls=" u-m-0">
            ③ 단어 구성
          </Heading>
          <span className="grow" />
          <span className="seg" role="group" aria-label="목록 범위">
            <button type="button" id="l-inc" className={p.listAll ? '' : 'on'} aria-pressed={!p.listAll} onClick={() => p.onListAll(false)}>
              포함한 항목
            </button>
            <button type="button" id="l-all" className={p.listAll ? 'on' : ''} aria-pressed={p.listAll} onClick={() => p.onListAll(true)}>
              전체
            </button>
          </span>
        </div>
        <ul id="l-items" aria-label="분석 항목">
          {list.slice(0, m.shown).map((r, i) => (
            <li key={r.key}>
              <button type="button" className="tw-li" data-li={r.key} aria-current={r.key === cur?.key} onClick={() => p.onCurrent(r.key)} onKeyDown={(e) => move(e, i)}>
                <span>{`${r.entityName}.${r.kind === 'entity' ? '(테이블명)' : r.name}`}</span>
                <span className="l2">
                  <StateBadge s={r.state} />
                  {r.alts[0] && <span className="mono">{r.alts[0].phys}</span>}
                  {!p.inc(r) && <span className="faint">· 미포함</span>}
                </span>
              </button>
            </li>
          ))}
          {m.left > 0 && (
            <li className="u-p-16">
              <button type="button" className="btn sm" onClick={m.more}>
                나머지 {m.left.toLocaleString('ko-KR')}건 더 보기
              </button>
            </li>
          )}
          {!list.length && <li className="caption muted u-p-16">포함한 항목이 없습니다 — [전체]를 누르세요</li>}
        </ul>
      </div>
      <div className="tw-detail" id="d-box">
        {cur ? <Detail {...p} r={cur} /> : <div className="empty">항목을 고르세요</div>}
      </div>
    </section>
  );
}

function Detail(p: Parameters<typeof WordsPane>[0] & { r: TermRow }) {
  const { r, options: o } = p;
  const c = r.alts[0];
  const t = p.types.get(itemKey(r));
  const type = r.kind === 'attr' && t ? typeLabel(t.t, t.len, t.scale) : '';
  const ep = c && p.edit.at !== null ? c.parts[p.edit.at] : undefined;
  const close = () => {
    const i = p.edit.at;
    p.edit.setAt(null);
    if (i !== null) focusSoon(`#d-box [data-pi="${i}"]`);
  };
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape' && p.edit.at !== null) close();
      }}
    >
      <div className="flex u-mb-4">
        <h3 className="u-fs-16 u-fw-600 u-m-0">{r.entityName + (r.kind === 'entity' ? ' · 테이블명' : ` . ${r.name}`)}</h3>
        <StateBadge s={r.state} />
        {r.state !== 'suspect' && <Sus a={c} />}
        <span className="grow" />
        <label className="flex caption">
          <input type="checkbox" id="d-inc" checked={p.inc(r)} disabled={!r.actionable} onChange={(e) => p.onInc([r.key], e.target.checked)} /> ④·⑤에 포함
        </label>
      </div>
      <div className="caption muted u-mb-16">
        현재 물리명 <span className="mono">{r.phys || '—'}</span>
        {type && (
          <>
            {' '}
            · 타입 <span className="mono">{type}</span>
          </>
        )}
        {` · ${o.basis === 'physical' ? '물리명' : '논리명'} 기준 · 대안 ${r.altTotal}개 중 ${Math.min(o.max, r.altTotal)}개 표시(최대 결과 수 ${o.max})`}
      </div>
      <div className="tw-legend u-mb-12">
        <span>범례</span>
        <span className="badge b-success">공통표준 단어</span>
        <span className="badge b-info">기관 단어</span>
        <span className="badge">신청 중</span>
        <span className="badge b-violet">새 단어</span>
        <span className="badge b-warning tw-unk">(미등록)</span>
        <span className="badge b-danger">사용 불가·1음절 의심</span>
      </div>
      <div role="radiogroup" aria-label="분해 대안">
        {altList(r).map((a, k) => (
          <label key={a.parts.map((x) => x.w).join('+')} className={`tw-alt${a === c ? ' on' : ''}`}>
            <input type="radio" name="alt" checked={a === c} aria-label={`대안 ${k + 1}: ${a.parts.map((x) => (x.kind === 'unknown' ? '미등록 ' : '') + x.w).join(' + ')} · 점수 ${a.score}`} onChange={() => p.onPick(r, a)} />
            <span>
              <Parts parts={a.parts} />
              <span className="meta u-mt-4 u-flex u-gap-8 u-wrap">
                <span>{a.term}</span>
                <span className="mono">{a.phys}</span>
                <span className="mono">{r.kind === 'entity' ? '엔터티 용어' : a.domainId ? (p.domains[a.domainId]?.name ?? a.domainId) : '도메인 미정'}</span>
                {a.edited && <span className="badge">직접 고침</span>}
              </span>
              <span className="meta">{a.why}</span>
            </span>
            <span className="sc" title="점수">
              {a.score}
            </span>
          </label>
        ))}
        {!r.alts.length && <div className="empty">분해 대안이 없습니다 — 물리명이 없으면 논리명 기준으로 분석하세요</div>}
      </div>
      {c && (
        <>
          <div className="section-t u-mt-16">선택한 분해 고치기</div>
          <div className="caption muted u-mb-8">조각을 눌러 다른 단어로 바꾸거나, 미등록 조각을 새 단어로 지정합니다. 새 단어는 같은 조각이 있는 모든 항목에 적용됩니다.</div>
          <Parts
            parts={c.parts}
            edit={{
              at: p.edit.at,
              onPick: (i) => {
                const open = p.edit.at !== i;
                p.edit.setAt(open ? i : null);
                focusSoon(open ? '#d-word' : `#d-box [data-pi="${i}"]`);
              },
            }}
          />
          {ep && <PartEdit key={`${r.key}:${p.edit.at}:${ep.w}`} part={ep} at={p.edit.at!} edit={p.edit} onClose={close} />}
        </>
      )}
    </div>
  );
}

function PartEdit({ part: x, at, edit, onClose }: { part: TermPart; at: number; edit: WordEdit; onClose: () => void }) {
  const isNew = x.kind === 'new';
  const [word, setWord] = useState('');
  const [abbr, setAbbr] = useState(isNew ? x.abbr : edit.suggest(x.w));
  const [hits, setHits] = useState<Array<{ name: string; tip: string }>>([]);
  const { search } = edit;
  useEffect(() => {
    const q = word.trim();
    if (!q) return;
    let on = true;
    const t = setTimeout(() => void search(q).then((xs) => on && setHits(xs)), 250);
    return () => {
      on = false;
      clearTimeout(t);
    };
    // search는 화면이 그릴 때마다 새로 만들어진다 — 글자가 바뀔 때만 찾는다
  }, [word]);
  const swap = () => (word.trim() ? edit.swap(at, word.trim()) : focusSoon('#d-word'));
  const setNew = () => {
    if (!edit.setNew(x.w, abbr)) focusSoon('#d-abbr');
  };
  const enter = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    fn();
  };
  const src = x.src === 'common' ? '공통 ' : x.src === 'org' ? '기관 ' : x.kind === 'pending' ? '신청 중 ' : '';
  return (
    <div className="tw-edit" id="d-edit">
      <div className="caption u-mb-8">
        <b>‘{x.w}’</b> {x.kind === 'unknown' ? '— 사전에 없는 조각입니다' : isNew ? `— 새 단어(약어 ${x.abbr})` : `— ${src}단어 ${x.abbr}`}
        {x.w.length === 1 && x.kind !== 'unknown' && (
          <>
            {' '}
            · <span className="u-danger">1음절 단어 — 앞뒤 조각과 합친 단어인지 확인</span>
          </>
        )}
      </div>
      <div className="row u-mb-8">
        <label className="caption" htmlFor="d-word">
          다른 단어로 바꾸기
        </label>
        <input className="input" id="d-word" list="lex" placeholder="단어 검색" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={enter(swap)} />
        <datalist id="lex">
          {hits.map((h) => (
            <option key={h.name} value={h.name}>
              {h.tip}
            </option>
          ))}
        </datalist>
        <button type="button" className="btn sm" id="d-swap" onClick={swap}>
          바꾸기
        </button>
      </div>
      {(x.kind === 'unknown' || isNew) && (
        <div className="row">
          <label className="caption" htmlFor="d-abbr">
            새 단어 약어
          </label>
          <input className="input mono" id="d-abbr" placeholder="예: RCPNT" value={abbr} onChange={(e) => setAbbr(e.target.value)} onKeyDown={enter(setNew)} />
          <button type="button" className="btn sm" id="d-new" onClick={setNew}>
            {isNew ? '약어 바꾸기' : '새 단어로 지정'}
          </button>
          {isNew && (
            <button type="button" className="btn sm ghost" id="d-unnew" onClick={() => edit.unsetNew(x.w)}>
              새 단어 지정 취소
            </button>
          )}
          <span className="caption muted">제안 약어는 후보 큐·유사 사례에서 가져옵니다</span>
        </div>
      )}
      <div className="row u-mt-8">
        <button type="button" className="btn sm ghost" id="d-close" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}

/* ---------- ④ 용어 등록 ---------- */

/** 처리 단추를 막는 까닭 — hidden 역할 없음(숨김) · why 지금만 못 함(흐리게 + 이유) */
export interface Deny {
  hidden: boolean;
  why: string | null;
}
export function RegisterPane(p: {
  rows: readonly TermRow[];
  items: readonly RegItem[];
  on: (x: RegItem) => boolean;
  onCheck: (keys: string[], on: boolean) => void;
  deny: Deny;
  busy: boolean;
  onBasket: () => void;
  onCand: () => void;
  onReq: () => void;
  dictHref: string;
  candHref: string;
}) {
  const s = regSum(p.rows, p.items);
  const free = p.items.filter((x) => !x.open);
  const sel = free.filter(p.on);
  const reqable = sel.some((x) => !x.unknown);
  const onlyUnknown = sel.length > 0 && !reqable;
  const btn = (id: string, label: ReactNode, off: boolean, fn: () => void) =>
    p.deny.hidden ? null : (
      <button
        type="button"
        className="btn sm"
        id={id}
        disabled={!p.deny.why && (off || p.busy)}
        aria-disabled={p.deny.why ? true : undefined}
        title={p.deny.why ?? undefined}
        aria-describedby={p.deny.why || (onlyUnknown && off) ? 'g-why' : undefined}
        onClick={fn}
      >
        {label}
      </button>
    );
  return (
    <section className="tw-pane pad" id="p4" aria-labelledby="h-p4">
      <Heading n={4}>④ 용어 등록</Heading>
      <div className="caption muted u-mb-8">②에서 포함한 항목의 선택한 분해로 계산합니다. 사전에 이미 있는 용어는 할 일이 없습니다.</div>
      <div className="mline" id="g-sum">
        <span>
          <b>{s.word}</b>새 단어
        </span>
        <span>
          <b>{s.term}</b>새 용어
        </span>
        <span>
          <b>{s.unknown}</b>미등록 단어(후보만)
        </span>
        <span>
          <b>{s.have}</b>사전에 있음 — 할 일 없음
        </span>
        {s.blocked > 0 && (
          <span>
            <b>{s.blocked}</b>용어 신청 불가(미등록·사용 불가 단어 남음)
          </span>
        )}
      </div>
      <div className="tw-bar">
        <b className="u-fs-14" id="g-n" aria-live="polite">
          {sel.length ? `${sel.length}건 선택` : <span className="muted u-fw-400">처리할 항목을 고르세요</span>}
        </b>
        <span className="grow" />
        {!p.deny.hidden && (p.deny.why || onlyUnknown) && (
          <span className="caption muted" id="g-why">
            {p.deny.why ?? '미등록 단어는 바구니·신청 대신 후보 큐로 보냅니다'}
          </span>
        )}
        {btn(
          'g-basket',
          <>
            <Icon name="plus" />
            바구니에 담기
          </>,
          !reqable,
          p.onBasket,
        )}
        {btn('g-cand', '후보 큐로', !sel.length, p.onCand)}
        {btn('g-req', '바로 신청', !reqable, p.onReq)}
      </div>
      <table className="tbl box">
        <thead>
          <tr>
            <th>
              <AllBox id="g-all" label="처리할 수 있는 항목 모두 선택" n={free.length} on={sel.length} onChange={(on) => p.onCheck(free.map((x) => x.key), on)} />
            </th>
            <th>구분</th>
            <th>이름</th>
            <th>약어</th>
            <th>도메인</th>
            <th>쓰는 곳</th>
            <th>상태</th>
          </tr>
        </thead>
        <tbody id="g-rows">
          {p.items.map((x) => (
            <tr key={x.key} data-key={x.key} className={x.open ? 'row-mute' : undefined}>
              <td>
                <input type="checkbox" checked={!x.open && p.on(x)} disabled={x.open} aria-label={`${x.name} 선택`} onChange={(e) => p.onCheck([x.key], e.target.checked)} />
              </td>
              <td>{x.label}</td>
              <td>
                {x.name}
                {x.kind !== 'word' && (
                  <span className="sub2">
                    <Parts parts={x.parts} />
                  </span>
                )}
              </td>
              <td className="mono">{x.abbr || '—'}</td>
              <td className="mono">{x.dom}</td>
              <td className="wrap caption">{x.where}</td>
              <td>
                <span className={`badge ${x.tag.cls}`}>{x.tag.text}</span>
              </td>
            </tr>
          ))}
          {!p.items.length && (
            <tr className="er done">
              <td colSpan={7}>
                <span className="et">등록할 단어·용어가 없습니다</span>
                {s.have > 0 && `포함한 항목의 용어 ${s.have}개는 이미 사전에 있습니다. `}⑤에서 모델에 반영하세요.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="caption muted u-mt-8">
        바구니는 <Link to={p.dictHref}>표준 사전</Link>의 [바구니]에서 이어서 신청합니다. 후보 큐는 DA가 검토합니다(<Link to={p.candHref}>후보 큐</Link>).
      </div>
    </section>
  );
}

export function RequestDialog(p: { items: ReadonlyArray<{ kind: string; name: string }>; hasUnknown: boolean; busy: boolean; onClose: () => void; onGo: (why: string) => void }) {
  const [why, setWhy] = useState('');
  const ok = !!why.trim();
  return (
    <Dialog
      labelledBy="rq-t"
      onClose={p.onClose}
      head={<h3 id="rq-t">{`바로 신청 (${p.items.length}건)`}</h3>}
      foot={
        <>
          {!ok && (
            <span className="caption muted" id="rq-need">
              사유를 입력해야 합니다
            </span>
          )}
          <button type="button" className="btn" onClick={p.onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="rq-go" disabled={!ok || p.busy} aria-describedby={ok ? undefined : 'rq-need'} onClick={() => p.onGo(why.trim())}>
            신청
          </button>
        </>
      }
    >
      <div className="caption u-mb-8" id="rq-list">
        {p.items.map((x, i) => (
          <Fragment key={i}>
            <span className="badge">{`${x.kind} ${x.name}`}</span>{' '}
          </Fragment>
        ))}
        {p.hasUnknown && <div className="caption muted u-mt-8">미등록 단어는 신청에서 빠집니다(후보 큐로 보내세요).</div>}
      </div>
      <div className="field">
        <label htmlFor="rq-why">
          신청 사유 * <span className="faint">결재 문서 1건으로 만들어집니다</span>
        </label>
        <textarea className="input" id="rq-why" rows={3} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} />
      </div>
      <div className="caption muted">같은 신청 안에서 새 단어 → 용어 순서로 정렬합니다. 신청 뒤 ⑤에서 이 용어를 쓰는 항목은 ‘신청 중’으로 반영됩니다.</div>
    </Dialog>
  );
}

/* ---------- ⑤ 모델 반영 ---------- */

const Two = ({ v, mono }: { v: { cur: string; next: string }; mono?: boolean }) => {
  const cls = mono ? ' mono' : '';
  if (!v.next || v.next === v.cur) return <span className={cls.trim() || undefined}>{v.cur || '—'}</span>;
  return (
    <span className={`tw-cv${cls}`}>
      {v.cur ? (
        <s>
          <span className="sr-only">현재 </span>
          {v.cur}
        </s>
      ) : (
        <span className="faint">—</span>
      )}
      <b>
        <span className="sr-only">바뀜 </span>
        {v.next}
      </b>
    </span>
  );
};
export function ApplyPane(p: {
  rows: readonly ApplyRow[];
  sum: ReturnType<typeof modelSum>;
  stale: Readonly<Record<string, Stale>>;
  on: (x: ApplyRow) => boolean;
  onCheck: (keys: string[], on: boolean) => void;
  deny: Deny;
  loading: boolean;
  busy: boolean;
  done: boolean;
  onGo: () => void;
  children: ReactNode;
}) {
  const locked = (x: ApplyRow) => !!p.stale[x.key]?.gone || !!x.skip;
  const free = p.rows.filter((x) => !locked(x));
  const sel = p.rows.filter(p.on);
  const nStale = p.rows.filter((x) => p.stale[x.key]).length;
  const phys = sel.some((x) => x.res !== 'na' && x.phys.cur && x.phys.next !== x.phys.cur);
  const s = p.sum;
  const m = useMore(p.rows.length);
  return (
    <section className="tw-pane pad" id="p5" aria-labelledby="h-p5">
      <Heading n={5}>⑤ 모델 반영</Heading>
      <div className="caption muted u-mb-8">체크한 행만 작업 버전에 반영합니다. 신청 중인 용어는 ‘신청 중’ 상태로, 미등록 단어가 남은 항목은 이름만 맞추고 미등록으로 남습니다.</div>
      <div className="mline" id="m-sum">
        <span>
          <b>{s.on}</b>반영할 행
        </span>
        <span>
          <b>{s.ok}</b>표준
        </span>
        <span>
          <b>{s.req}</b>신청 중
        </span>
        <span>
          <b>{s.name}</b>이름만 맞춤(미등록·신청 전)
        </span>
        <span>
          <b>{s.na}</b>비대상
        </span>
        <span>
          <b>{s.skip}</b>제외
        </span>
        {nStale > 0 && (
          <span>
            <b>{s.kept}</b>재검토로 남김
          </span>
        )}
      </div>
      {nStale > 0 && !p.done && (
        <div className="banner warning u-mb-8" id="m-rev" role="status" tabIndex={-1}>
          <Icon name="warn" />
          <div className="grow">
            <b>분석한 뒤에 바뀐 대상 {nStale}건 — 재검토</b> · 다른 사람이 저장한 값이 분석 때와 다릅니다. 덮어쓰지 않도록 <b>기본으로 빼 두었습니다</b> — 아래 ‘그사이 바뀜’ 행을 확인하고 체크한 것만 반영합니다. 바뀌지 않은 대상은 그대로 반영됩니다.
          </div>
        </div>
      )}
      <table className="tbl box">
        <thead>
          <tr>
            <th>
              <AllBox id="m-all" label="모두 반영" n={free.length} on={free.filter(p.on).length} disabled={p.done} onChange={(on) => p.onCheck(free.map((x) => x.key), on)} />
            </th>
            <th>테이블</th>
            <th>논리명</th>
            <th>물리명</th>
            <th>타입</th>
            <th>반영 뒤 상태</th>
          </tr>
        </thead>
        <tbody id="m-rows">
          {p.rows.slice(0, m.shown).map((x, i) => {
            const st = p.stale[x.key];
            const on = p.on(x);
            const why = st || x.skip ? `m-why-${i}` : undefined;
            const term = x.row.alts[0]?.term;
            return (
              <tr key={x.key} data-key={x.key} className={on ? undefined : 'row-mute'}>
                <td>
                  <input type="checkbox" checked={on} disabled={p.done || locked(x)} aria-describedby={why} aria-label={`${x.row.entityName}.${x.row.name} 반영${st && !st.gone ? ' — 그사이 바뀐 값을 확인함' : ''}`} onChange={(e) => p.onCheck([x.key], e.target.checked)} />
                </td>
                <td>
                  {x.row.entityName}
                  {x.row.kind === 'entity' && <span className="muted"> · 테이블명</span>}
                </td>
                <td>
                  <Two v={x.name} />
                  {x.row.kind === 'entity' && term && term !== x.row.name && <span className="sub2">{`테이블 이름은 모델에서 바꿉니다(제안 ${term})`}</span>}
                </td>
                <td>
                  <Two v={x.phys} mono />
                </td>
                <td>
                  <Two v={x.type} mono />
                </td>
                <td>
                  <span className={`badge ${x.cls}`}>{x.label}</span>
                  {x.sub && <span className="sub2">{x.sub}</span>}
                  {why && (
                    <span className="sub2" id={why}>
                      {st && <span className="badge b-warning">그사이 바뀜</span>}{' '}
                      {x.skip
                        ? `${x.skip} — 반영할 수 없습니다`
                        : st!.gone
                          ? '대상이 지워짐 — 반영할 수 없습니다'
                          : st!.fields.map((f, k) => (
                              <Fragment key={f.key}>
                                {k > 0 && ' · '}
                                {f.label} <s>{f.was}</s> → <b>{f.now}</b>
                              </Fragment>
                            ))}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          {!p.rows.length && (
            <tr className="er done">
              <td colSpan={6}>
                {p.loading ? (
                  '불러오는 중…'
                ) : (
                  <>
                    <span className="et">반영할 변경이 없습니다</span>포함한 항목이 이미 모델과 같습니다. ②에서 포함할 항목을 고르세요.
                  </>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {m.left > 0 && (
        <button type="button" className="btn sm u-mt-8" onClick={m.more}>
          나머지 {m.left.toLocaleString('ko-KR')}건 더 보기
        </button>
      )}
      <div className="tw-bar">
        <span className="caption muted" id="m-note">
          {phys ? '물리명이 바뀌는 행은 다음 DDL 출력에서 변경분(ALTER)으로 나갑니다' : ''}
        </span>
        <span className="grow" />
        {!p.deny.hidden && p.deny.why && !p.done && (
          <span className="caption muted" id="m-why">
            {p.deny.why}
          </span>
        )}
        {!p.deny.hidden && (
          <button
            type="button"
            className={`btn sm${p.done ? '' : ' primary'}${p.busy ? ' loading' : ''}`}
            id="m-go"
            disabled={p.done || (!p.deny.why && (!sel.length || p.busy || p.loading))}
            aria-disabled={p.deny.why ? true : undefined}
            aria-describedby={p.deny.why ? 'm-why' : undefined}
            title={p.deny.why ?? undefined}
            onClick={p.onGo}
          >
            모델에 반영
          </button>
        )}
      </div>
      <div id="m-done">{p.children}</div>
    </section>
  );
}
