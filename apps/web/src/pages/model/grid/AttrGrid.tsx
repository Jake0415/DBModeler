/**
 * 속성 표 보기(PN-31G · T-P2-406g) — 목업 model.html renderGrid 1546 ~ 1582 · 일괄 편집 1592 ~ 1631 · gRefind 1632.
 * - 캔버스 위를 덮는다(여는 쪽이 body.gridmode · 사전 칸 접힘 · 초점 복원을 맡음). 300행씩 그리고 [다음 n개 보기](BH-model-375).
 * - 찾기 칸은 비제어 입력 — 한글 조합 중에는 다시 그리지 않고 조합이 끝나면 거른다(BH-model-373).
 * - 편집(바꾸기 · 일괄)은 406 edits.setAttrs 한 번(한 갱신 · 한 되돌리기) · 실행 순간 guard. 조회 전용이면 확인란 · 바꾸기 · 일괄 줄을 그리지 않는다(386).
 * - 표준 판정 · 보안 · 표준 대상/비대상은 계약에 칸이 없다 — ‘상태’ · ‘보안’ 열은 ‘—’, 그 거르기 칩은 흐리게 + 이유, 일괄의 ‘표준’ 목록은 숨김.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type * as Y from 'yjs';
import type { LiveItems } from '@neodb/model-doc';
import type { ApiClient, DictSearchItem } from '@neodb/api-client';
import type { Layout } from '../canvas/toFlow';
import * as ed from '../edits';
import { GRID_PAGE, applySig, bulkPlan, gridCount, gridRows, marks, replacePlan, type BulkValues, type GridFilter } from './gridModel';

export interface AttrGridProps {
  items: LiveItems;
  layout: Layout;
  doc: Y.Doc;
  api: ApiClient;
  canEdit: boolean;
  guard(): boolean;
  toast(text: string, type?: 'success' | 'info' | 'danger'): void;
  edited(text: string): void;
  onClose(): void;
}

const CHIPS: Array<[GridFilter, string]> = [['all', '전체'], ['bad', '미준수 속성'], ['sec', '보안'], ['na', '비대상']];
const NO_FIELD = '표준 판정 · 보안 · 비대상 칸이 아직 없어 거를 수 없습니다';

function Hl({ text, q }: { text: string; q: string }): ReactNode {
  return marks(text, q).map((p, i) => (p.m ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>));
}

export function AttrGrid(p: AttrGridProps) {
  const { items, layout, canEdit } = p;
  const [find, setFind] = useState('');
  const [rep, setRep] = useState('');
  const [repOpen, setRepOpen] = useState(false);
  const [filter, setFilter] = useState<GridFilter>('all');
  const [limit, setLimit] = useState(GRID_PAGE);
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [vals, setVals] = useState<BulkValues>({ dom: '', nn: '' });
  const [arm, setArm] = useState<string | null>(null);
  const [doms, setDoms] = useState<DictSearchItem[]>([]);
  const findRef = useRef<HTMLInputElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => findRef.current?.focus(), []);
  useEffect(() => {
    if (!canEdit) return;
    let live = true;
    void p.api
      .call('dictionarySearchItems', { query: { kind: 'domain', limit: 200 } })
      .then((r) => live && r.ok && setDoms(r.data.items))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [canEdit]);

  const all = useMemo(() => gridRows(items, { filter, find, layout }), [items, filter, find, layout]);
  const total = useMemo(() => items.entities.reduce((n, e) => n + e.attrs.length, 0), [items]);
  const rows = all.slice(0, limit);
  const more = all.length - rows.length;
  const live = useMemo(() => new Set(items.entities.flatMap((e) => e.attrs.map((a) => a.id))), [items]);
  // 지운 속성은 선택에서 빠진다
  const selLive = [...sel].filter((id) => live.has(id));
  const vis = new Set(rows.map((r) => r.a.id));
  const selVis = selLive.filter((id) => vis.has(id));
  const selHid = selLive.length - selVis.length;
  const nameOf = useMemo(() => new Map(items.entities.flatMap((e) => e.attrs.map((a) => [a.id, `${e.name}.${a.name}`] as const))), [items]);
  const selNames = selLive.map((id) => nameOf.get(id)!);
  const hits = find ? rows.filter((r) => r.a.name.includes(find)).length : 0;
  const nVisSel = rows.filter((r) => sel.has(r.a.id)).length;

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = nVisSel > 0 && nVisSel < rows.length;
  });

  const refind = (v: string) => {
    setFind(v);
    setLimit(GRID_PAGE);
  };
  const setValue = (k: keyof BulkValues, v: string) => {
    setVals((o) => ({ ...o, [k]: v }));
    setArm(null);
  };
  const toggle = (id: string, on: boolean) => {
    setSel((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
    setArm(null);
  };

  const replace = () => {
    if (!p.guard()) return;
    const plan = replacePlan(rows, find, rep);
    const n = ed.setAttrs(p.doc, plan.map((x) => ({ eid: x.eid, aid: x.aid, patch: { name: x.name } })));
    p.edited(`보이는 행 ${n}건에서 ‘${find}’ → ‘${rep}’로 바꿨습니다(숨긴 행은 그대로) — 표준 매칭을 다시 확인합니다`);
  };

  const apply = async (withHidden: boolean) => {
    if (withHidden && arm !== applySig(selLive, vals)) return setArm(applySig(selLive, vals));
    if (!p.guard()) return;
    const scope = withHidden ? selLive : selVis;
    setArm(null);
    if (!vals.dom && !vals.nn) return p.toast('바꿀 항목을 고르세요', 'info');
    // 도메인을 고르면 그 도메인의 타입 · 길이 · 소수점까지(도메인 상세)
    let dt: { type: string | null; len: number | null; scale: number | null } | null = null;
    if (vals.dom) {
      const d = doms.find((x) => x.name === vals.dom);
      const r = d ? await p.api.call('dictionaryGetItem', { path: { kind: 'domain', id: d.id } }).catch(() => null) : null;
      const f = r && r.ok ? r.data.domain : null;
      if (!f) return p.toast(`‘${vals.dom}’ 도메인을 읽지 못해 적용하지 않았습니다 — 다시 시도하세요`, 'danger');
      dt = { type: f.dataType || null, len: f.length, scale: f.scale };
      if (!p.guard()) return; // 기다리는 사이 잠겼거나 권한이 회수됐으면 쓰지 않는다
    }
    const plan = bulkPlan(scope, items, vals, dt);
    if ('error' in plan) return p.toast(plan.error, 'info');
    ed.setAttrs(p.doc, plan.targets);
    setSel((s) => new Set([...s].filter((id) => !scope.includes(id))));
    const names = plan.targets.map((t) => t.label);
    p.edited(`${names.length}개 속성에 일괄 적용했습니다(${names.slice(0, 3).join(', ')}${names.length > 3 ? ` 외 ${names.length - 3}개` : ''})${plan.skipRef ? ` · 참조 엔터티 속성 ${plan.skipRef}개는 제외` : ''}`);
  };

  const ph = layout === 'A' ? '찾기 (논리명 · 물리명)' : '찾기 (논리명)';
  return (
    <div
      id="grid"
      className="open"
      role="region"
      aria-label="속성 표 보기"
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.nativeEvent.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Escape') p.onClose();
      }}
    >
      <div className="gbar">
        <h2 className="u-fs-14 g-title" tabIndex={-1}>
          속성 표 보기
        </h2>
        <span className="caption muted" aria-live="polite" id="g-count">
          {gridCount(all.length, total, filter)}
          {more > 0 ? ` · ${rows.length}개 표시` : ''}
        </span>
        <span className="flex u-gap-8" role="group" aria-label="속성 거르기">
          {CHIPS.map(([k, l]) => {
            const dim = k !== 'all';
            return (
              <button
                key={k}
                type="button"
                className={`chip${filter === k ? ' on' : ''}`}
                data-gf={k}
                aria-pressed={filter === k}
                aria-disabled={dim || undefined}
                title={dim ? NO_FIELD : undefined}
                style={dim ? { opacity: 0.45 } : undefined}
                onClick={() => {
                  if (dim) return p.toast(NO_FIELD, 'info');
                  setFilter(k);
                  setArm(null);
                  setLimit(GRID_PAGE);
                }}
              >
                {l}
              </button>
            );
          })}
        </span>
        <span className="grow" />
        <input
          ref={findRef}
          className="input u-w-150"
          id="g-find"
          placeholder={ph}
          aria-label={ph}
          defaultValue=""
          onInput={(ev) => {
            if ((ev.nativeEvent as InputEvent).isComposing) return;
            refind(ev.currentTarget.value);
          }}
          onCompositionEnd={(ev) => refind(ev.currentTarget.value)}
        />
        {canEdit &&
          (repOpen ? (
            <input className="input u-w-130" id="g-rep" placeholder="바꿀 말" aria-label="바꿀 말" value={rep} onChange={(ev) => setRep(ev.target.value)} autoFocus />
          ) : (
            <button type="button" className="btn sm ghost" id="g-rep-open" onClick={() => setRepOpen(true)}>
              바꾸기…
            </button>
          ))}
        <span className="caption muted g-hits" id="g-hits">
          {find ? `찾은 행 ${all.length}건${layout === 'A' && all.length !== all.filter((r) => r.a.name.includes(find)).length ? ` · 논리명 ${all.filter((r) => r.a.name.includes(find)).length}건` : ''}` : ''}
        </span>
        {canEdit && repOpen && (
          <button type="button" className="btn sm" id="g-replace" disabled={!(hits && rep)} onClick={replace}>
            보이는 행 논리명 바꾸기
          </button>
        )}
        <button type="button" className="btn sm ghost" id="g-close" onClick={p.onClose}>
          다이어그램으로 (Esc)
        </button>
      </div>
      {canEdit && selLive.length > 0 && (
        <div className="gbulk on">
          <span className="gscope has-tip" tabIndex={0} title={selNames.slice(0, 8).join(', ') + (selNames.length > 8 ? ` 외 ${selNames.length - 8}개` : '')} aria-label={`선택한 속성: ${selNames.join(', ')}`}>
            표시된 선택 <b>{selVis.length}</b>
            {selHid > 0 && (
              <>
                {' '}
                · 숨겨진 선택 <b>{selHid}</b>
              </>
            )}
          </span>
          <span className="caption muted">도메인</span>
          <select className="input u-w-130" id="g-dom" aria-label="도메인" value={vals.dom} onChange={(ev) => setValue('dom', ev.target.value)}>
            <option value="">유지</option>
            {doms.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
          <span className="caption muted">필수</span>
          <select className="input" id="g-nn" aria-label="필수" value={vals.nn} onChange={(ev) => setValue('nn', ev.target.value)}>
            <option value="">유지</option>
            <option value="1">예</option>
            <option value="0">아니오</option>
          </select>
          <span className="grow" />
          <button
            type="button"
            className="btn sm"
            id="g-clear"
            onClick={() => {
              setSel(new Set());
              setArm(null);
            }}
          >
            선택 해제
          </button>
          {selHid > 0 && (
            <button type="button" className="btn sm" id="g-apply-all" onClick={() => void apply(true)}>
              {arm === applySig(selLive, vals) ? `한 번 더 눌러 숨겨진 ${selHid}개 포함 적용` : `숨겨진 ${selHid}개 포함…`}
            </button>
          )}
          <button type="button" className="btn sm primary" id="g-apply" disabled={!selVis.length} onClick={() => void apply(false)}>
            표시된 {selVis.length}개 적용
          </button>
        </div>
      )}
      <div className="gbody">
        <table className="tbl">
          <thead>
            <tr>
              <th className="u-w-32">
                {canEdit && (
                  <input
                    ref={allRef}
                    type="checkbox"
                    id="g-all"
                    aria-label="보이는 행 모두 선택"
                    checked={rows.length > 0 && nVisSel === rows.length}
                    onChange={(ev) => {
                      const on = ev.target.checked;
                      setSel((s) => {
                        const n = new Set(s);
                        rows.forEach((r) => (on ? n.add(r.a.id) : n.delete(r.a.id)));
                        return n;
                      });
                      setArm(null);
                    }}
                  />
                )}
              </th>
              <th>상태</th>
              <th>엔터티</th>
              <th>속성명</th>
              <th>물리명</th>
              <th>타입</th>
              <th>길이</th>
              <th>소수점</th>
              <th>필수</th>
              <th>보안</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.a.id} data-a={r.a.id}>
                <td>{canEdit && <input type="checkbox" data-k={r.a.id} aria-label={`${r.e.name}.${r.a.name} 선택`} checked={sel.has(r.a.id)} onChange={(ev) => toggle(r.a.id, ev.target.checked)} />}</td>
                <td className="faint">—</td>
                <td>
                  {r.e.name}
                  {r.e.ref && <span className="muted"> · 참조</span>}
                </td>
                <td>
                  {r.a.pk && <span className="kc">PK</span>}
                  <Hl text={r.a.name} q={find} />
                  {r.fk && <span className="faint"> (FK)</span>}
                </td>
                <td className="mono">{layout === 'A' && find ? <Hl text={r.a.phys} q={find.toUpperCase()} /> : r.a.phys}</td>
                <td className="mono">{r.a.type ?? ''}</td>
                <td className="mono">{r.a.len ?? ''}</td>
                <td className="mono">{r.a.scale ?? ''}</td>
                <td>{r.a.nn || r.a.pk ? '예' : <span className="faint">아니오</span>}</td>
                <td className="faint">—</td>
              </tr>
            ))}
            {!rows.length && (
              <tr className="none">
                <td colSpan={10} className="caption muted">
                  조건에 맞는 속성이 없습니다.{' '}
                  <button
                    type="button"
                    className="linkbtn"
                    data-gf="all"
                    onClick={() => {
                      setFilter('all');
                      setLimit(GRID_PAGE);
                      if (findRef.current) findRef.current.value = '';
                      refind('');
                    }}
                  >
                    거르기 해제
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {more > 0 && (
          <div className="g-more">
            <button
              ref={moreRef}
              type="button"
              className="btn sm"
              id="g-more"
              onClick={() => {
                setLimit((l) => l + GRID_PAGE);
                requestAnimationFrame(() => moreRef.current?.focus());
              }}
            >
              다음 {Math.min(GRID_PAGE, more)}개 보기
            </button>
            <span className="caption muted">남은 {more}개 · 찾기나 거르기로 좁히면 빠릅니다</span>
          </div>
        )}
      </div>
    </div>
  );
}
