/**
 * 전체 검색 창(BH-_shell-019 ~ 026 · F-275) — 목업 app.js gsearchOpen(2966 ~ 2995줄).
 * - 표준 사전 = 사전 검색, 결재 문서 · 모델 = searchGlobal, 화면 = 화면 목록. 묶음마다 따로 묻는다 — 하나가 실패해도 나머지는 보인다.
 * - 조회는 검색어를 열쇠로 하는 질의라 늦게 온 옛 검색어의 답이 새 결과를 덮지 않는다(옛 요청은 취소).
 * - 이동은 useNavigate 한 길 — 모델 편집 중 나가기 확인(useBlocker)이 그대로 걸린다.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { GLOBAL_SEARCH_LIMITS } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../context';
import { accessFor } from '../session/access';
import { DICT_FETCH, dictHits, docHits, modelHits, openTarget, screenHits, type Hit } from './globalSearchRules';
import { SearchIcon } from './icons';
import { inertOutside, trapTab } from './modal';
import { sendTree } from './treeCmdBus';

/** 입력이 멈춘 뒤 서버에 묻기까지 */
const WAIT_MS = 200;
/** 계약의 검색어 상한 */
const Q_MAX = 100;

/** 한글 조합 중 — 조합을 끝내는 Enter · Esc는 창의 조작이 아니다 */
const composing = (e: KeyboardEvent): boolean => e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;

function useHits(v: string): { hits: Hit[]; busy: boolean; failed: string[] } {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setAsked(v), v ? WAIT_MS : 0);
    return () => clearTimeout(t);
  }, [v]);
  const can = (p: 'dict.view' | 'model.view') => accessFor(me, p, today).state === 'show';
  const canDict = can('dict.view');
  const canModel = can('model.view');
  const dict = useQuery({
    queryKey: ['gsearch', 'dict', me.id, asked],
    queryFn: async ({ signal }) => {
      // 이름 · 약어 포함 일치로 받아(대소문자 무시) 2글자 이하의 앞부분 일치는 dictHits가 거른다 — 서버 순서가 정확 → 앞부분 → 나머지다
      const r = await api.call('dictionarySearchItems', { query: { q: asked, match: 'contains', limit: DICT_FETCH }, signal });
      if (!r.ok) throw new Error(String(r.status));
      return r.data.items;
    },
    enabled: canDict && !!asked,
    retry: false,
  });
  const ask = async (group: 'doc' | 'model', signal: AbortSignal) => {
    const r = await api.call('searchGlobal', { query: { q: asked, group, limit: GLOBAL_SEARCH_LIMITS[group] }, signal });
    if (!r.ok) throw new Error(String(r.status));
    return r.data;
  };
  const doc = useQuery({
    queryKey: ['gsearch', 'doc', me.id, asked],
    queryFn: async ({ signal }) => (await ask('doc', signal)).docs?.items ?? [],
    enabled: canModel && !!asked,
    retry: false,
  });
  const model = useQuery({
    queryKey: ['gsearch', 'model', me.id, asked],
    queryFn: async ({ signal }) => (await ask('model', signal)).models?.items ?? [],
    enabled: canModel && !!asked,
    retry: false,
  });
  if (!v) return { hits: [], busy: false, failed: [] };
  // 지금 검색어의 답만 쓴다
  const fresh = asked === v;
  return {
    hits: [
      ...(fresh && canDict && dict.data ? dictHits(v, dict.data) : []),
      ...(fresh && canModel ? [...docHits(doc.data ?? []), ...modelHits(model.data ?? [])] : []),
      ...screenHits(v, me, today),
    ],
    busy: (canDict && (!fresh || dict.isPending)) || (canModel && (!fresh || doc.isPending || model.isPending)),
    failed: fresh ? [...(dict.isError ? ['표준 사전을'] : []), ...(doc.isError ? ['결재 문서를'] : []), ...(model.isError ? ['모델을'] : [])] : [],
  };
}

