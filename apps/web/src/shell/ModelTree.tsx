/**
 * 왼쪽 모델 트리 — 목업 drawTree(app.js 2967줄~)의 틀만: 시스템 줄 · [«] 접기 · 업무 영역 자리 · 아래 고정 링크 · 접힌 아이콘 칸.
 * 시스템 · 업무 영역 · 객체(엔터티 · 관계 …)는 모델 API가 생기는 뒤 작업이 채운다.
 * 접기: [«](3123줄 COLBTN) · [»](3165줄 tr-exp) · Ctrl+B(3478줄, 입력 칸 제외) — 사용자별로 기억(목업 dbm-tree-min-<id>).
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from './icons';

const storeKey = (userId: string) => `neodb-tree-min-${userId}`;

function readMin(userId: string): boolean {
  try {
    return localStorage.getItem(storeKey(userId)) === '1';
  } catch {
    return false;
  }
}

/** 접힘 상태 + Ctrl+B — 트리가 있는 화면에서만 단축키를 듣는다 */
export function useTreeMin(userId: string, active: boolean): [boolean, (v: boolean) => void] {
  const [min, setMinState] = useState(() => readMin(userId));
  const setMin = useCallback(
    (v: boolean) => {
      setMinState(v);
      try {
        localStorage.setItem(storeKey(userId), v ? '1' : '0');
      } catch {
        /* 저장 못 해도 화면은 바뀐다 */
      }
    },
    [userId],
  );
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'b') return;
      const t = e.target as Element | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      setMin(!min);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, min, setMin]);
  return [min, setMin];
}

const here = (pathname: string, to: string) => (pathname === to ? { className: 'on', 'aria-current': 'page' as const } : {});

export function ModelTree({ min, onToggle, pathname }: { min: boolean; onToggle: () => void; pathname: string }) {
  const sysOn = here(pathname, '/system');
  return (
    <nav className="mtree" aria-label="모델 트리">
      <div className="tpanel" id="tp-model">
        <div className="tfull" id="tr-full">
          <div className="thead" id="tr-head">
            <div className="tsys">
              <Link className={`tsys-a${sysOn.className ? ' on' : ''}`} to="/system" aria-current={sysOn['aria-current']} title="시스템 홈">
                <Icon name="db" size={14} />
                <b>시스템 홈</b>
              </Link>
              <button className="tcol" id="tr-col" type="button" aria-expanded={!min} aria-controls="tr-full" aria-label="왼쪽 칸 접기 (Ctrl+B)" title="왼쪽 칸 접기 — 아이콘만 (Ctrl+B)" onClick={onToggle}>
                <Icon name="pclose" />
              </button>
            </div>
            <div className="tsec">
              <span>업무 영역</span>
            </div>
          </div>
          {/* 업무 영역 · 객체 트리 자리 — 모델 API 작업에서 채운다 */}
          <div className="ttree" id="tr-tree" />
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
        <button className="tm-i tm-x" id="tr-exp" type="button" aria-expanded={!min} aria-controls="tr-full" aria-label="왼쪽 칸 펼치기 (Ctrl+B)" title="왼쪽 칸 펼치기 (Ctrl+B)" onClick={onToggle}>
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
