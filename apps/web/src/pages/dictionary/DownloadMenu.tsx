/**
 * 사전 머리 [내려받기 ▾] — 목업 dictionary.html 48 ~ 53줄(메뉴) · 316 ~ 317줄(건수 안내) · 433 ~ 448줄(동작), 07 E1.
 * - 편집용 엑셀 — 현재 검색 결과(scope filter) · 기관 사전 전체(scope org) · 빈 양식(scope blank — 기준본 기록 없음)
 * - 서버가 기준본을 기록하고(X-Baseline-Id) 숨김 · 보호 열(항목 ID · 버전 · 기준본 · 행 서명)을 넣은 파일을 준다 — 화면은 저장 + 알림만
 * - 권한 dict.view(역할 전원 — 사전 화면 경로 가드와 같다). 실패는 서버 문구로 알린다(403도 조용히 넘기지 않는다)
 * 계약은 한 파일 한 종류(kind 필수)라 통합 검색 종류 칩을 그대로 보내고, 전체 · 엔터티 용어면 용어로 보낸다(exportKindOf).
 */
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { useApi } from '../../context';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { Icon } from '../../shell/icons';
import { saveBlob } from '../ddl/outputsPort';
import { condParams, searchQuery, type Cond } from './cond';
import { blankFileName, blankNote, createDictExport, exportKindOf, type ExportScope } from './exportPort';


/** 현재 검색 결과 항목 안내(목업 316줄) — 기관 항목이 없으면 고를 수 없다 */
export function filterNote(org: number, all: number): string {
  return org ? `기관 ${org}건(공통 ${Math.max(0, all - org)}건은 참고 시트) · 숨김 열(항목 ID·버전·기준본)` : '이 검색 결과에는 편집할 기관 항목이 없습니다 — 공통표준은 기관에서 편집할 수 없습니다';
}

export function DownloadMenu({ cond }: { cond: Cond }) {
  const api = useApi();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);

  // 건수 — 메뉴를 열 때 지금 조건으로(기관 · 전체). 공통만 보는 중이면 기관 0
  const counts = useQuery({
    queryKey: ['dict', 'export-count', condParams(cond)],
    enabled: open,
    retry: false,
    queryFn: async ({ signal }) => {
      const base = { ...searchQuery(cond), limit: 1 };
      const [o, a] = await Promise.all([
        cond.src === 'common' ? Promise.resolve(null) : api.call('dictionarySearchItems', { query: { ...base, src: 'org' }, signal }),
        api.call('dictionarySearchItems', { query: base, signal }),
      ]);
      if ((o && !o.ok) || !a.ok) return null;
      return { org: o ? (o.ok ? o.data.total : 0) : 0, all: a.data.total };
    },
  });
  const c = counts.data ?? null;

  const close = (back: boolean) => {
    setOpen(false);
    if (back) btnRef.current?.focus();
  };
  // 열면 첫 고를 수 있는 항목으로(목업 433줄)
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('.mi:not([aria-disabled="true"])')?.focus();
  }, [open, c]);
  // 바깥 클릭 · Esc로 닫는다
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  // 변경 내역 등에서 #download로 오면 메뉴를 연다 — 해시는 한 번 쓰고 지운다(목업 445 · 448줄)
  useEffect(() => {
    if (loc.hash !== '#download') return;
    setOpen(true);
    void nav({ pathname: loc.pathname, search: loc.search, hash: '' }, { replace: true });
  }, [loc.hash, loc.pathname, loc.search, nav]);

  const run = async (scope: ExportScope) => {
    close(true);
    if (busy) return;
    setBusy(true);
    try {
      const q = cond.q.trim();
      const r = await createDictExport({
        kind: exportKindOf(cond.kind),
        scope,
        ...(scope === 'filter' && q ? { q } : {}),
        ...(scope === 'filter' ? { filters: condParams(cond) } : {}),
      });
      if (!r.ok) {
        if (r.status === 401) {
          const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
          if (to) return void nav(to.to, { replace: true, state: to.state });
        }
        toast(r.status === 403 ? r.error.message : failureSentence('내려받지 못했습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
        return;
      }
      const kind = exportKindOf(cond.kind);
      const name = r.fileName || (scope === 'blank' ? blankFileName(kind) : 'KDA표준사전_기준.xlsx');
      saveBlob(r.blob, name);
      if (scope === 'blank') toast(blankNote(name, kind), 'info');
      else toast(`${name} — ${scope === 'filter' && c ? `기관 ${c.org}건 · ` : ''}기준본 ${r.baselineId ?? '—'} 기록(빠짐·충돌 판정 기준)`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const filterOff = !!c && !c.org;
  return (
    <span className="u-rel" ref={wrapRef}>
      <button
        ref={btnRef}
        className="btn"
        type="button"
        id="b-dl"
        aria-haspopup="true"
        aria-expanded={open ? 'true' : 'false'}
        aria-busy={busy || undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        내려받기
        <Icon name="down" />
      </button>
      <div className={`menu${open ? ' open' : ''}`} id="dl-menu" role="menu" ref={menuRef} hidden={!open} style={{ width: 340 }}>
        <button className="mi" role="menuitem" type="button" data-dl="filter" aria-disabled={filterOff || undefined} onClick={() => !filterOff && void run('filter')} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, textAlign: 'left' }}>
          <b>편집용 엑셀 — 현재 검색 결과</b>
          <div className="caption muted" id="dl-n">
            {c ? filterNote(c.org, c.all) : ''}
          </div>
        </button>
        <button className="mi" role="menuitem" type="button" data-dl="all" onClick={() => void run('org')} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, textAlign: 'left' }}>
          <b>편집용 엑셀 — 기관 사전 전체</b>
          <div className="caption muted">종류별 시트 · 숨김 열(항목 ID·버전·기준본) · 계산 칸 잠금</div>
        </button>
        <button className="mi" role="menuitem" type="button" data-dl="blank" onClick={() => void run('blank')} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, textAlign: 'left' }}>
          <b>빈 양식</b>
          <div className="caption muted">새 항목 등록·초기 적재용 · 안내·목록 시트</div>
        </button>
        <div className="caption muted" style={{ padding: '6px 10px' }}>
          공통 항목은 ‘참고’ 시트(조회 전용)로만 들어갑니다. 신청 중 항목은 승인된 값 + ‘진행 중 신청’ 표시.
        </div>
      </div>
    </span>
  );
}