export function GlobalSearch({ initial = '', onClose }: { initial?: string; onClose: () => void }) {
  const id = useId();
  const nav = useNavigate();
  const loc = useLocation();
  const ov = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const downOnBack = useRef(false);
  const [q, setQ] = useState(initial.slice(0, Q_MAX));
  const [pick, setPick] = useState<string | null>(null);
  const v = q.trim();
  const { hits, busy, failed } = useHits(v);
  const sel = Math.max(0, hits.findIndex((h) => h.key === pick));
  const cur = hits[sel];

  useEffect(() => {
    input.current?.focus();
    const release = inertOutside([ov.current, document.getElementById('toasts')]);
    return () => {
      release();
      document.getElementById('gsearch')?.focus();
    };
  }, []);
  useEffect(() => {
    list.current?.querySelector('.gs-it.on')?.scrollIntoView?.({ block: 'nearest' });
  }, [cur?.key]);

  /** 창을 닫고 — 같은 모델 영역이면 화면에도 그 엔터티를 고르게 한다 */
  const leave = (h: Hit) => {
    onClose();
    const t = openTarget(h.to, loc.pathname, loc.search);
    if (t) sendTree({ type: 'select', area: t.area, kind: 'entity', id: t.id, fit: true });
  };
  const onInputKey = (e: KeyboardEvent) => {
    if (composing(e)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const h = hits[Math.min(hits.length - 1, Math.max(0, sel + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (h) setPick(h.key);
    } else if (e.key === 'Enter' && cur) {
      e.preventDefault();
      leave(cur);
      void nav(cur.to);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (composing(e)) return;
      e.stopPropagation();
      e.preventDefault();
      onClose();
      return;
    }
    trapTab(e, box.current);
  };
  const optId = (i: number) => `${id}-o${i}`;

  return (
    <div
      className="overlay open"
      id="gs-ov"
      ref={ov}
      role="dialog"
      aria-modal="true"
      aria-label="전체 검색"
      onKeyDown={onKey}
      onMouseDown={(e) => {
        downOnBack.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && downOnBack.current) onClose();
      }}
    >
      <div className="modal gs-modal" ref={box}>
        <div className="gs-in">
          <SearchIcon />
          <input
            id="gs-q"
            ref={input}
            className="input"
            type="search"
            placeholder="단어·용어·도메인, 신청번호, 엔터티·속성, 화면 이름"
            aria-label="검색어"
            aria-controls="gs-list"
            aria-activedescendant={cur ? optId(sel) : undefined}
            autoComplete="off"
            maxLength={Q_MAX}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPick(null);
            }}
            onKeyDown={onInputKey}
          />
          <kbd>Esc</kbd>
        </div>
        <div id="gs-list" className="gs-list" role="listbox" aria-label="검색 결과" aria-busy={busy} ref={list}>
          {hits.map((h, i) => [
            hits[i - 1]?.group !== h.group && (
              <div className="gs-g" role="presentation" key={`g:${h.group}`}>
                {h.group}
              </div>
            ),
            <Link
              className={`gs-it${i === sel ? ' on' : ''}`}
              role="option"
              id={optId(i)}
              aria-selected={i === sel}
              to={h.to}
              onClick={(e) => {
                // 새 탭으로 여는 클릭은 창을 그대로 둔다
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey) leave(h);
              }}
              key={h.key}
            >
              <span>
                {h.monoFirst && <span className="mono">{h.mono} </span>}
                {h.text}
                {!h.monoFirst && h.mono && <span className="mono caption"> {h.mono}</span>}
              </span>
              <span className="caption muted">{h.sub}</span>
            </Link>,
          ])}
          {!v && <div className="caption muted gs-empty">검색어를 입력하세요. 최근 연 화면·문서는 여기에 보입니다(실제 제품).</div>}
          {!!v && !busy && !hits.length && !failed.length && (
            <div className="caption muted gs-empty">
              ‘{v}’ 결과가 없습니다. 사전에 없는 단어면 모델에서 <b>후보 등록</b>을 하세요.
            </div>
          )}
          {!!v && busy && <div className="caption muted gs-empty">찾는 중…</div>}
          {failed.map((f) => (
            <div className="caption muted gs-empty" role="status" key={f}>
              {f} 찾지 못했습니다. 잠시 후 다시 검색하세요.
            </div>
          ))}
        </div>
        <div className="gs-foot caption muted">↑↓ 이동 · Enter 열기 · 사전은 2글자 이하면 앞부분 일치(23 §6-1)</div>
      </div>
    </div>
  );
}
