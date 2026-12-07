/**
 * 직접 등록(SC-11 — 목업 docs/ux/mockups/dict-grid.html). 경로 가드 dict.view(메뉴 nav/menu.ts 30줄) — 바구니 담기만 dict.request.
 * - 작성 방식: 신규 작성(종류 탭 · 표 · 키보드 · 붙여넣기 · 행 작업) · 기존 항목 고치기(?mode=edit&ids= · 찾아 추가) · 바구니 열기(?mode=basket)
 * - [정상 행 바구니에 담기] #b-send — 입력 형식 검사를 지난 행만(규칙 검사는 신청 때 서버 · D-036)
 * - dict.request가 없으면 조회 전용 안내, [사전 바구니] · [담기] · [모두 지우기]는 숨김(F-40 · 목업 151줄)
 * - 코드 · 코드값 탭(P3) · 도메인분류 탭(계약 없음)은 만들지 않는다
 */
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import type { DictSearchItem } from '@neodb/api-client';
import { DICT_KIND_NAME, DICT_KINDS } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { addRows, newRowKey } from '../dictionary/request/basket';
import { basketSnapshot, useBasket } from '../dictionary/request/basketStore';
import { opRow } from '../dictionary/request/change';
import { GRID_COLS, GRID_KINDS, addKeysOf, blankRow, editChg, editRowOf, editsFromBasket, isBlank, okRows, pasteInto, reflectBasket, rowStates, rowsFromBasket, type BkEdit, type EditRow, type GridKind, type GridRow } from './grid';

type Mode = 'new' | 'edit' | 'basket';
const MODES: ReadonlyArray<[Mode, string]> = [
  ['new', '신규 작성'],
  ['edit', '기존 항목 고치기'],
  ['basket', '바구니 열기'],
];
/** 빈 탭은 빈 행 3개(BH-dict-grid-010) */
const three = (k: GridKind) => [blankRow(k), blankRow(k), blankRow(k)];
const emptyRows = (): Record<GridKind, GridRow[]> => ({ word: three('word'), domain: three('domain'), term: three('term'), 'entity-term': three('entity-term') });
const gridKey = (uid: string) => `neodb-grid-${uid}`;

function loadRows(uid: string): Record<GridKind, GridRow[]> {
  try {
    const o = JSON.parse(localStorage.getItem(gridKey(uid)) ?? 'null') as Record<GridKind, GridRow[]> | null;
    if (o && GRID_KINDS.every(([k]) => Array.isArray(o[k]))) return o;
  } catch {
    /* 깨진 값 */
  }
  return emptyRows();
}

