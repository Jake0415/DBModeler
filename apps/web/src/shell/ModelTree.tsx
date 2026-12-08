/**
 * 왼쪽 모델 트리 — 목업 drawTree(app.js 2967줄~)의 틀만: 시스템 줄 · [«] 접기 · 업무 영역 자리 · 아래 고정 링크 · 접힌 아이콘 칸.
 * 시스템 · 업무 영역 · 객체(엔터티 · 관계 …)는 모델 API가 생기는 뒤 작업이 채운다.
 * 접기: [«](3123줄 COLBTN) · [»](3165줄 tr-exp) · Ctrl+B(3479줄, 입력 칸 제외) — 상태 · 기본 접힘 · 저장은 treeMin.ts.
 * [모델 | 사전] 탭(T-P2-406g · app.js 3482 ~ 3491): 모델 화면이 트리 자료를 올리면 탭이 생기고, 사전 탭은 모델 화면이 그 자리(#tp-dict)에 사전 칸을 그린다.
 *   좌우 화살표로 탭을 바꾼다(목업 Alt+1 · 2는 논리/물리 단축키와 겹쳐 두지 않음). 모델 탭의 #tr-tree에는 그 영역의 보기 · 엔터티 · 속성 행(ModelObjTree).
 * 시스템 바꾸기(D-054 · BH-_shell-080 · app.js 3132): 시스템 줄의 [▾] → 받은 시스템 목록(API가 model.view 범위로 거른 그대로 — 웹에서 따로 거르지 않음) → /system?system=<코드>.
 *   목록은 메뉴를 열 때 읽는다(캐시는 세션 사용자 · 범위가 바뀌면 비움 — SessionGate useMe). 화면이 연 시스템(curSys — openedSystem)이 지금 시스템(강조 · aria-current).
 *   팝업 역할 menu · 항목 menuitem. 첫 조회 중에 열면 목록이 온 뒤 첫 항목으로 초점(↓ ↑ Home End는 DropMenu).
 * 초점: [«]를 누르면 [»]로, [»]를 누르면 [«]로 옮긴다(3477 · 3478줄). Ctrl+B는 초점을 옮기지 않는다(목업에 규칙 없음).
 */
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useSystems } from '../pages/system/useCatalog';
import { DropMenu } from './DropMenu';
import { Icon } from './icons';
import { ModelObjTree } from './ModelObjTree';
import { setDictHost, setTreeTab, useTreeBridge } from './treeCmdBus';

/** 시스템 바꾸기 목록 — 메뉴가 열렸을 때만 그려지므로 그때 읽는다 */
function SysItems({ cur, close }: { cur: string | null; close: () => void }) {
  const q = useSystems();
  const first = useRef<HTMLAnchorElement>(null);
  const ready = !!q.data;
  // 열 때 항목이 없었으면(첫 조회) 목록이 온 뒤 첫 항목으로 — 초점이 이미 메뉴 안이면 그대로(app.js 2626)
  useEffect(() => {
    const a = first.current;
    if (!ready || !a || a.closest('.menu')?.contains(document.activeElement)) return;
    a.focus();
  }, [ready]);
  if (q.isPending) return <div className="caption muted u-p-16" role="presentation" aria-busy="true">불러오는 중</div>;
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

export function ModelTree({ min, onToggle, pathname, curSys = null }: { min: boolean; onToggle: () => void; pathname: string; curSys?: string | null }) {
  const sysOn = here(pathname, '/system');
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
    <nav className="mtree" aria-label="모델 트리">
      {tabs && (
        <div className="ltop">
          <div className="ltabs" role="tablist" aria-label="왼쪽 칸" onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const v = tab === 'm' ? 'd' : 'm';
            setTreeTab(v);
            (e.currentTarget.querySelector(`[data-lt="${v}"]`) as HTMLElement | null)?.focus();
          }}>
            <button type="button" role="tab" id="lt-m" aria-controls="tp-model" data-lt="m" aria-selected={tab === 'm'} tabIndex={tab === 'm' ? 0 : -1} onClick={() => setTreeTab('m')}>
              모델
            </button>
            <button type="button" role="tab" id="lt-d" aria-controls="tp-dict" data-lt="d" aria-selected={tab === 'd'} tabIndex={tab === 'd' ? 0 : -1} onClick={() => setTreeTab('d')}>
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
              <Link className={`tsys-a${sysOn.className ? ' on' : ''}`} to="/system" aria-current={sysOn['aria-current']} title="시스템 홈">
                <Icon name="db" size={14} />
                <b>시스템 홈</b>
              </Link>
              <DropMenu buttonClass="tsw" ariaLabel="시스템 바꾸기" role="menu" menuLabel="시스템 바꾸기" label={<Icon name="down" size={14} />}>
                {(close) => <SysItems cur={curSys} close={close} />}
              </DropMenu>
              {!tabs && colBtn}
            </div>
            <div className="tsec">
              <span>업무 영역</span>
            </div>
          </div>
          {/* 업무 영역 · 객체 트리 자리 — 모델 API 작업에서 채운다 */}
          <div className="ttree" id="tr-tree">
            {br.data && <ModelObjTree data={br.data} />}
          </div>
          <div className="tsep" />
          <Link className={`tl${pathname === '/model' ? ' on' : ''}`} to="/model?sys=1">
            <Icon name="compare" />
            시스템 전체 ERD
          </Link>
          <Link className={`tl${pathname === '/import-excel' ? ' on' : ''}`} to="/import-excel" aria-current={pathname === '/import-excel' ? 'page' : undefined}>
            <Icon name="upload" />
            모델 엑셀 가져오기
          </Link>
          <Link className={`tl${pathname === '/import' ? ' on' : ''}`} to="/import" aria-current={pathname === '/import' ? 'page' : undefined}>
            <Icon name="upload" />
            DDL 가져오기
          </Link>
          <div className="tsec">
            <span>최근 연 엔터티</span>
          </div>
          <div id="tr-rec" />
        </div>
      </div>
      <div className="tmini" aria-label="접힌 모델 트리">
        <button ref={expRef} className="tm-i tm-x" id="tr-exp" type="button" aria-expanded={!min} aria-controls="tr-full" aria-label="왼쪽 칸 펼치기 (Ctrl+B)" title="왼쪽 칸 펼치기 (Ctrl+B)" onClick={() => toggleFrom(colRef.current)}>
          <Icon name="popen" />
        </button>
        <Link className={`tm-i${sysOn.className ? ' on' : ''}`} to="/system" aria-current={sysOn['aria-current']} aria-label="시스템 홈" title="시스템 홈">
          <Icon name="table" />
        </Link>
        <span className="tm-sep" aria-hidden="true" />
        <div className="tm-grp" role="group" aria-label="업무 영역" />
        <span className="tm-sep" aria-hidden="true" />
        <Link className="tm-i" to="/model?sys=1" aria-label="시스템 전체 ERD" title="시스템 전체 ERD">
          <Icon name="compare" />
        </Link>
        <Link className={`tm-i${pathname === '/import' || pathname === '/import-excel' ? ' on' : ''}`} to="/import-excel" aria-label="가져오기(엑셀 · DDL)" title="가져오기">
          <Icon name="upload" />
        </Link>
      </div>
    </nav>
  );
}
