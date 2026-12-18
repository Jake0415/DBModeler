/**
 * 모델 화면 머리 — 경로(시스템 / 영역) · 영역 화면 메뉴 · 버전 배지 #ver · 저장 상태 #savest · 접속자 #avs · [⋯] · #confirm-btn 자리(603).
 * 저장 · 접속자는 포트 값으로만 그린다(BH-model-029 ~ 031 · 037 · 038). 603 자리: #ver(SnapBadge) · ⋯ 메뉴(ConfirmMoreItems) · #confirm-btn(ConfirmButton) — 603w가 꽂는다.
 */
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { Area, Me, System } from '@neodb/api-client';
import { DropMenu } from '../../shell/DropMenu';
import { AreaCrumbs, AreaNav } from '../ddl/AreaHead';
import type { SessionState } from './collabPort';
import { presenceLabel, saveLabel, verBadge, type EditAccess } from './modelRules';
import { useSaveDefer } from './registry';
import { ConfirmButton, ConfirmMoreItems } from '../model-confirm/ConfirmButton';
import { snapOf } from '../model-confirm/host';
import { SnapBadge } from '../model-confirm/SnapBanner';
import type { ConfirmCtl } from '../model-confirm/useConfirmCtl';
import type { WorkBtn } from './workRules';
import { ExportMenu } from './export/ExportMenu';
import type { ErdExportCtl } from './export/useErdExport';
import { openLibrary } from './panel/W2Library';

/** 더 보기의 작업본 기록 · 지운 항목 · 가져오기 취소(T-P2-406r — 목업 #mi-work · #mi-trash · #mi-impundo 31 ~ 33 · drawMore 2453). null = 숨김 */
export interface WorkMenu {
  work: (() => void) | null;
  trash: { n: number; fn(): void } | null;
  impundo: { label: string; why: string | null; fn(): void } | null;
}

/** 작성 상태(FB-3 — T-P2-G6F12c): 작업 버전 머리 배지 ‘v<n> · <작성 상태>’(workRules.workBadge) · #work-done(workButton). null = 잠금 배지 · 버튼 없음 */
export interface WorkHead {
  badge: { text: string; cls: string; title: string } | null;
  btn: (WorkBtn & { onClick(): void }) | null;
}

/** 예시 화면 — 주소 ?state=resolved | applied(목업 model.html 274 · 286 — 데이터 예시일 뿐 잠금이 아니다) */
export type Demo = 'resolved' | 'applied';
export function demoOf(search: string): Demo | null {
  const s = new URLSearchParams(search).get('state');
  return s === 'resolved' || s === 'applied' ? s : null;
}
/** 예시 화면 편집 시도(목업 315) — 쓰기 직전 확인이 이 문구로 막는다 */
export const DEMO_RO = '예시 화면은 조회 전용입니다 — 저장·확정 신청이 되지 않습니다. 실제 작업은 메뉴의 업무 영역에서 하세요';
const DEMO_BADGE = '예시 · 저장 안 함';
const DEMO_NAME: Record<Demo, string> = { resolved: '미준수 해결 후', applied: '표준 맞추기 적용 후' };

