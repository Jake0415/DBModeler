/**
 * 왼쪽 모델 트리 — 목업 drawTree(app.js 2967줄~)의 틀만: 시스템 줄 · [«] 접기 · 업무 영역 자리 · 아래 고정 링크 · 접힌 아이콘 칸.
 * 업무 영역 · 객체 행(T-P3-706) = useTreeModel(자료 · 펼침) → ModelObjTree(행 · 메뉴 · 키보드). 찾기 · 거르기(TreeFilter) · 트리 보는 법(TreeHelp) · 폭(useTreeWidth).
 * 접기: [«](3123줄 COLBTN) · [»](3165줄 tr-exp) · Ctrl+B(3479줄, 입력 칸 제외) — 상태 · 기본 접힘 · 저장은 treeMin.ts.
 * [모델 | 사전] 탭(T-P2-406g · app.js 3482 ~ 3491): 모델 화면이 트리 자료를 올리면 탭이 생기고, 사전 탭은 모델 화면이 그 자리(#tp-dict)에 사전 칸을 그린다.
 *   좌우 화살표로 탭을 바꾼다(목업 Alt+1 · 2는 논리/물리 단축키와 겹쳐 두지 않음). 모델 탭의 #tr-tree에는 그 영역의 보기 · 엔터티 · 속성 행(ModelObjTree).
 * 시스템 바꾸기(D-054 · BH-_shell-080 · app.js 3132): 시스템 줄의 [▾] → 받은 시스템 목록(API가 model.view 범위로 거른 그대로 — 웹에서 따로 거르지 않음) → /system?system=<코드>.
 *   목록은 메뉴를 열 때마다 그 순간의 세션으로 새로 받고(메뉴 전용 조회 — 시스템 목록 공유 캐시는 그리지 않음, TP2407f-R1-01), 답이 오기 전에는 ‘불러오는 중’만.
 *   세션 확인 중(SessionGate — 경로 이동) · 같은 경로에서 나를 다시 묻는 중(DDL 권한 재확인 등)에는 목록을 가리고 요청을 보류한다.
 *   확인 결과 계정 정체가 바뀌었으면(D-056 · sessionIdentity) 캐시가 비워지고 정체 epoch가 올라 새 계정으로 다시 받는다 — 앞 계정 · 앞 조회 범위의 이름은 그리지 않는다.
 *   화면이 연 시스템(curSys — openedSystem)이 지금 시스템(강조 · aria-current).
 *   팝업 역할 menu · 항목 menuitem. 첫 조회 중에 열면 목록이 온 뒤 첫 항목으로 초점(↓ ↑ Home End는 DropMenu).
 * 초점: [«]를 누르면 [»]로, [»]를 누르면 [«]로 옮긴다(3477 · 3478줄). Ctrl+B는 초점을 옮기지 않는다(목업에 규칙 없음).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { useApi, useMeData, useToday } from '../context';
import { addAreaAccess } from '../pages/system/areaRules';
import { fetchSystems } from '../pages/system/useCatalog';
import { useSessionCheck } from '../session/sessionCheck';
import { ME_QUERY_KEY, useIdentityEpoch } from '../session/sessionIdentity';
import { DropMenu } from './DropMenu';
import { Icon } from './icons';
import { ModelObjTree } from './ModelObjTree';
import { NO_FLT, fltText, type Flt } from './objTreeRows';
import { useDensity, type Density } from './prefs';
import { RecentEnts } from './RecentEntList';
import { useToast } from './Toast';
import { setDictHost, setTreeTab, useTreeBridge } from './treeCmdBus';
import { TreeFilter } from './TreeFilter';
import { TreeHelp } from './TreeHelp';
import { readTree, saveTree } from './treeStore';
import { useTreeModel } from './useTreeModel';
import { useTreeWidth } from './useTreeWidth';

/** 메뉴를 열 때마다 새 번호 — 메뉴 전용 조회의 키(열 때마다 다른 키라 앞서 받은 목록을 다시 쓰지 않는다) */
let menuSeq = 0;

