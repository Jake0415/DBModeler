/**
 * 엔터티 패널 ‘속성’ 탭 — 목업 attrGrid 982 ~ 1047줄(LG-R01 · BH-model-251 ~ 290).
 * 표: 상태 점 · PK 확인란 · 속성명(둘째 줄 물리명) · 도메인 · 필수. 행 ↑↓ Home End 선택 · F2 이름(캔버스 입력) · Alt+↑↓ 순서 · Space PK · N 필수 · Enter 상세로 · Delete 지움.
 * PK · 필수 잠김 · 지움 영향은 hooks.keyOps(기본 = 자식 없는 속성의 PK만 — FK가 걸린 경우는 406c가 채움). 영향 없는 속성은 바로 지우고 [실행 취소].
 * 상세: 물리명 · 타입(타입 매핑 목록 — 표준 외 타입을 고르면 도메인을 비움) · 길이 · 소수점(숫자 검사) · 정의(칸 밖에서 저장 · Esc 되돌림) · 필수(잠기면 이유 글).
 * 기본값(286 ~ 288)은 model-doc 속성에 칸이 없어 넣지 않는다(판정 함수 normalizeDefault만 — 계약 후보로 보고).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { canUser } from '@neodb/rules';
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';
import { useToday } from '../../../context';
import { meToActor, rulesCtxFor } from '../../../session/access';
import { josa } from '../../system/areaRules';
import { useTypeMap } from '../../system/useCatalog';
import * as ed from '../edits';
import { parseLength } from '../modelRules';
import { hooks, type ModelCtx } from '../registry';
import { Link } from 'react-router';
import { STD_JUDGE_LABEL, STD_REASON_LABEL } from '@neodb/domain';
import { StdDot, stdUrl, useEntityJudge } from '../../standardize/pn33';
import type { StdAlignRow } from '../../standardize/port';

const jr = (w: string, p: '을/를' | '이/가' | '은/는') => josa(w, p).slice(w.length);

export function AttrTab({ ctx, entity: e }: { ctx: ModelCtx; entity: EntitySnap }) {
  const today = useToday();
  const ro = ctx.access.state !== 'show' || !!e.ref;
  // PN-33 — 열린 엔터티의 서버 판정(속성 상태 점 · 상세의 표준 상태 · [표준 맞추기])
  const jm = useEntityJudge(ctx.area.id, ctx.area.version.ver, e.ref ? null : e.id);
  const fk = new Set(ctx.items.relations.filter((r) => r.to === e.id).flatMap((r) => r.fk.map((p) => p.child)));
  const sel = e.attrs.find((a) => a.id === ctx.selAttr) ?? null;
  const [pend, setPend] = useState<{ aid: string; why: string; kind?: 'pkoff' | 'del' } | null>(null);
  const ask = (p: { kind: 'pkoff' | 'del'; aid: string }) => setPend({ aid: p.aid, why: '', kind: p.kind });
  const [live, setLive] = useState('');
  const tbody = useRef<HTMLTableSectionElement>(null);
  const domRef = useRef<HTMLSelectElement>(null);
  const editing = ctx.state.others.find((o) => o.editing === e.id && o.mode === 'edit');
  const types = useTypeMap(ctx.system.code).data?.types ?? [];
  const actor = meToActor(ctx.me);
  const rctx = rulesCtxFor(actor, today);

  useEffect(() => {
    if (ctx.selAttr) tbody.current?.querySelector<HTMLElement>(`tr[data-a="${CSS.escape(ctx.selAttr)}"]`)?.focus();
  }, [ctx.selAttr]);

  const guard = () => !ro && ctx.actions.guard();
  const del = (a: AttrSnap) => {
    if (!guard()) return;
    if (hooks.keyFlow?.remove(ctx, e, a, ask)) return;
    const why = hooks.keyOps.deleteImpact(e, a, ctx.items);
    if (why) return setPend({ aid: a.id, why });
    doDel(a);
  };
  const doDel = (a: AttrSnap) => {
    setPend(null);
    ed.deleteAttr(ctx.doc, e.id, a.id, ctx.me.id);
    ctx.actions.selectAttr(null);
    ctx.actions.edited(`‘${a.name}’${jr(a.name, '을/를')} 삭제했습니다`);
  };
  const togglePk = (a: AttrSnap) => {
    if (!guard()) return;
    const why = hooks.keyOps.pkLock(e, a, ctx.items);
    if (why) return ctx.actions.toast(why, 'info');
    if (hooks.keyFlow?.setPk(ctx, e, a, ask)) return;
    ed.setAttr(ctx.doc, e.id, a.id, a.pk ? { pk: false } : { pk: true, nn: true });
  };
  const toggleNn = (a: AttrSnap) => {
    if (!guard()) return;
    const why = hooks.keyOps.nnLock(e, a, ctx.items);
    if (why) return ctx.actions.toast(why, 'info');
    ed.setAttr(ctx.doc, e.id, a.id, { nn: !a.nn });
    setLive(`${a.name} 필수 ${a.nn ? '끔' : '켬'}`);
  };
  const move = (a: AttrSnap, dir: -1 | 1) => {
    if (!guard()) return;
    if (ed.moveAttr(ctx.doc, e.id, a.id, dir) === 'edge') {
      ctx.actions.toast(`${a.pk ? '식별자는 식별자끼리' : '일반 속성은 일반 속성끼리'} 순서를 바꿉니다 — 맨 ${dir < 0 ? '위' : '아래'}입니다`, 'info');
      return;
    }
    const grp = e.attrs.filter((x) => x.pk === a.pk);
    setLive(`${a.name} ${grp.indexOf(a) + 1 + dir}번째로 이동`);
  };
  const onRowKey = (ev: KeyboardEvent<HTMLTableRowElement>, a: AttrSnap, i: number) => {
    const k = ev.key;
    const go = (j: number) => {
      const b = e.attrs[Math.max(0, Math.min(e.attrs.length - 1, j))];
      if (b) ctx.actions.selectAttr(b.id);
    };
    if (ev.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
      ev.preventDefault();
      return move(a, k === 'ArrowUp' ? -1 : 1);
    }
    if (ev.altKey && k === 'Enter') {
      ev.preventDefault();
      return ctx.actions.startAttr(e.id);
    }
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End') {
      ev.preventDefault();
      return go(k === 'ArrowDown' ? i + 1 : k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : e.attrs.length - 1);
    }
    if (k === 'Enter') {
      ev.preventDefault();
      if (ctx.selAttr !== a.id) return ctx.actions.selectAttr(a.id);
      return domRef.current?.focus();
    }
    if (ro) return;
    if (k === 'F2') {
      ev.preventDefault();
      return ctx.actions.renameAttr(e.id, a.id);
    }
    if (k === ' ') {
      ev.preventDefault();
      return togglePk(a);
    }
    if (k === 'n' || k === 'N') {
      ev.preventDefault();
      return toggleNn(a);
    }
    if (k === 'Delete') {
      ev.preventDefault();
      return del(a);
    }
    if (k === 'Insert') {
      ev.preventDefault();
      return ctx.actions.startAttr(e.id);
    }
  };
  const L = ctx.layout !== 'P';
  return (
    <div onKeyDown={(ev) => ev.stopPropagation()}>
      {editing && (
        <div className="banner info u-mb-8" role="status">
          {josa(editing.name, '이/가')} 이 엔터티를 편집 중입니다. 같이 고칠 수 있고, 같은 칸을 동시에 고치면 마지막 입력이 남습니다.
        </div>
      )}
      <table className="tbl ag" aria-label={`${L ? '속성' : '컬럼'} 편집 — ↑↓ 행 이동`}>
        <thead>
          <tr>
            <th className="ag-st">
              <span className="sr-only">상태</span>
            </th>
            <th className="ag-c" title="식별자(Primary Key)">
              PK
            </th>
            <th>
              {L ? '속성명' : '컬럼명'} <span className="faint u-fw-400">{L ? '/ 물리명' : '/ 논리명 · 타입'}</span>
            </th>
            <th className="ag-d">도메인</th>
            <th className="ag-c" title="필수">
              필수
            </th>
          </tr>
        </thead>
        <tbody ref={tbody}>
          {e.attrs.map((a, i) => {
            const on = a.id === ctx.selAttr;
            const lp = hooks.keyOps.pkLock(e, a, ctx.items), ln = hooks.keyOps.nnLock(e, a, ctx.items);
            const isFk = fk.has(a.id);
            return (
              <tr
                key={a.id}
                data-a={a.id}
                tabIndex={(ctx.selAttr ? on : i === 0) ? 0 : -1}
                aria-selected={on}
                className={on ? 'hl' : undefined}
                aria-label={`${a.name}${a.pk ? ', PK' : ''}${isFk ? ', FK' : ''}`}
                onClick={() => ctx.actions.selectAttr(a.id)}
                onDoubleClick={() => !ro && ctx.actions.renameAttr(e.id, a.id)}
                onKeyDown={(ev) => onRowKey(ev, a, i)}
              >
                <td className="ag-st">
                  <StdDot row={jm.get(a.id)} />
                </td>
                <td className="ag-c">
                  <input type="checkbox" tabIndex={-1} aria-label={`${a.name} 식별자(PK)`} checked={a.pk} disabled={ro || !!lp} title={lp ?? '식별자(PK)'} onChange={() => togglePk(a)} />
                </td>
                <td className="ag-n">
                  <span className={isFk ? 'fkm' : ''}>{L ? a.name : a.phys}</span>
                  {isFk && <span className="faint"> (FK)</span>}
                  <span className="s2">{L ? a.phys : `${a.name} · ${a.type ?? ''}`}</span>
                </td>
                <td className="ag-d">
                  <span className="ag-fix">{a.dom ?? '—'}</span>
                </td>
                <td className="ag-c">
                  <input type="checkbox" tabIndex={-1} aria-label={`${a.name} 필수`} checked={a.nn || a.pk} disabled={ro || !!ln} title={ln ?? '필수'} onChange={() => toggleNn(a)} />
                </td>
              </tr>
            );
          })}
          {!e.attrs.length && (
            <tr>
              <td colSpan={5} className="muted">
                속성이 없습니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {!ro && (
        <div className="flex u-mt-8">
          <button type="button" className="btn sm" id="rp-add" onClick={() => ctx.actions.startAttr(e.id)}>
            {L ? '속성' : '컬럼'} 추가 (Alt+Enter)
          </button>
          <span className="grow" />
          <span className="caption muted">입력하면 표준 용어를 바로 제안합니다</span>
        </div>
      )}
      {pend && (() => {
        const a = e.attrs.find((x) => x.id === pend.aid);
        if (!a) return null;
        const KB = hooks.keyFlow?.Band;
        if (pend.kind && KB) return <KB ctx={ctx} e={e} a={a} kind={pend.kind} close={() => setPend(null)} />;
        const cancel = () => {
          setPend(null);
          tbody.current?.querySelector<HTMLElement>(`tr[data-a="${CSS.escape(a.id)}"]`)?.focus();
        };
        return (
          <div className="banner warning ag-pend" role="alert" onKeyDown={(ev) => ev.key === 'Escape' && cancel()}>
            <div className="grow">
              <b>
                ‘{a.name}’{jr(a.name, '을/를')} 삭제할까요?
              </b>
              <div className="caption">{pend.why}</div>
              <div className="flex u-mt-8 u-gap-8 u-wrap">
                <button type="button" className="btn sm ghost" onClick={cancel}>
                  취소 (Esc)
                </button>
                <span className="grow" />
                <button type="button" className="btn sm danger" onClick={() => doDel(a)}>
                  삭제
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {sel && !pend && <AttrDetail key={sel.id} ctx={ctx} e={e} a={sel} ro={ro} std={jm.get(sel.id)} domRef={domRef} types={types} canAdd={canUser(rctx, actor, 'type.add')} canReq={canUser(rctx, actor, 'type.request', { system: ctx.system.code })} onDel={() => del(sel)} onMove={(d) => move(sel, d)} />}
      <div className="sr-only" id="ag-live" aria-live="polite">
        {live}
      </div>
    </div>
  );
}

function AttrDetail(p: {
  ctx: ModelCtx;
  e: EntitySnap;
  a: AttrSnap;
  ro: boolean;
  std?: StdAlignRow | undefined;
  domRef: React.RefObject<HTMLSelectElement | null>;
  types: ReadonlyArray<{ ab: string; name: string; kind: string }>;
  canAdd: boolean;
  canReq: boolean;
  onDel(): void;
  onMove(d: -1 | 1): void;
}) {
  const { ctx, e, a, ro } = p;
  const [desc, setDesc] = useState(a.desc);
  const [len, setLen] = useState(a.len === null ? '' : String(a.len));
  const [scale, setScale] = useState(a.scale === null ? '' : String(a.scale));
  const [live, setLive] = useState('');
  const skipDesc = useRef(false);
  const grp = e.attrs.filter((x) => x.pk === a.pk);
  const gi = grp.indexOf(a);
  const ln = hooks.keyOps.nnLock(e, a, ctx.items);
  const L = ctx.layout !== 'P';
  const saveLen = (f: 'len' | 'scale', raw: string, reset: () => void) => {
    const r = parseLength(raw);
    if (!r.ok) {
      ctx.actions.toast(r.toast, 'danger');
      return reset();
    }
    if (r.value === a[f] || !ctx.actions.guard()) return;
    ed.setAttr(ctx.doc, e.id, a.id, { [f]: r.value });
    setLive(`${f === 'len' ? '길이' : '소수점'} ${r.value ?? '없음'} · ${a.type ?? ''}`);
  };
  const std = p.types.filter((t) => t.kind === 'std'), extra = p.types.filter((t) => t.kind !== 'std');
  const pickType = (ab: string) => {
    if (!ab || ab === a.type || !ctx.actions.guard()) return;
    const t = p.types.find((x) => x.ab === ab);
    const isExtra = t?.kind !== 'std';
    ed.setAttr(ctx.doc, e.id, a.id, isExtra ? { type: ab, dom: null } : { type: ab });
    if (isExtra) ctx.actions.edited(`‘${a.name}’ 타입을 ${ab}(${t?.name ?? ''})로 골랐습니다 — 표준 외 타입`);
  };
  return (
    <div className="ag-det" aria-label={`선택한 ${L ? '속성' : '컬럼'}`}>
      <div className="ag-h">
        <span>{L ? a.name : a.phys}</span>
        <span className="grow" />
        {!ro && (
          <>
            <button type="button" className="btn sm ghost" title="위로 (Alt+↑)" aria-label="위로" disabled={gi <= 0} onClick={() => p.onMove(-1)}>
              ↑
            </button>
            <button type="button" className="btn sm ghost" title="아래로 (Alt+↓)" aria-label="아래로" disabled={gi >= grp.length - 1} onClick={() => p.onMove(1)}>
              ↓
            </button>
            <button type="button" className="btn sm ghost" title="이름 바꾸기 (F2)" onClick={() => ctx.actions.renameAttr(e.id, a.id)}>
              이름
            </button>
            <button type="button" className="btn sm ghost u-danger" title="삭제 (Delete)" onClick={p.onDel}>
              삭제
            </button>
          </>
        )}
      </div>
      <dl className="kv">
        <dt>{L ? '물리명' : '논리명'}</dt>
        <dd className={L ? 'mono' : ''}>{L ? a.phys : a.name}</dd>
        <dt>타입</dt>
        <dd className="mono">
          {a.type ?? '—'}
          {a.dom && <span className="faint"> · {a.dom}</span>}
        </dd>
        {ro && (
          <>
            <dt>길이 · 소수점</dt>
            <dd className="mono">
              {a.len ?? '—'}
              {a.scale !== null ? `, ${a.scale}` : ''}
            </dd>
            {a.desc && (
              <>
                <dt>정의</dt>
                <dd>{a.desc}</dd>
              </>
            )}
          </>
        )}
        {p.std && (
          <>
            <dt>표준</dt>
            <dd>
              <span id="ag-std">{STD_JUDGE_LABEL[p.std.st]}</span>
              {p.std.reason && <span className="faint"> · {STD_REASON_LABEL[p.std.reason]}</span>}
            </dd>
          </>
        )}
      </dl>
      {!ro && p.std && (p.std.st === 'comb' || p.std.st === 'unreg' || p.std.st === 'okapply') && (
        <div className="flex u-gap-8 u-mt-4 u-wrap">
          <Link className="btn sm" id="ag-to-std" to={stdUrl(ctx.area.id, e.id, a.id)}>
            표준 맞추기
          </Link>
        </div>
      )}
      {!ro && (
        <>
          <div className="ag-two">
            <div className="field">
              <label htmlFor="ag-type">타입</label>
              <select className="input mono" id="ag-type" ref={p.domRef} value={a.type ?? ''} onChange={(ev) => pickType(ev.target.value)}>
                <option value="">선택</option>
                {std.length > 0 && (
                  <optgroup label="표준 도메인">
                    {std.map((t) => (
                      <option key={t.ab} value={t.ab}>
                        {t.ab} · {t.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {extra.length > 0 && (
                  <optgroup label="추가 · DBMS 전용 타입 — 표준 외">
                    {extra.map((t) => (
                      <option key={t.ab} value={t.ab}>
                        {t.ab} · {t.name} (DBMS 전용)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <div className="caption muted u-mt-4">
                맞는 타입이 없으면{' '}
                {p.canAdd ? (
                  <a href={`/datatypes?add=1&sys=${encodeURIComponent(ctx.system.code)}`}>타입 등록</a>
                ) : p.canReq ? (
                  <>
                    <a href={`/datatypes?req=1&sys=${encodeURIComponent(ctx.system.code)}`}>타입 추가 요청</a> · 그동안 예외(사유)로 둘 수 있습니다
                  </>
                ) : (
                  'DA에게 타입 추가를 요청하세요'
                )}
              </div>
            </div>
            <label className="ag-nn">
              <input type="checkbox" id="ag-nn" checked={a.nn || a.pk} disabled={!!ln} aria-describedby={ln ? 'ag-nn-why' : undefined} onChange={() => ctx.actions.guard() && ed.setAttr(ctx.doc, e.id, a.id, { nn: !a.nn })} /> 필수
              {ln && (
                <span className="caption muted" id="ag-nn-why">
                  {' '}
                  — {ln}
                </span>
              )}
            </label>
          </div>
          <div className="flex u-gap-8 u-mt-4">
            <label className="caption" htmlFor="ag-len">
              길이
            </label>
            <input className="input mono u-w-130" id="ag-len" value={len} onChange={(ev) => setLen(ev.target.value)} onBlur={() => saveLen('len', len, () => setLen(a.len === null ? '' : String(a.len)))} onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()} />
            <label className="caption" htmlFor="ag-scale">
              소수점
            </label>
            <input className="input mono u-w-130" id="ag-scale" value={scale} onChange={(ev) => setScale(ev.target.value)} onBlur={() => saveLen('scale', scale, () => setScale(a.scale === null ? '' : String(a.scale)))} onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()} />
          </div>
          <div className="field">
            <label htmlFor="ag-desc">
              정의 <span className="faint">— 테이블 정의서와 컬럼 주석(COMMENT)에 들어갑니다</span>
            </label>
            <textarea
              className="input"
              id="ag-desc"
              rows={2}
              placeholder="예: 이 자금이 들어오거나 나간 날짜"
              value={desc}
              onChange={(ev) => setDesc(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Escape') {
                  skipDesc.current = true;
                  setDesc(a.desc);
                  ev.currentTarget.blur();
                }
              }}
              onBlur={() => {
                if (skipDesc.current) {
                  skipDesc.current = false;
                  return;
                }
                if (desc !== a.desc && ctx.actions.guard()) {
                  ed.setAttr(ctx.doc, e.id, a.id, { desc });
                  setLive('정의 저장됨');
                }
              }}
            />
          </div>
        </>
      )}
      <div className="sr-only" aria-live="polite">
        {live}
      </div>
    </div>
  );
}