export function ModelHead({ me, area, system, state, access, onRetry, confirm, work, copyTail, workHead, erd = null, demo = null, bad = 0 }: { /** ERD 이미지 내보내기(T-P3-033) — 없으면 자리 없음 */ erd?: ErdExportCtl | null; demo?: Demo | null; bad?: number; me: Me; area: Area; system: System; state: SessionState; access: EditAccess; onRetry(): void; confirm?: ConfirmCtl; work?: WorkMenu; copyTail?: boolean; workHead?: WorkHead }) {
  // 서버 state 알림으로 검토 중 · 확정이 되면(BH-model-028 · 033 · 037) 배지 · 머리를 그 상태로 — 못 저장한 편집이 있으면 머리는 그 이유(저장 안 됨 · 버전 잠김)
  const lockedAs = state.lock?.reason === 'review' || state.lock?.reason === 'confirmed' ? state.lock.reason : null;
  const lockBadge = verBadge(lockedAs ? { ...area.version, state: lockedAs } : area.version);
  // 작업 버전이면 작성 상태를 한 배지로(목업 drawWorkBar) — 결재 중 · 확정(세션 잠금 포함)은 잠금 배지가 우선
  const wb = !lockedAs ? (workHead?.badge ?? null) : null;
  const badge = wb ? { text: wb.text, title: wb.title } : lockBadge;
  const wbtn = !lockedAs ? (workHead?.btn ?? null) : null;
  const ro =
    lockedAs && state.save.kind !== 'err' && state.save.kind !== 'kept'
      ? { ver: area.version.ver, state: lockedAs, tip: null }
      : access.state === 'show' || state.lock || (access.state === 'dim' && access.cause === 'port' && state.save.kind !== 'ok')
        ? null
        : { ver: area.version.ver, state: area.version.state, tip: access.state === 'hidden' ? access.tip : access.reason };
  const defer = useSaveDefer();
  // 중복 속성 해소 창이 열린 동안 = 저장 대기(목업 dupFlow setSave('run', …) — TP2406c-07 · F-1770 저장만 미룸)
  const save0 = defer ? { text: defer.save, dot: 'run' as const, title: defer.save, retry: false } : saveLabel(state.save, ro);
  // 이 영역에 이 브라우저 보관본이 있으면 ‘저장됨’ 뒤에 ‘ · 보관본 있음’(BH-model-029 · 목업 drawRecover U-10)
  const save = copyTail && save0.dot === 'ok' ? { ...save0, text: `${save0.text} · 보관본 있음`, title: `${save0.title} · 보관본 있음` } : save0;
  const locked = area.version.state !== 'edit' || lockedAs !== null;
  const myMode = access.state === 'show' ? 'edit' : 'view';
  const presence = presenceLabel(state.others, myMode, state.conn, locked);
  const a = encodeURIComponent(area.id);
  const snap = snapOf(useLocation().search);
  const [expOpen, setExpOpen] = useState(false);
  return (
    <>
    <div className={`page-header${state.conn === 'offline' ? ' offline' : ''}`}>
      <AreaCrumbs area={area} system={system} />
      <h1 className="crumb" title={area.name}>
        <b>{area.name}</b>
      </h1>
      {/* 사본(?snap=) 보기면 DDL · 산출물도 그 사본 기준(BH-model-026) · ‘표준 맞추기’ 배지 = 미준수 수(027) */}
      <AreaNav area={area} here="model" snap={snap} bad={snap ? 0 : bad} />
      <span className={`badge mono${wb?.cls ? ` ${wb.cls}` : ''}`} id="ver" title={badge.title}>
        {demo ? DEMO_BADGE : confirm ? <SnapBadge ctl={confirm} fallback={badge.text} /> : badge.text}
      </span>
      <span className={`savest${save.dot === 'err' ? ' err' : save.dot === 'kept' ? ' kept' : ''}`} id="savest" aria-live="polite" title={save.title} data-state={save.dot}>
        {save.dot !== 'none' && <span className={`sdot ${save.dot}`} />}
        {save.text}
        {save.retry && (
          <button type="button" className="btn sm" id="save-retry" onClick={onRetry}>
            다시 시도
          </button>
        )}
      </span>
      <div className="avs" id="avs" title="이 업무 영역에 접속한 사람">
        <span id="av-list">
          <span className="av" style={{ background: 'var(--ds-gray-1000)' }} title={`${me.name} · ${myMode === 'edit' ? '편집 중' : '조회'}`}>
            {me.name.slice(-2, -1) || me.name[0]}
          </span>
          {state.others.map((o) => (
            <span key={o.id} className={`av${o.mode === 'view' ? ' view' : ''}`} style={o.mode === 'edit' ? { background: o.color } : undefined} title={`${o.name} · ${o.mode === 'edit' ? '편집 중' : '조회'}`}>
              {o.name[0]}
            </span>
          ))}
        </span>
        <span className="cap" id="avcap">
          {presence}
        </span>
      </div>
      <div className="actions">
        <DropMenu label="⋯" ariaLabel="더 보기" buttonClass="btn u-w-32 u-p-0 u-jc-c" wrapClass="u-rel" role="menu" menuLabel="더 보기">
          {(close) => (
            <>
              <Link className="mi" role="menuitem" to={`/import-excel?area=${a}`} onClick={close}>
                모델 엑셀 가져오기
              </Link>
              <Link className="mi" role="menuitem" to={`/import?area=${a}`} onClick={close}>
                DDL 가져오기
              </Link>
              {/* 목업 24 ~ 26줄 차례 — 가져오기 · 이미지로 내보내기 · 확정본 비교 · 보기. 확정본이 없으면 비교 항목은 없다(BH-model-044) */}
              {erd && (
                <button type="button" className="mi" role="menuitem" id="mi-export" onClick={() => (close(), setExpOpen(true))}>
                  이미지로 내보내기
                </button>
              )}
              {/* T-P5-406 · BH-model-550: 공통 엔터티 라이브러리(목업 #mi-lib 28줄) — 보기는 전체(model.view) */}
              {!demo && (
                <button type="button" className="mi" role="menuitem" id="mi-lib" onClick={() => (close(), openLibrary())}>
                  공통 엔터티 라이브러리
                </button>
              )}
              {confirm && <ConfirmMoreItems ctl={confirm} close={close} />}
              {work && (work.work || work.trash || work.impundo) && <div className="msep" id="mi-work-sep" />}
              {work?.work && (
                <button type="button" className="mi" role="menuitem" id="mi-work" onClick={() => (close(), work.work!())}>
                  작업본 기록
                </button>
              )}
              {work?.trash && (
                <button type="button" className="mi" role="menuitem" id="mi-trash" onClick={() => (close(), work.trash!.fn())}>
                  지운 항목 <span className="faint" id="mi-trash-n">{work.trash.n ? `${work.trash.n}묶음` : '없음'}</span>
                </button>
              )}
              {work?.impundo && (
                <button
                  type="button"
                  className="mi"
                  role="menuitem"
                  id="mi-impundo"
                  aria-disabled={work.impundo.why ? true : undefined}
                  title={work.impundo.why ?? undefined}
                  aria-describedby="mi-impundo-why"
                  onClick={() => (close(), work.impundo!.fn())}
                >
                  <span id="mi-impundo-t">{work.impundo.label}</span>
                  <span className="sr-only" id="mi-impundo-why">
                    {work.impundo.why ? `, 사용할 수 없음: ${work.impundo.why}` : ''}
                  </span>
                </button>
              )}
            </>
          )}
        </DropMenu>
        {erd && <ExportMenu ctl={erd} area={area} system={system} versions={confirm?.versions ?? null} open={expOpen} setOpen={setExpOpen} snap={snap} />}
        {wbtn && (
          <button
            type="button"
            className={`btn${wbtn.why ? ' disabled' : ''}`}
            id="work-done"
            data-st={wbtn.st}
            title={wbtn.why ?? wbtn.title}
            {...(wbtn.why ? { 'aria-disabled': true, 'aria-describedby': 'work-done-why' } : {})}
            onClick={wbtn.onClick}
          >
            {wbtn.text}
          </button>
        )}
        {wbtn?.why && (
          <span className="sr-only" id="work-done-why">
            {wbtn.why}
          </span>
        )}
        {confirm && <ConfirmButton ctl={confirm} />}
      </div>
    </div>
    {demo && (
      <div className="banner" id="ban-view" style={{ display: 'flex' }}>
        <div className="grow">
          <b>예시 화면</b> ({DEMO_NAME[demo]}) — 조회 전용입니다. 저장·확정 신청·판정 기록이 되지 않습니다. <Link to={`/model?area=${a}`}>실제 작업 화면으로</Link>
        </div>
      </div>
    )}
    </>
  );
}
