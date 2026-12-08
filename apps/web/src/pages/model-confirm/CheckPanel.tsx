/**
 * 모델 검증 패널 — 틀만(조정자 결정 ④, 목업 model.html #pn-check 144 ~ 150 · drawCheck 1259 ~ 1295줄).
 * 603 몫: 열기 · 머리 ‘차단 n · 경고 n’(= 머리 배지 수) · 묶음 넷 표 · 등급 거르기 칩 · [다시 검사] · 항목 이름 → host.onFocus ·
 * [확정 신청 계속] 흐리게 + 이유(aria-describedby) / 차단 0 → 성공 띠 + PN-38 · 닫기 초점 복귀.
 * 판정 내용 · 고치기 동작(엑셀 · [입력] · [예외…] · 게이트 A · 코드별 묶음 이름)은 504 · 406c 몫 — 여기는 표준 항목의 [고치기] 링크 자리만.
 * 검증 규칙이 없으면(포트 null — D-036) ‘검증 규칙 준비 중’, 신청 422의 서버 항목이 오면 그것으로 그린다. 등급 용어 ‘차단 · 경고’(F-009).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { MODEL_CHECK_GROUPS, type ModelCheckGroup, type ModelCheckItem } from '@neodb/domain';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { checkGoView } from './confirmRules';
import { checkCounts } from './modelCheckPort';
import type { ConfirmCtl } from './useConfirmCtl';

const GROUP_NAME: Readonly<Record<ModelCheckGroup, string>> = { std: '표준', name: '이름 · 설명', struct: '구조', sync: '논리 · 물리 동기화' };
type Flt = 'all' | 'block' | 'warn';

export function CheckPanel({ ctl }: { ctl: ConfirmCtl }) {
  const toast = useToast();
  const [flt, setFlt] = useState<Flt>('all');
  const bodyRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const items = ctl.items;
  const c = items ? checkCounts(items) : null;
  // BH-model-342: 열면 첫 항목 버튼에 초점(없으면 제목)
  useLayoutEffect(() => {
    const first = bodyRef.current?.querySelector<HTMLElement>('[data-ckgo]');
    (first ?? headRef.current)?.focus();
  }, []);
  const go = checkGoView({ access: ctl.access, block: ctl.block, hold: ctl.hold, state: ctl.cur?.state ?? null, demo: !!ctl.host.demo, lock: ctl.lock });
  const close = () => {
    ctl.open(null);
    document.getElementById('confirm-btn')?.focus();
  };
  const rerun = () => {
    const r = ctl.recheck();
    if (!r) return toast('검증 규칙 준비 중 — 확정 신청 때 서버가 다시 검사합니다', 'info');
    const k = checkCounts(r);
    toast(`모델 검증을 다시 실행했습니다 — 차단 ${k.block} · 경고 ${k.warn}`, 'info');
  };
  const row = (x: ModelCheckItem, i: number) => (
    <tr key={`${x.code}-${x.e}-${x.ai}-${i}`}>
      <td>
        {x.e ? (
          <button type="button" className="linkbtn" data-ckgo={x.e} data-ckai={x.ai ?? undefined} title="캔버스에서 보기" onClick={() => ctl.host.onFocus(x.e!, x.ai ?? undefined)}>
            {x.en}
            {x.a ? `.${x.a}` : ''}
          </button>
        ) : (
          <span>{x.en ?? '—'}</span>
        )}
      </td>
      <td className="caption">{x.msg}</td>
      <td className="ck-act">
        {x.grp === 'std' && x.e && (
          <Link className="btn sm" to={`/standardize?area=${encodeURIComponent(ctl.host.areaId)}&f=todo&e=${encodeURIComponent(x.e)}${x.ai ? `&a=${encodeURIComponent(x.ai)}` : ''}`}>
            고치기
          </Link>
        )}
      </td>
    </tr>
  );
  const group = (g: ModelCheckGroup) => {
    const all = (items ?? []).filter((x) => x.grp === g);
    const k = checkCounts(all);
    const L = all.filter((x) => flt === 'all' || x.lvl === flt).sort((p, q) => (p.lvl === q.lvl ? 0 : p.lvl === 'block' ? -1 : 1));
    return (
      <details className="mc-g" data-g={g} open key={g}>
        <summary>
          {GROUP_NAME[g]} <span className={`badge${k.block ? ' b-danger' : ''}`}>차단 {k.block}</span>
          <span className={`badge${k.warn ? ' b-warning' : ''}`}>경고 {k.warn}</span>
          {g === 'sync' && (
            <span className="badge b-danger" title="편집 중에는 경고로 보이고, 확정 신청 · 승인 재검사에서는 차단입니다">
              신청 때 차단
            </span>
          )}
        </summary>
        {L.length ? (
          <table className="tbl ck-tbl" aria-label={GROUP_NAME[g]}>
            <tbody>{L.map(row)}</tbody>
          </table>
        ) : (
          <div className="caption faint">{all.length ? '이 등급의 항목이 없습니다' : '문제 없음'}</div>
        )}
      </details>
    );
  };
  return (
    <aside className="rpanel open" id="pn-check" aria-labelledby="ck-t">
      <div className="rp-head">
        <div className="t">
          <h2 id="ck-t" ref={headRef} tabIndex={-1}>
            모델 검증
          </h2>
          <span className={`badge ${c ? (c.block ? 'b-danger' : 'b-success') : ''}`} id="ck-n">
            차단 {c ? c.block : '—'}
          </span>
          <span className="badge b-warning" id="ck-w">
            경고 {c ? c.warn : '—'}
          </span>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="caption muted u-mt-4">
          표준 · 이름/설명 · 구조를 한곳에서 점검합니다. <b>차단</b>이 0건이어야 확정 신청할 수 있고, <b>경고</b>는 확인만 하면 됩니다.
        </div>
      </div>
      <div className="rp-body" id="ck-body" ref={bodyRef}>
        <div className="mc-flt" role="group" aria-label="등급 거르기">
          {c &&
            (
              [
                ['all', '전체', items!.length],
                ['block', '차단', c.block],
                ['warn', '경고', c.warn],
              ] as const
            ).map(([k, l, n]) => (
              <button key={k} type="button" className={`chip${flt === k ? ' on' : ''}`} data-mcf={k} aria-pressed={flt === k} onClick={() => setFlt(k)}>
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
            {!c!.block && (
              <div className="banner success u-mt-8">
                <Icon name="check" />
                <div>
                  <b>차단이 없습니다</b> — 확정 신청을 이어서 할 수 있습니다.
                </div>
              </div>
            )}
            {MODEL_CHECK_GROUPS.map(group)}
          </>
        )}
      </div>
      <div className="rp-foot">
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
    </aside>
  );
}