export function DictGridPage() {
  useDocTitle('직접 등록 · NeoDB');
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const qs = new URLSearchParams(loc.search);
  const RO = !canNow(me, 'dict.request', today);
  // 바구니 쓰기는 모두 함수형(updateBasket — 쓰는 순간의 바구니 위에, R1-01)
  const [basket, , updateBasket] = useBasket(me.id);
  const [mode, setMode] = useState<Mode>(() => (qs.get('mode') === 'basket' ? 'basket' : qs.get('mode') === 'edit' ? 'edit' : 'new'));
  const [tab, setTab] = useState<GridKind>('word');
  const [rows, setRows] = useState<Record<GridKind, GridRow[]>>(() => loadRows(me.id));
  const [bk, setBk] = useState<Record<GridKind, GridRow[]> | null>(null);
  /** 바구니 표: 처음 불러온 신규 행 키 · 변경 행 편집 · 보기(추가 항목 / 변경 항목) — 목업 loadBasket · bview(BH-dict-grid-081 · 082) */
  const [bkLoaded, setBkLoaded] = useState<string[]>([]);
  const [bkEdits, setBkEdits] = useState<BkEdit[]>([]);
  const [bkView, setBkView] = useState<'new' | 'edit'>('new');
  const loadBk = (items: typeof basket.items) => {
    setBk(Object.fromEntries(GRID_KINDS.map(([k]) => [k, rowsFromBasket(k, items)])) as Record<GridKind, GridRow[]>);
    setBkLoaded(addKeysOf(items));
    setBkEdits(editsFromBasket(items));
    setBkView(addKeysOf(items).length || !items.some((x) => x.op === 'change') ? 'new' : 'edit');
  };
  const [edit, setEdit] = useState<EditRow[]>([]);
  const [q, setQ] = useState('');
  const [paste, setPaste] = useState<{ text: string; undo: Record<GridKind, GridRow[]> } | null>(null);
  const gbRef = useRef<HTMLTableSectionElement>(null);

  // 신규 작성 표는 사용자별로 남는다(다시 열어도 이어 쓰기)
  useEffect(() => {
    try {
      localStorage.setItem(gridKey(me.id), JSON.stringify(rows));
    } catch {
      /* 저장 공간 */
    }
  }, [rows, me.id]);

  // 바구니 열기 — 바구니의 추가 행을 표로(목업 loadBasket)
  useEffect(() => {
    if (mode !== 'basket' || bk) return;
    loadBk(basket.items);
    // 처음 한 번만 — 반영하지 않은 표의 고침을 바구니 변화로 덮지 않는다([다시 불러오기]로만)
  }, [mode, bk]);

  // ?ids= — 사전 일괄 막대 [표에서 고치기] · [변경 담기](여럿)
  const ids = qs.get('ids');
  useEffect(() => {
    if (!ids) return;
    let live = true;
    void (async () => {
      const L: EditRow[] = [];
      for (const id of ids.split(',').filter(Boolean)) {
        // 종류를 모르는 ID — 종류마다 물어 처음 찾은 것(F-308과 같은 방식). 코드 · 공통 항목은 고칠 수 없어 뺀다
        for (const kind of DICT_KINDS) {
          if (kind === 'code') continue;
          const d = await api.call('dictionaryGetItem', { path: { kind, id } });
          if (d.ok) {
            if (d.data.src === 'org') L.push(editRowOf(d.data));
            break;
          }
        }
      }
      if (live) setEdit((cur) => [...cur, ...L.filter((x) => !cur.some((c) => c.item.id === x.item.id))]);
    })();
    return () => {
      live = false;
    };
  }, [ids, api]);

  // 기존 항목 찾기(기관 항목만)
  const found = useQuery({
    queryKey: ['dict', 'grid-search', q],
    enabled: mode === 'edit' && q.trim().length > 0,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionarySearchItems', { query: { q: q.trim(), src: 'org', limit: 20 }, signal });
      return r.ok ? r.data.items.filter((x) => x.kind !== 'code') : [];
    },
    retry: false,
  });
  const pick = async (it: DictSearchItem) => {
    if (edit.some((x) => x.item.id === it.id)) return toast(`‘${it.name}’은(는) 이미 표에 있습니다`, 'info');
    const d = await api.call('dictionaryGetItem', { path: { kind: it.kind, id: it.id } });
    if (d.ok) setEdit((cur) => [...cur, editRowOf(d.data)]);
  };

  const cur = mode === 'basket' ? (bk?.[tab] ?? []) : rows[tab];
  const setCur = (next: GridRow[]) => (mode === 'basket' ? setBk((b) => ({ ...(b ?? emptyRows()), [tab]: next })) : setRows((r) => ({ ...r, [tab]: next })));
  const states = useMemo(() => rowStates(tab, cur), [tab, cur]);
  const cols = GRID_COLS[tab];
  const allStates = useMemo(() => GRID_KINDS.map(([k]) => rowStates(k, mode === 'basket' ? (bk?.[k] ?? []) : rows[k])), [mode, bk, rows]);
  const count = (s: string) => allStates.flat().filter((x) => x.s === s).length;
  const editOk = edit.filter((r) => !r.sent && Object.keys(editChg(r)).length);
  const nOk = mode === 'edit' ? editOk.length : count('ok');
  const nErr = mode === 'edit' ? 0 : count('err');

  const setCell = (i: number, f: string, val: string) => setCur(cur.map((r, j) => (j === i ? { ...r, v: { ...r.v, [f]: val }, sent: false } : r)));
  const addRow = (n = 1) => setCur([...cur, ...Array.from({ length: n }, () => blankRow(tab))]);
  const delRow = (i: number) => setCur(cur.length > 1 ? cur.filter((_, j) => j !== i) : [blankRow(tab)]);
  /** 행 복제(BH-dict-grid-045) — 바로 아래 같은 값 새 행 */
  const dupRow = (i: number) => {
    setCur([...cur.slice(0, i + 1), { rid: blankRow(tab).rid, v: { ...cur[i]!.v } }, ...cur.slice(i + 1)]);
    focusCell(i + 1, 0);
  };
  const focusCell = (i: number, c: number) => setTimeout(() => gbRef.current?.querySelector<HTMLElement>(`[data-r="${i}"][data-c="${c}"]`)?.focus(), 0);

  // 키보드(목업 단축키): Enter 다음 행 같은 칸(마지막이면 새 행) · Ctrl+Enter 행 추가 · 빈 행 Delete 삭제
  const onKey = (e: KeyboardEvent<HTMLElement>, i: number, c: number) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      addRow();
      focusCell(cur.length, 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (i === cur.length - 1) addRow();
      focusCell(i + 1, c);
    } else if (e.key === 'Delete' && isBlank(cur[i]!)) {
      e.preventDefault();
      delRow(i);
      focusCell(Math.max(0, i - 1), c);
    }
  };
  const onPaste = (e: ClipboardEvent<HTMLElement>, i: number, c: number) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();
    const undo = mode === 'basket' ? (bk ?? emptyRows()) : rows;
    const r = pasteInto(tab, cur, i, c, text);
    setCur(r.rows);
    const st = rowStates(tab, r.rows);
    setPaste({ text: `${r.lines}행 붙여 넣었습니다 — 정상 ${st.filter((x) => x.s === 'ok').length} · 오류 ${st.filter((x) => x.s === 'err').length}`, undo });
  };

  const send = () => {
    if (RO) return;
    if (mode === 'edit') {
      if (!editOk.length) return toast('담을 행이 없습니다', 'info');
      const add = editOk.map((r) => opRow(r.item, 'change', editChg(r)));
      let res = { added: 0, merged: 0, skipped: 0 };
      updateBasket((cur) => {
        const r = addRows({ ...cur, id: cur.id ?? newRowKey() }, add);
        res = r;
        return r.basket;
      });
      setEdit((L) => L.map((r) => (editOk.includes(r) ? { ...r, sent: true } : r)));
      toast(`${res.added + res.merged}건을 바구니에 담았습니다${res.merged ? `(이미 담긴 변경 ${res.merged}건은 칸별로 합침)` : ''}${res.skipped ? ` · ${res.skipped}건은 이미 바구니에 있어 건너뜀` : ''}`, 'success');
      return;
    }
    if (mode === 'basket') {
      // 바구니에 반영 — 원래 행 키로 고침 · 삭제 · 비움 · 오류를 가른다(reflectBasket). 반영하는 순간의 바구니 위에
      let res: ReturnType<typeof reflectBasket> = { items: [], changed: 0, removed: 0, errors: 0, skipped: 0, bad: [] };
      updateBasket((cur) => {
        const r = reflectBasket(cur.items, bk ?? emptyRows(), bkLoaded, bkEdits);
        res = r;
        return { ...cur, id: cur.id ?? newRowKey(), items: r.items };
      });
      loadBk(basketSnapshot(me.id).items);
      toast(
        `바구니에 ${res.changed}건을 반영했습니다${res.removed ? ` · ${res.removed}건은 바구니에서 뺐습니다` : ''}${res.skipped ? ` · 이미 바구니에 있는 같은 항목 ${res.skipped}건은 건너뜀` : ''}${res.errors ? ` · 오류 ${res.errors}행은 바구니의 원래 내용을 남겼습니다` : ''}`,
        res.bad.length ? 'danger' : 'success',
      );
      if (res.bad.length) toast(`규칙에 맞지 않아 앞 값을 남겼습니다 — ${res.bad.join(' · ')}`, 'danger');
      return;
    }
    const list = GRID_KINDS.flatMap(([k]) => okRows(k, rows[k]));
    if (!list.length) return toast(nErr ? `담을 행이 없습니다 — 오류 ${nErr}행을 먼저 고치세요` : '담을 행이 없습니다', 'info');
    let res = { added: 0, merged: 0, skipped: 0 };
    updateBasket((cur) => {
      const r = addRows({ ...cur, id: cur.id ?? newRowKey() }, list.map((x) => x.row));
      res = r;
      return r.basket;
    });
    const sent = new Set(list.map((x) => x.rid));
    setRows((R) => Object.fromEntries(GRID_KINDS.map(([k]) => [k, R[k].map((r) => (sent.has(r.rid) ? { ...r, sent: true } : r))])) as Record<GridKind, GridRow[]>);
    toast(`${res.added}건을 바구니에 담았습니다${res.skipped ? ` · ${res.skipped}건은 이미 바구니에 있어 건너뜀` : ''}${nErr ? ` · 오류 ${nErr}행은 남겨 두었습니다` : ''}`, 'success');
  };
  const clearAll = () => {
    if (mode === 'edit') setEdit([]);
    else setRows(emptyRows());
  };

  const tabRows = (k: GridKind) => (mode === 'basket' ? (bk?.[k] ?? []) : rows[k]).filter((r) => !isBlank(r)).length;
  const tabErr = (k: GridKind) => allStates[GRID_KINDS.findIndex(([x]) => x === k)]!.filter((x) => x.s === 'err').length;

  return (
    <>
      <div className="page-header">
        <h1>직접 등록</h1>
        <span className="badge" id="crumb">
          기관 사전 · {MODES.find(([m]) => m === mode)![1]}
        </span>
        <div className="actions">
          {!RO ? (
            <Link className="btn" to="/dictionary?basket=1" id="b-basket">
              <Icon name="basket" />
              사전 바구니
              {basket.items.length ? (
                <span className="bkn" id="bk-n">
                  {basket.items.length}
                </span>
              ) : null}
            </Link>
          ) : null}
        </div>
      </div>
      <div className="page-body">
        <div className="main">
          <div className="gtop">
            {RO ? (
              <div className="banner warning" id="ro-banner">
                <Icon name="info" size={14} />
                <div className="grow">
                  <b>조회 전용</b> — 사전 신청 권한(<span id="ro-perm">사전 신청 · 엑셀 가져오기 · 후보 등록</span>)이 없어 내용을 보기만 할 수 있습니다. 모델러 · DA 역할이 필요합니다.
                </div>
              </div>
            ) : null}
            {mode === 'basket' ? (
              <div className="banner info" id="bk-banner">
                <Icon name="basket" size={14} />
                <div className="grow" id="bk-t">
                  바구니의 추가 항목 {basket.items.filter((x) => x.op === 'add').length}건을 표로 열었습니다 — 고친 뒤 [바구니에 반영]
                </div>
                <div className="seg bkseg" role="group" aria-label="바구니 항목 보기" id="bview">
                  <button type="button" data-v="new" className={bkView === 'new' ? 'on' : ''} aria-pressed={bkView === 'new'} onClick={() => setBkView('new')}>
                    추가 항목 {bkLoaded.length}
                  </button>
                  <button type="button" data-v="edit" className={bkView === 'edit' ? 'on' : ''} aria-pressed={bkView === 'edit'} onClick={() => setBkView('edit')}>
                    변경 항목 {bkEdits.length}
                  </button>
                </div>
                <button className="btn sm" type="button" id="b-bk-reload" onClick={() => loadBk(basket.items)}>
                  다시 불러오기
                </button>
              </div>
            ) : null}
            {paste ? (
              <div className="banner info" id="paste-banner" role="status" aria-live="polite">
                <Icon name="info" size={14} />
                <div className="grow" id="paste-t">
                  {paste.text}
                </div>
                <button
                  className="btn sm"
                  type="button"
                  id="b-paste-undo"
                  onClick={() => {
                    if (mode === 'basket') setBk(paste.undo);
                    else setRows(paste.undo);
                    setPaste(null);
                  }}
                >
                  붙여넣기 되돌리기
                </button>
                <button className="btn sm ghost u-w-28 u-p-0 u-jc-c" type="button" id="b-paste-x" aria-label="결과 알림 닫기 — 붙여 넣은 내용은 그대로" onClick={() => setPaste(null)}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ) : null}
            <div className="flowrow">
              <div className="seg" role="group" aria-label="작성 방식" id="mode">
                {MODES.map(([m, l]) =>
                  m === 'basket' && RO ? null : (
                    <button key={m} type="button" data-mode={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>
                      {l}
                    </button>
                  ),
                )}
              </div>
            </div>
          </div>
          {mode === 'basket' && bkView === 'edit' ? (
            <div className="gscroll">
              <table className="tbl grid" id="grid">
                <thead id="gh">
                  <tr>
                    <th>항목</th>
                    <th>칸</th>
                    <th>지금</th>
                    <th>바꿀 값</th>
                  </tr>
                </thead>
                <tbody id="gb">
                  {bkEdits.length ? (
                    bkEdits.flatMap((e) =>
                      Object.entries(e.chg).map(([l, [before, after]], j) => (
                        <tr key={`${e.key}-${l}`} className="gr">
                          {j === 0 ? (
                            <td rowSpan={Object.keys(e.chg).length}>
                              <b>{e.name}</b>
                              <div className="caption muted">변경 · {DICT_KIND_NAME[e.kind]}</div>
                            </td>
                          ) : null}
                          <td className="caption">{l}</td>
                          <td className="caption muted">{before || '(빈 값)'}</td>
                          <td className={after.trim() !== before.trim() ? 'cc chg' : 'cc'}>
                            <input className="gi" aria-label={`${e.name} ${l}`} disabled={RO} value={after} onChange={(ev) => setBkEdits((L) => L.map((x) => (x.key === e.key ? { ...x, chg: { ...x.chg, [l]: [before, ev.target.value] as const } } : x)))} />
                          </td>
                        </tr>
                      )),
                    )
                  ) : (
                    <tr className="er">
                      <td colSpan={4} className="caption muted u-tc u-p-16">
                        바구니에 변경 항목이 없습니다
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : mode !== 'edit' ? (
            <>
              <div className="tabs ktabs" id="ktabs" role="tablist" aria-label="종류">
                {GRID_KINDS.map(([k, l], i) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} data-k={k} onClick={() => setTab(k)}>
                    <span className="stepn">{i + 1}</span>
                    {l} <span className="num muted">{tabRows(k)}</span>
                    {tabErr(k) ? <span className="terr">오류 {tabErr(k)}</span> : null}
                  </button>
                ))}
              </div>
              <div className="gbar" id="gbar">
                <button className="btn sm" type="button" id="b-add1" disabled={RO} onClick={() => addRow()}>
                  <Icon name="plus" size={14} />행 추가
                </button>
                <button className="btn sm" type="button" id="b-add5" disabled={RO} onClick={() => addRow(5)}>
                  <Icon name="plus" size={14} />
                  5행 추가
                </button>
                <span className="caption muted">Tab · Shift+Tab 칸 이동 · Enter 다음 행 · Ctrl+Enter 행 추가 · 빈 행 Delete 삭제 · 엑셀 표를 복사해 칸에 붙여 넣으면 그 칸부터 채웁니다</span>
              </div>
              <div className="gscroll">
                <table className="tbl grid" id="grid">
                  <thead id="gh">
                    <tr>
                      <th>상태</th>
                      <th className="c-no">#</th>
                      {cols.map((c) => (
                        <th key={c.f} className={`w-${c.w}`}>
                          {c.l}
                        </th>
                      ))}
                      <th>
                        <span className="sr-only">행 작업</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody id="gb" ref={gbRef}>
                    {cur.map((r, i) => {
                      const st = states[i]!;
                      return (
                        <tr key={r.rid} className="gr" data-rid={r.rid}>
                          <td className="c-st">
                            {st.s === 'ok' ? <span className="badge b-success">정상</span> : st.s === 'sent' ? <span className="badge">담김</span> : st.s === 'err' ? <span className="msg er">{st.msg}</span> : <span className="caption muted">빈 행</span>}
                          </td>
                          <td className="c-no">{i + 1}</td>
                          {cols.map((c, j) => {
                            const bad = st.s === 'err' && st.f === c.f;
                            const label = `${i + 1}행 ${c.l}`;
                            return (
                              <td key={c.f} className={bad ? 'cc er' : 'cc'}>
                                {c.opts ? (
                                  <select className="gi" aria-label={label} data-r={i} data-c={j} disabled={RO} value={r.v[c.f] ?? ''} onChange={(e) => setCell(i, c.f, e.target.value)} onKeyDown={(e) => onKey(e, i, j)}>
                                    {c.opts.map(([v, l]) => (
                                      <option key={v} value={v}>
                                        {l}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    className={c.mono ? 'gi mono' : 'gi'}
                                    aria-label={label}
                                    aria-invalid={bad || undefined}
                                    data-r={i}
                                    data-c={j}
                                    placeholder={c.ph}
                                    disabled={RO}
                                    value={r.v[c.f] ?? ''}
                                    onChange={(e) => setCell(i, c.f, e.target.value)}
                                    onKeyDown={(e) => onKey(e, i, j)}
                                    onPaste={(e) => onPaste(e, i, j)}
                                  />
                                )}
                              </td>
                            );
                          })}
                          <td className="c-act">
                            {!RO ? (
                              <>
                                <button className="iconbtn sm" type="button" aria-label={`${i + 1}행 복제`} title="행 복제" onClick={() => dupRow(i)}>
                                  <Icon name="copy" size={14} />
                                </button>
                                <button className="iconbtn sm" type="button" aria-label={`${i + 1}행 삭제`} title="행 삭제" onClick={() => delRow(i)}>
                                  <Icon name="x" size={14} />
                                </button>
                              </>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <div className="esearch" id="esearch">
                <div className="srow">
                  <input className="input" id="q" type="search" placeholder="이름 · 영문약어명 · 초성 찾기" aria-label="고칠 항목 찾기 — 이름, 영문약어명, 초성" value={q} onChange={(e) => setQ(e.target.value)} />
                  <span className="caption muted">기관 사전의 승인된 항목만 고칠 수 있습니다 — 신청 중 · 공통 · 삭제 보관 제외.</span>
                </div>
                {q.trim() ? (
                  <div className="eres">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>종류</th>
                          <th>이름</th>
                          <th>영문약어명</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody id="eres">
                        {(found.data ?? []).map((it) => (
                          <tr key={it.id}>
                            <td className="mono">{it.id}</td>
                            <td>{DICT_KIND_NAME[it.kind]}</td>
                            <td>{it.name}</td>
                            <td className="mono">{it.abbr}</td>
                            <td>
                              <button className="btn sm" type="button" disabled={RO} onClick={() => void pick(it)}>
                                <Icon name="plus" size={12} />
                                고칠 항목 추가
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
              <div className="gscroll">
                <table className="tbl grid" id="grid">
                  <thead id="gh">
                    <tr>
                      <th>항목</th>
                      <th>칸</th>
                      <th>지금</th>
                      <th>바꿀 값</th>
                    </tr>
                  </thead>
                  <tbody id="gb">
                    {edit.length ? (
                      edit.flatMap((r) =>
                        r.fields.map((f, j) => (
                          <tr key={`${r.rid}-${f.l}`} className="gr">
                            {j === 0 ? (
                              <td rowSpan={r.fields.length}>
                                <b>{r.item.name}</b>
                                <div className="caption muted">
                                  {DICT_KIND_NAME[r.item.kind]} · {r.item.id} · V{r.item.ver}
                                </div>
                                {r.sent ? <span className="badge">담김</span> : null}
                              </td>
                            ) : null}
                            <td className="caption">{f.l}</td>
                            <td className="caption muted">{f.cur || '(빈 값)'}</td>
                            <td className={editChg(r)[f.l] ? 'cc chg' : 'cc'}>
                              <input className="gi" aria-label={`${r.item.name} ${f.l}`} disabled={RO} value={r.v[f.l] ?? f.cur} onChange={(e) => setEdit((L) => L.map((x) => (x === r ? { ...x, v: { ...x.v, [f.l]: e.target.value }, sent: false } : x)))} />
                            </td>
                          </tr>
                        )),
                      )
                    ) : (
                      <tr className="er">
                        <td colSpan={4} className="caption muted u-tc u-p-16">
                          위에서 찾아 [고칠 항목 추가]를 누르세요
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="gfoot">
            <div className="cnt" id="cnt" role="status" aria-live="polite">
              <span>
                {mode === 'basket' ? '바구니 표 · ' : mode === 'edit' ? '변경 행 · ' : ''}정상 {nOk}
              </span>
              <span>오류 {nErr}</span>
            </div>
            <span className="grow" />
            {!RO && mode !== 'basket' ? (
              <button className="btn" type="button" id="b-clear" onClick={clearAll}>
                모두 지우기
              </button>
            ) : null}
            {!RO ? (
              <button className="btn primary" type="button" id="b-send" disabled={mode !== 'basket' && !nOk} onClick={send}>
                <Icon name="basket" />
                <span id="b-send-t">{mode === 'basket' ? `바구니에 반영 (${nOk})` : `${mode === 'edit' ? '변경 행' : '정상 행'} 바구니에 담기 (${nOk})`}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

/** 경로 가드 403 문구 */
export const GRID_WHAT = '직접 등록';
