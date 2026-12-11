/**
 * 모델 검증 패널(목업 model.html #pn-check 144 ~ 150 · drawCheck 1259 ~ 1295 · 1462 ~ 1493줄). 등급 용어 ‘막음 · 경고’(목업 그대로 — G6F02).
 * - 머리 ‘막음 n · 경고 n’(= 머리 배지 수) · 등급 거르기 칩 · [다시 검사] · 묶음 넷(표준 · 이름/설명 · 구조 · 동기화) — 묶음 안은 코드별 제목(.mc-c)과 표(aria-label = 코드 이름)
 * - 행 동작(checkView.rowAct): [고치기] · [맞추기](표준 맞추기 그 항목) · [예외…](표준 예외 창) · [입력](정의 · 설명 그 자리 저장) · [관계 열기]
 * - 표준 판정은 서버 판정 투영(stdJudgePort) — 아직 없으면 표준 묶음 ‘표준 판정 준비 중’ · 막음이 있으면 ‘표준 맞추기에서 한꺼번에’
 * - 바닥: [엑셀로 내려받기] · [확정 신청 계속] 흐리게 + 이유(aria-describedby) · 아래 기준 안내(정책 › 모델 입력 규칙)
 * 검증 규칙이 없으면(포트 null — D-036) ‘검증 규칙 준비 중’, 신청 422의 서버 항목이 오면 그것으로 그린다.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { MODEL_CHECK_GROUPS, type ModelCheckGroup, type ModelCheckItem } from '@neodb/domain';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { BulkBar } from './BulkBar';
import { checkFileName, checkSheet, codeBlocks, GROUP_NAME, isDefItem, LEVEL_NAME, remainingStd, rowAct, stdHref, stdOfDoc, type Flt } from './checkView';
import { recordException, saveDesc } from './checkWrites';
import { checkGoView } from './confirmRules';
import { ExceptionDialog, type ExceptionTarget } from './ExceptionDialog';
import { checkCounts } from './modelCheckPort';
import type { ConfirmCtl } from './useConfirmCtl';
import { saveXlsx } from './xlsxLite';

type DefEdit = { e: string; ai: string | null };
const LV_BADGE = { block: 'b-danger', warn: 'b-warning' } as const;

export function CheckPanel({ ctl }: { ctl: ConfirmCtl }) {
  const toast = useToast();
  const [flt, setFlt] = useState<Flt>('all');
  const [defEdit, setDefEdit] = useState<DefEdit | null>(null);
  const [defVal, setDefVal] = useState('');
  const [exOf, setExOf] = useState<ExceptionTarget | null>(null);
  /** [관계 한 번에 만들기]가 처리하지 못한 후보의 이유(BH-model-483) */
  const [miss, setMiss] = useState<string[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const h = ctl.host;
  const edit = h.edit ?? null;
  const undoSeq = edit?.undoSeq ?? 0;
  useEffect(() => setMiss([]), [undoSeq]);
  const items = ctl.items;
  const c = items ? checkCounts(items) : null;
  /** 코드 그룹 검사가 빠진 결과인가 */
  const codesOut = ctl.codeState === 'loading' || ctl.codeState === 'failed';
  const sOf = stdOfDoc(h.items);
  // BH-model-342: 열면 첫 항목 버튼에 초점(없으면 제목)
  useLayoutEffect(() => {
    const first = bodyRef.current?.querySelector<HTMLElement>('[data-ckgo]');
    (first ?? headRef.current)?.focus();
  }, []);
  const go = checkGoView({ access: ctl.access, block: ctl.block, hold: ctl.hold, state: ctl.cur?.state ?? null, demo: !!h.demo, lock: ctl.lock, judge: ctl.judgeState, privacy: ctl.privacyWait?.state ?? null });
  // R1-02 ②: 패널이 닫히면 [다시 조회]의 다시 읽기 · 캐시 쓰기를 멈춘다
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const close = () => {
    ctl.open(null);
    document.getElementById('confirm-btn')?.focus();
  };
  const rerun = () => {
    setDefEdit(null);
    setMiss([]);
    const r = ctl.recheck();
    if (!r) return toast('검증 규칙 준비 중 — 확정 신청 때 서버가 다시 검사합니다', 'info');
    if (ctl.host.privacyWait) {
      if (ctl.host.privacyWait.state === 'failed') ctl.host.privacyWait.retry();
      return toast('개인정보 검사를 아직 마치지 못했습니다 — 도메인의 보안 속성을 읽고 있습니다', 'info');
    }
    const k = checkCounts(r);
    toast(`모델 검증을 다시 실행했습니다 — 막음 ${k.block} · 경고 ${k.warn}`, 'info');
  };
  const xls = () => {
    const name = checkFileName(h.systemName, h.areaName, h.ver);
    saveXlsx(name, '모델 검증', checkSheet(items ?? []));
    toast(`모델 검증 결과를 엑셀로 내려받았습니다 — ${name}`, 'info');
  };
  // 465: [관계 열기] — 검증 패널을 접고 그 자리에 관계 패널(목업 1474줄 showRP). 접기를 먼저 불러 뒤따르는 패널 열기가 이긴다
  const openRel = (rid: string) => {
    ctl.open(null);
    h.onOpenRelation?.(rid);
  };
  const openEx = (x: ModelCheckItem) => {
    if (!edit?.guard() || !x.e || !x.a) return;
    setExOf({ entityId: x.e, entityName: x.en ?? '', attrName: x.a });
  };
  const saveEx = (why: string) => {
    const t = exOf;
    setExOf(null);
    if (!t || !edit?.guard()) return;
    const aid = recordException(edit.doc, t.entityId, t.attrName, why);
    if (!aid) return toast(`예외로 둘 속성을 찾지 못했습니다(${t.attrName}) — 이름이 바뀌었거나 삭제됐습니다`, 'danger');
    edit.edited(`‘${t.entityName}.${t.attrName}’을 예외로 기록했습니다 — 남은 미준수 ${remainingStd(items ?? [], t.entityId, aid)}건 · 확정 결재에서 DA가 검토합니다`);
  };
  const isEditing = (x: ModelCheckItem) => !!defEdit && isDefItem(x) && defEdit.e === x.e && defEdit.ai === (x.ai ?? null);
  const toggleInput = (x: ModelCheckItem) => {
    if (!x.e || !edit?.guard()) return;
    if (isEditing(x)) return setDefEdit(null);
    const ent = h.items?.entities.find((y) => y.id === x.e);
    const cur = x.ai ? ent?.attrs.find((y) => y.id === x.ai)?.desc : ent?.desc;
    setDefVal(cur ?? '');
    setDefEdit({ e: x.e, ai: x.ai ?? null });
  };
  const saveDef = (x: ModelCheckItem) => {
    if (!x.e || !edit?.guard()) return;
    const what = x.a ? '설명을' : '정의를';
    const v = defVal.trim();
    if (!v) return toast(`${what} 입력하세요`, 'info');
    try {
      saveDesc(edit.doc, x.e, x.ai ?? null, v);
    } catch {
      setDefEdit(null);
      return toast(`${x.a ? '설명을 저장할 속성을' : '정의를 저장할 엔터티를'} 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다`, 'danger');
    }
    setDefEdit(null);
    edit.edited(`‘${x.en ?? ''}${x.a ? `.${x.a}` : ''}’ ${what} 저장했습니다`);
  };
  const onDefKey = (ev: KeyboardEvent<HTMLInputElement>, x: ModelCheckItem) => {
    if (ev.nativeEvent.isComposing) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      saveDef(x);
    } else if (ev.key === 'Escape') {
      ev.stopPropagation();
      setDefEdit(null);
    }
  };
  // TPG6F02-07(목업 1262줄 ro = !canEdit()): 쓰기 손잡이가 없거나 지금 쓸 수 없으면(담당 범위 밖 · 잠금) [입력] · [예외…]를 숨긴다 — 쓰기 직전 가드는 그대로
  const ro = !edit || !edit.writable();
  const row = (x: ModelCheckItem, i: number) => {
    const act = rowAct(x, { areaId: h.areaId, ro, sOf });
    return (
      <Fragment key={`${x.code}-${x.e}-${x.ai}-${i}`}>
        <tr>
          <td>
            {x.e ? (
              <button type="button" className="linkbtn" data-ckgo={x.e} data-ckai={x.ai ?? undefined} title="캔버스에서 보기" onClick={() => h.onFocus(x.e!, x.ai ?? undefined)}>
                {x.en}
                {x.a ? `.${x.a}` : ''}
              </button>
            ) : (
              <span>{x.en ?? '—'}</span>
            )}
          </td>
          <td className="caption">{x.msg}</td>
          <td className="ck-act">
            {act.fix && (
              <Link className="btn sm" to={act.fix.href}>
                {act.fix.label}
              </Link>
            )}
            {act.ex && (
              <button type="button" className="btn sm ghost" onClick={() => openEx(x)}>
                예외…
              </button>
            )}
            {act.input && (
              <button type="button" className="btn sm" aria-expanded={isEditing(x)} onClick={() => toggleInput(x)}>
                입력
              </button>
            )}
            {act.rel && (
              <button type="button" className="btn sm" onClick={() => openRel(act.rel!)}>
                관계 열기
              </button>
            )}
          </td>
        </tr>
        {isEditing(x) && (
          <tr className="mc-edit">
            <td colSpan={3}>
              <div className="mc-in">
                <input
                  className="input"
                  type="text"
                  id="mc-def"
                  autoFocus
                  aria-label={`${x.en ?? ''}${x.a ? `.${x.a}` : ''} ${x.a ? '설명' : '정의'}`}
                  placeholder={x.a ? '예: 이 자금이 들어오거나 나간 날짜' : '예: 프로젝트의 기본 정보를 관리한다'}
                  value={defVal}
                  onChange={(ev) => setDefVal(ev.target.value)}
                  onKeyDown={(ev) => onDefKey(ev, x)}
                />
                <button type="button" className="btn sm primary" onClick={() => saveDef(x)}>
                  저장
                </button>
              </div>
              <div className="caption muted">Enter 저장 · Esc 취소 · {ctl.checkRules.minLen}자 이상, 이름과 다르게 — 테이블 정의서와 주석(COMMENT)에 들어갑니다</div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };
  const group = (g: ModelCheckGroup) => {
    const all = (items ?? []).filter((x) => x.grp === g);
    const k = checkCounts(all);
    const blocks = codeBlocks(items ?? [], g, flt);
    return (
      <details className="mc-g" data-g={g} open key={g}>
        <summary>
          {GROUP_NAME[g]} <span className={`badge${k.block ? ' b-danger' : ''}`}>막음 {k.block}</span>
          <span className={`badge${k.warn ? ' b-warning' : ''}`}>경고 {k.warn}</span>
          {g === 'sync' && (
            <span className="badge b-danger" title="편집 중에는 경고로 보이고, 확정 신청 · 승인 재검사에서는 막음입니다">
              신청 때 막음
            </span>
          )}
        </summary>
        <BulkBar ctl={ctl} grp={g} items={all} miss={miss} onMiss={setMiss} focus={() => headRef.current?.focus()} />
        {g === 'std' && !ctl.judged && <div className="caption muted">표준 판정 준비 중 — 확정 신청 때 서버가 다시 검사합니다</div>}
        {g === 'std' && (ctl.judgeState === 'pending' || ctl.judgeState === 'failed') && (
          <div className="caption muted" id="ck-judge-wait">
            {ctl.judged ? '표준 판정을 다시 만드는 중 — 위 항목은 이전 판정입니다. ' : ''}
            {ctl.judgeState === 'failed' ? '표준 판정을 읽지 못했습니다. ' : ''}최신 판정을 받기 전에는 확정 신청하지 않습니다.{' '}
            <button type="button" className="linkbtn" id="ck-rejudge" onClick={() => void ctl.judgeNow(() => mounted.current)}>
              다시 조회
            </button>
          </div>
        )}
        {g === 'std' && k.block > 0 && (
          <div className="caption">
            <Link to={stdHref(h.areaId)}>표준 맞추기에서 한꺼번에</Link>
          </div>
        )}
        {g === 'sync' && h.sync && edit && all.length > 0 && (
          // 목업 bulkBar('sync') 1336 — BH-model-501
          <div className="mc-bulk" role="group" aria-label="한 번에 처리">
            <span className="mc-b1">
              <span>
                물리에 반영 대기 <b>{all.length}</b>건
              </span>
              <button type="button" className={`btn sm${h.sync.why ? ' disabled' : ''}`} data-mcb="sync" {...(h.sync.why ? { 'aria-disabled': true, 'aria-describedby': 'mcb-why-sync' } : {})} onClick={() => (h.sync!.why ? toast(h.sync!.why, 'info') : h.sync!.apply())}>
                물리에 반영
              </button>
            </span>
            {h.sync.why && (
              <span className="caption muted" id="mcb-why-sync">
                {h.sync.why}
              </span>
            )}
          </div>
        )}
        {g === 'sync' && (
          <div className="caption muted">
            {all.length
              ? '물리 보기 · 작업본 DDL은 마지막 [물리에 반영] 모델입니다 — 반영하기 전에는 논리 변경이 DDL에 없습니다. 편집 중에는 경고, 확정 신청 · 승인에서는 막음이며 편집 · 저장은 막지 않습니다.'
              : '논리 모델과 물리 모델이 같습니다.'}
          </div>
        )}
        {blocks.length ? (
          blocks.map((b) => (
            <Fragment key={b.code}>
              <div className="mc-c">
                <span className={`badge ${LV_BADGE[b.lvl]}`}>{LEVEL_NAME[b.lvl]}</span>
                {b.name} <span className="faint">{b.total}</span>
              </div>
              <table className="tbl ck-tbl" aria-label={b.name}>
                <tbody>{b.rows.map(row)}</tbody>
              </table>
              {b.total > b.rows.length && <div className="caption muted">외 {b.total - b.rows.length}건 — 위 항목을 풀면 이어서 보입니다</div>}
            </Fragment>
          ))
        ) : (
          <div className="caption faint">{all.length ? '이 등급에는 항목이 없습니다' : '문제 없음'}</div>
        )}
      </details>
    );
  };
  const R = ctl.checkRules;
  return (
    <aside className="rpanel open" id="pn-check" aria-labelledby="ck-t">
      <div className="rp-head">
        <div className="t">
          <h2 id="ck-t" ref={headRef} tabIndex={-1}>
            모델 검증
          </h2>
          <span className={`badge ${c ? (c.block ? 'b-danger' : ctl.privacyWait ? '' : 'b-success') : ''}`} id="ck-n">
            막음 {c && (c.block || !ctl.privacyWait) ? c.block : '—'}
          </span>
          <span className={`badge${c?.warn ? ' b-warning' : ''}`} id="ck-w">
            경고 {c ? c.warn : '—'}
          </span>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="caption muted u-mt-4">
          표준 · 이름/설명 · 구조를 한곳에서 점검합니다. <b>막음</b>이 0건이어야 확정 신청할 수 있고, <b>경고</b>는 확인만 하면 됩니다.
        </div>
      </div>
      <div className="rp-body" id="ck-body" ref={bodyRef}>
        <div className="mc-flt" role="group" aria-label="등급 거르기">
          {c &&
            (
              [
                ['all', '전체', items!.length],
                ['block', '막음', c.block],
                ['warn', '경고', c.warn],
              ] as const
            ).map(([k, l, n]) => (
              <button key={k} type="button" className={`chip${flt === k ? ' on' : ''}`} data-mcf={k} aria-pressed={flt === k} onClick={() => (setFlt(k), setDefEdit(null))}>
                {l} <span className="n">{n}</span>
              </button>
            ))}
          <span className="grow" />
          <button type="button" className="btn sm ghost" id="rev-run" onClick={rerun}>
            다시 검사
          </button>
        </div>
        {!items ? (
          <div className="banner info u-mt-8">
            <Icon name="info" />
            <div>검증 규칙 준비 중 — 확정 신청 때 서버가 다시 검사합니다</div>
          </div>
        ) : (
          <>
            {codesOut && (
              <div className={`banner ${ctl.codeState === 'failed' ? 'danger' : 'info'} u-mt-8`} id="ck-codes" role="status">
                <Icon name={ctl.codeState === 'failed' ? 'err' : 'info'} />
                <div className="grow">{ctl.codeState === 'failed' ? '컬럼 코드 그룹을 확인하지 못했습니다 — 아래 결과에 코드 그룹 검사가 빠져 있습니다.' : '컬럼 코드 그룹을 확인하는 중입니다 — 끝나면 결과가 바뀔 수 있습니다.'}</div>
                {ctl.codeState === 'failed' && (
                  <button type="button" className="btn sm" onClick={ctl.codeRetry}>
                    다시 시도
                  </button>
                )}
              </div>
            )}
            {ctl.privacyWait && (
              <div className="banner info u-mt-8" id="ck-privacy-wait" role="status">
                <Icon name="info" />
                <div className="grow">
                  {ctl.privacyWait.state === 'failed'
                    ? '도메인의 보안 속성을 읽지 못해 개인정보 검사를 마치지 못했습니다. 검사를 마치기 전에는 확정 신청하지 않습니다.'
                    : '개인정보 검사 중 — 도메인의 보안 속성을 읽고 있습니다. 검사를 마치기 전에는 확정 신청하지 않습니다.'}
                </div>
                {ctl.privacyWait.state === 'failed' && (
                  <button type="button" className="btn sm" id="ck-reprivacy" onClick={ctl.privacyWait.retry}>
                    다시 조회
                  </button>
                )}
              </div>
            )}
            {!c!.block && !codesOut && !ctl.privacyWait && (
              <div className="banner success u-mt-8">
                <Icon name="check" />
                <div>
                  <b>막음이 없습니다</b> — 확정 신청을 이어서 할 수 있습니다.
                </div>
              </div>
            )}
            {MODEL_CHECK_GROUPS.map(group)}
          </>
        )}
        <div className="caption muted u-mt-12" id="ck-basis">
          논리 · 물리 동기화: 물리에 반영하지 않은 논리 변경은 편집 중 경고, 확정 신청 · 승인 재검사에서 막음. 정의 · 설명 기준: 비어 있음 = <b>{LEVEL_NAME[R.defEmpty]}</b> · 이름과 같음 · {R.minLen}자 미만 ={' '}
          <b>{R.defShort === 'off' ? '검사 안 함' : LEVEL_NAME[R.defShort]}</b> — <Link to="/rules#model-input">정책 › 모델 입력 규칙</Link>에서 기관이 정합니다.{ctl.policyFailed ? ' 저장된 기준을 읽지 못해 기본값으로 판정했습니다.' : ''} [고치기]는 표준 맞추기의 그 항목으로 갑니다. 예외는 건마다 사유를 남기고 확정 결재에서 DA가 검토합니다.
        </div>
      </div>
      <div className="rp-foot">
        <button type="button" className="btn" id="rev-xls" onClick={xls}>
          엑셀로 내려받기
        </button>
        <span className="grow" />
        <span className="caption muted" id="ck-go-why" hidden={go.hidden || !go.why}>
          {go.why}
        </span>
        {!go.hidden && (
          <button
            type="button"
            className={`btn primary${go.why ? ' disabled' : ''}`}
            id="ck-go"
            aria-disabled={go.why ? 'true' : undefined}
            aria-describedby={go.why ? 'ck-go-why' : undefined}
            onClick={() => (go.why ? toast(go.why, 'info') : ctl.open('confirm'))}
          >
            {go.label}
          </button>
        )}
      </div>
      {exOf && <ExceptionDialog target={exOf} onClose={() => setExOf(null)} onSave={saveEx} />}
    </aside>
  );
}