/** 시스템 바꾸기 목록 — 메뉴가 열렸을 때만 그려지므로(열 때마다 새로 마운트) 그때 지금 세션으로 받는다 */
function SysItems({ cur, close }: { cur: string | null; close: () => void }) {
  const api = useApi();
  const sc = useSessionCheck();
  const idEpoch = useIdentityEpoch();
  // 나를 다시 묻는 중(경로 이동 없이 — 정체 비교 결과가 나오기 전)이면 목록을 가린다(TP2407f-R3-01)
  const meFetching = useIsFetching({ queryKey: ME_QUERY_KEY }) > 0;
  const hold = sc.checking || meFetching;
  const [open] = useState(() => ++menuSeq);
  // 키 = 이 열림 + 확인을 마친 들어옴 + 계정 정체 epoch — 확인 중에는 묻지 않고, 확인을 마칠 때 · 계정이 바뀔 때마다 새로. 닫으면 바로 버린다(gcTime 0)
  const q = useQuery({
    queryKey: ['shell', 'system-switch', open, sc.epoch, idEpoch],
    enabled: !hold,
    queryFn: ({ signal }) => fetchSystems(api, signal),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const first = useRef<HTMLAnchorElement>(null);
  const ready = !hold && !!q.data;
  // 열 때 항목이 없었으면(첫 조회) 목록이 온 뒤 첫 항목으로 — 초점이 이미 메뉴 안이면 그대로(app.js 2626)
  useEffect(() => {
    const a = first.current;
    if (!ready || !a || a.closest('.menu')?.contains(document.activeElement)) return;
    a.focus();
  }, [ready]);
  if (hold || q.isPending) return <div className="caption muted u-p-16" role="presentation" aria-busy="true">불러오는 중</div>;
  if (q.error) return <div className="caption muted u-p-16" role="alert">시스템 목록을 불러오지 못했습니다</div>;
  return (
    <>
      {q.data.map((s, i) => (
        <Link key={s.code} ref={i === 0 ? first : undefined} role="menuitem" className={`mi${s.code === cur ? ' on' : ''}`} to={`/system?system=${encodeURIComponent(s.code)}`} aria-current={s.code === cur ? 'true' : undefined} onClick={close}>
          <span>{s.name}</span>
          <span className="caption muted u-ml-auto">{`${s.dbms} ${s.dbmsVersion}`.trim()}</span>
        </Link>
      ))}
    </>
  );
}

const here = (pathname: string, to: string) => (pathname === to ? { className: 'on', 'aria-current': 'page' as const } : {});
/** 폭을 조절할 수 있는 화면(목업 tresize — 모델 계열) */
const MODEL_FAMILY = ['/model', '/standardize', '/term-wizard','/ddl', '/outputs', '/import', '/import-excel'];
/** 접힌 레일의 영역 글자 — 앞 두 글자 */
const abbr2 = (name: string): string => [...name.replace(/\s/g, '')].slice(0, 2).join('');

export function ModelTree({ min, onToggle, onNoRoom = () => {}, pathname, curSys = null }: { min: boolean; onToggle: () => void; onNoRoom?: () => void; pathname: string; curSys?: string | null }) {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const { search } = useLocation();
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState<Flt>(NO_FLT);
  // 사용자가 바뀌면 앞 사용자의 찾기 · 거르기를 비운다
  const [uid, setUid] = useState(me.id);
  if (uid !== me.id) {
    setUid(me.id);
    setQ('');
    setFlt(NO_FLT);
  }
  const qRef = useRef<HTMLInputElement>(null);
  const tree = useTreeModel({ curSys, min, q, flt });
  // 행 간격 — 사용자마다 저장, 고르지 않으면 표 밀도 설정
  const density = useDensity();
  const [den, setDen] = useState(() => ({ uid: me.id, v: readTree(me.id).den }));
  const myDen = den.uid === me.id ? den.v : readTree(me.id).den;
  const rowDen: Density = myDen || density;
  const pickDen = (v: Density) => {
    saveTree(me.id, { den: v });
    setDen({ uid: me.id, v });
  };
  const modelish = MODEL_FAMILY.includes(pathname);
  const width = useTreeWidth({ uid: me.id, min, model: modelish, onNoRoom });
  const canNew = !!tree.system && addAreaAccess(me, tree.system, today).state === 'show';
  const toTree = () => document.querySelector<HTMLElement>('#tr-obj [role=treeitem]')?.focus();
  const onFindKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && q) {
      e.preventDefault(); // type=search의 기본 지우기와 겹치지 않게 — 화면의 Esc(닫기)도 받지 않게
      e.stopPropagation();
      setQ('');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      toTree();
    }
  };
  const areaQ = tree.urlArea ? `?area=${encodeURIComponent(tree.urlArea)}` : '';
  const sysOn = here(pathname, '/system');
  // 시스템 홈 = 이 트리의 시스템(주소에 시스템을 달아 다른 시스템이 열리지 않게)
  const sysHref = tree.sysCode ? `/system?system=${encodeURIComponent(tree.sysCode)}` : '/system';
  // 시스템 전체 ERD = 지금 시스템 — 영역을 싣지 않으면 모델 화면이 다른 시스템의 기본 영역으로 연다
  const erdHref = tree.cur ? `/model?sys=1&area=${encodeURIComponent(tree.cur)}` : '/model?sys=1';
  const colRef = useRef<HTMLButtonElement>(null);
  const expRef = useRef<HTMLButtonElement>(null);
  /** 누른 단추가 숨으니 반대쪽 단추로 — 접힘이 화면에 반영된 뒤(숨은 요소에는 초점이 가지 않는다) */
  const focusNext = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    focusNext.current?.focus();
    focusNext.current = null;
  }, [min]);
  const toggleFrom = (other: HTMLButtonElement | null) => {
    focusNext.current = other;
    onToggle();
  };
  const br = useTreeBridge();
  const tabs = !!br.data && br.onPage;
  const tab = tabs ? br.tab : 'm';
  // 마지막 탭 기억(BH-_shell-113) — 모델 화면에 들어올 때 되살리고(트리 행에서 왔으면(tree=) 모델 탭), 그 뒤 바뀐 탭을 저장한다
  const tabsWas = useRef(false);
  useEffect(() => {
    const entered = tabs && !tabsWas.current;
    tabsWas.current = tabs;
    if (!tabs) return;
    if (!entered) return saveTree(me.id, { tab: br.tab });
    if (br.tab === 'm' && readTree(me.id).tab === 'd' && !new URLSearchParams(search).has('tree')) setTreeTab('d', { focus: false });
  }, [tabs, br.tab, me.id]);
  // 사전 탭 요청(openDictTab)은 접힌 트리를 펼친다
  const lastExpand = useRef(br.expand);
  useEffect(() => {
    if (br.expand === lastExpand.current) return;
    lastExpand.current = br.expand;
    if (min) onToggle();
  }, [br.expand]);
  const colBtn = (
    <button ref={colRef} className="tcol" id="tr-col" type="button" aria-expanded={!min} aria-controls="tr-full" aria-label="왼쪽 칸 접기 (Ctrl+B)" title="왼쪽 칸 접기 — 아이콘만 (Ctrl+B)" onClick={() => toggleFrom(expRef.current)}>
      <Icon name="pclose" />
    </button>
  );
  return (
    <nav className={`mtree tden-${rowDen}`} aria-label="모델 트리">
      {tabs && (
        <div className="ltop">
          <div className="ltabs" role="tablist" aria-label="왼쪽 칸" onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const v = tab === 'm' ? 'd' : 'm';
            setTreeTab(v);
            (e.currentTarget.querySelector(`[data-lt="${v}"]`) as HTMLElement | null)?.focus();
          }}>
            <button type="button" role="tab" id="lt-m" aria-controls="tp-model" data-lt="m" aria-selected={tab === 'm'} tabIndex={tab === 'm' ? 0 : -1} onClick={() => (setTreeTab('m'), requestAnimationFrame(() => qRef.current?.focus()))}>
              모델
            </button>
            <button type="button" role="tab" id="lt-d" aria-controls="tp-dict" data-lt="d" aria-selected={tab === 'd'} tabIndex={tab === 'd' ? 0 : -1} onClick={() => (setTreeTab('d'), requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#tp-dict #dict-q')?.focus()))}>
              사전
            </button>
          </div>
          {colBtn}
        </div>
      )}
      {tabs && <div className="tpanel" id="tp-dict" role="tabpanel" aria-labelledby="lt-d" hidden={tab !== 'd'} ref={setDictHost} />}
      <div className="tpanel" id="tp-model" hidden={tab !== 'm'}>
        <div className="tfull" id="tr-full">
          <div className="thead" id="tr-head">
            <div className="tsys">
              <Link className={`tsys-a${sysOn.className ? ' on' : ''}`} to={sysHref} aria-current={sysOn['aria-current']} title={tree.system ? `시스템 홈 · ${tree.system.name} · ${tree.system.dbms} · ${tree.system.code}` : '시스템 홈'}>
                <Icon name="db" size={14} />
                <b>{tree.system?.name ?? '시스템 홈'}</b>
                {tree.system && <span>{`${tree.system.dbms} · ${tree.system.code}`}</span>}
              </Link>
              <DropMenu buttonClass="tsw" ariaLabel="시스템 바꾸기" role="menu" menuLabel="시스템 바꾸기" label={<Icon name="down" size={14} />}>
                {(close) => <SysItems cur={curSys ?? tree.sysCode} close={close} />}
              </DropMenu>
              {!tabs && colBtn}
            </div>
            <div className="thbody">
              <div className="tfrow">
                <label className="tfind">
                  <Icon name="search" size={14} />
                  <input ref={qRef} id="tr-q" type="search" placeholder="엔터티·속성·테이블·용어 찾기" aria-label="모델 객체 찾기" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onFindKey} />
                </label>
                <TreeFilter flt={flt} onFlt={setFlt} den={rowDen} onDen={pickDen} />
              </div>
              {fltText(flt) && (
                <div className="tfbar" id="tr-fbar">
                  <span>{fltText(flt)}</span>
                  <button type="button" className="btn ghost sm" id="tr-fclr" onClick={() => (setFlt(NO_FLT), qRef.current?.focus())}>
                    지우기
                  </button>
                </div>
              )}
            </div>
            <div className="sr-only" id="tr-live" aria-live="polite">
              {q.trim() ? (tree.found ? `${tree.found}건 찾음` : tree.loading.size ? '' : '맞는 객체가 없습니다') : ''}
            </div>
            <div className="tsec">
              <span>업무 영역</span>
              <span className="tsec-r">
                <TreeHelp />
                {canNew && (
                  <Link className="tadd" to={`${sysHref}#new`} aria-label="새 업무 영역" title="새 업무 영역">
                    <Icon name="plus" size={14} />
                  </Link>
                )}
              </span>
            </div>
          </div>
          <div className="ttree" id="tr-tree">
            <ModelObjTree
              key={me.id}
              nodes={tree.nodes}
              cur={tree.cur}
              screen={tree.screen}
              mode={tree.mode}
              onPage={tree.onPage}
              q={q}
              sysName={tree.system?.name ?? ''}
              loading={tree.loading}
              failed={tree.failed}
              onToggle={tree.toggle}
              onFold={tree.fold}
              onOpenAll={tree.openAll}
            />
          </div>
          <div className="tsep" />
          <Link className={`tl${tree.sysErd ? ' on' : ''}`} to={erdHref} aria-current={tree.sysErd ? 'page' : undefined}>
            <Icon name="compare" />
            시스템 전체 ERD
          </Link>
          <Link className={`tl${pathname === '/import-excel' ? ' on' : ''}`} to={`/import-excel${areaQ}`} aria-current={pathname === '/import-excel' ? 'page' : undefined}>
            <Icon name="upload" />
            모델 엑셀 가져오기
          </Link>
          <Link className={`tl${pathname === '/import' ? ' on' : ''}`} to={`/import${areaQ}`} aria-current={pathname === '/import' ? 'page' : undefined}>
            <Icon name="upload" />
            DDL 가져오기
          </Link>
          <div className="tsec">
            <span>최근 연 엔터티</span>
          </div>
          <RecentEnts />
        </div>
      </div>
      <div className="tmini" aria-label="접힌 모델 트리">
        <button ref={expRef} className="tm-i tm-x" id="tr-exp" type="button" aria-expanded={!min} aria-controls="tr-full" aria-label="왼쪽 칸 펼치기 (Ctrl+B)" title="왼쪽 칸 펼치기 (Ctrl+B)" onClick={() => toggleFrom(colRef.current)}>
          <Icon name="popen" />
        </button>
        <Link className={`tm-i${sysOn.className ? ' on' : ''}`} to={sysHref} aria-current={sysOn['aria-current']} aria-label="시스템 홈" title={`시스템 홈${tree.system ? ` · ${tree.system.name}` : ''}`}>
          <Icon name="table" />
        </Link>
        <span className="tm-sep" aria-hidden="true" />
        <div className="tm-grp" role="group" aria-label="업무 영역">
          {tree.areas.map((a) => {
            const on = a.id === tree.famArea;
            return (
              <Link key={a.id} className={`tm-i tm-a${on ? ' on' : ''}`} to={`/model?area=${encodeURIComponent(a.id)}`} aria-current={on ? 'true' : undefined} aria-label={`업무 영역 ${a.name}`} title={`${a.name} — 업무 영역 · 엔터티 ${a.tables}개${on ? ' · 지금 보는 중' : ''}`}>
                <Icon name="area" />
                <span className="tm-ab" aria-hidden="true">
                  {abbr2(a.name)}
                </span>
              </Link>
            );
          })}
        </div>
        <span className="tm-sep" aria-hidden="true" />
        <Link className={`tm-i${tree.sysErd ? ' on' : ''}`} to={erdHref} aria-current={tree.sysErd ? 'page' : undefined} aria-label="시스템 전체 ERD" title="시스템 전체 ERD">
          <Icon name="compare" />
        </Link>
        <Link className={`tm-i${pathname === '/import' || pathname === '/import-excel' ? ' on' : ''}`} to={`/import-excel${areaQ}`} aria-label="가져오기(엑셀 · DDL)" title="가져오기">
          <Icon name="upload" />
        </Link>
      </div>
      <div
        className="tresize"
        id="tr-rs"
        role="separator"
        hidden={!modelish}
        aria-orientation="vertical"
        aria-label="모델 트리 폭"
        {...width.aria}
        tabIndex={0}
        title="끌어서 폭 조절 · 두 번 누르면 기본 폭"
        onPointerDown={width.onPointerDown}
        onKeyDown={width.onKeyDown}
        onDoubleClick={() => toast(`트리 폭을 기본 폭으로 되돌렸습니다 · ${width.reset()}px`, 'info')}
      />
    </nav>
  );
}
