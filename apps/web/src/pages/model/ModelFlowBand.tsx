/**
 * 모델 화면 ‘처음 표준화’ 진행 띠(BH-model-472 · 474 · 492 — T-P2-705f). 목업 model.html 57 · 485 · 1490줄 · app.js flowBand(here = 'model').
 * - 보이는 영역: 한 번도 확정되지 않은 영역(band.ts bandShown) · 닫은 영역은 아님 · 열람 판정이 공동 편집 작업본일 때만(live — 사본 ?snap= ·
 *   결재 중 제출본 열람 제한 reviewHidden · 판정 대기는 아님. 02-flows 433줄 · 목업 app.js 1862 · 1876줄 — TP705f-03).
 * - 숫자: ① 이 화면 모델(자기 엔터티 · 속성) ②③ 표준 맞추기 판정 수(std-align 머리 counts — 표준 맞추기 칩과 같은 수) ④ 모델 검증 막음 · 경고.
 *   판정을 만드는 중 · 실패면 숫자를 몰라 띠를 그리지 않는다(엔터티가 없으면 ①이라 판정 없이 그린다).
 *   문서가 바뀌어 서버에 반영되면(sig 변화 · 미저장 0) 머리를 다시 읽고, building · stale이면 표준 맞추기 목록처럼 POLL_MS마다 다시 읽고(TP705f-01), 30초가 넘으면 POLL_SLOW_MS마다 끝날 때까지 읽는다(T-P6-G6R3).
 *   일시 오류(네트워크 · 503 등)는 간격을 늘리며 RETRY_MAX번 다시 읽는다(T-P6-G6R3).
 * - ④ [모델 검증] 링크(check=1)는 이 화면에서 누르면 주소를 바꾸지 않고 모델 검증 패널을 연다(목업 1490줄).
 * - 띠에 주 버튼이 실제로 보이는지를 onPrimary로 알린다 — 머리 [확정 신청]이 보조가 된다(BH-model-498 · 목업 model.html 492줄 — TP705f-02).
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Area } from '@neodb/api-client';
import type { StdJudgeCounts } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { useToast } from '../../shell/Toast';
import { FlowBand } from '../standardize/FlowBand';
import { bandClosed, bandShown, closeBand } from '../standardize/band';
import { listStd } from '../standardize/port';
import { modelBandSteps } from './flowBand';

const ZERO: StdJudgeCounts = { ok: 0, okapply: 0, comb: 0, req: 0, unreg: 0, rule: 0, ex: 0, na: 0, total: 0, done: 0, todo: 0, left: 0 };
const POLL_MS = 3000;
const POLL_MAX = 10;
/**
 * 빠른 다시 읽기(POLL_MS × POLL_MAX = 30초) 뒤에도 building · stale이면 이 간격으로 계속 읽는다(T-P6-G6R3) — 진행 중이면 띠를 유지한다
 * (02-flows ‘진행 띠’ · 목업 flowBand는 판정이 끝나면 그 수로 그린다 — 시간 한도 없음). 부하로 투영이 30초를 넘으면 예전에는 띠가 끝내 숨었다.
 * 화면을 닫으면(조회가 사라지면) 멈춘다.
 */
const POLL_SLOW_MS = 10_000;
/**
 * 일시 오류(네트워크 · 시간 초과 408 · 502 · 503 요청 마감 · 504)는 같은 화면에서 다시 읽는다 — 1 · 2 · 4 · 8 · 16초 뒤(T-P6-G6R3).
 * 다섯 번(합 31초)은 빠른 다시 읽기 창(30초)과 같은 크기 — 그 안에 돌아오지 않으면 띠를 그리지 않는다(숫자를 모름).
 * 권한(401 · 403) · 없음(404) 등 그 밖의 오류는 다시 읽어도 같으므로 읽지 않는다.
 */
const RETRY_MAX = 5;
const TRANSIENT = new Set([0, 408, 502, 503, 504]);
class TransientHead extends Error {}
/** 문서 변경 뒤 다시 읽기까지 기다림(연달아 바꾸는 동안 한 번만) */
const RELOAD_MS = 600;

interface Props {
  area: Area;
  /** 지금 버전 상태(확정 신청 뒤 결재 중 등 — 없으면 영역 목록 값) */
  state: Area['version']['state'];
  /** 열람 판정이 끝났고 공동 편집 작업본을 그리는 중(사본 · 열람 제한 · 판정 대기면 false) */
  live: boolean;
  /** 판정에 쓰이는 문서 값의 서명(엔터티 · 속성 이름 등) — 바뀌면 다시 읽는다 */
  sig: string;
  /** 서버가 아직 확인하지 않은 내 편집 수 — 0일 때 다시 읽는다(서버 반영 뒤) */
  unsaved: number;
  onPrimary: (on: boolean) => void;
  ents: number;
  attrs: number;
  block: number;
  warn: number;
  noRole: boolean;
  noSubmit: boolean;
  onCheck: () => void;
}

export function ModelFlowBand(p: Props) {
  const api = useApi();
  const me = useMeData();
  const toast = useToast();
  const nav = useNavigate();
  const [closedNow, setClosedNow] = useState(false);
  const v = p.area.version;
  const shown = p.live && bandShown({ ...v, state: p.state }, p.area.off, closedNow || bandClosed(me.id, p.area.id));
  const enabled = shown && p.ents > 0;
  /**
   * building · stale을 처음 본 시각 — 빠른 다시 읽기 창(POLL_MS × POLL_MAX)을 시각으로 잰다(T-P6-G6R3). 예전에는 refetchInterval 함수가
   * 불린 횟수를 셌는데, 그 함수는 조회 한 번에도 여러 번 불려(관찰자 갱신마다) 30초보다 훨씬 일찍(조회 네 번 남짓) 다시 읽기를 멈췄다.
   */
  const pollSince = useRef<number | null>(null);
  const q = useQuery({
    queryKey: ['model-band-std', p.area.id, v.ver],
    enabled,
    retry: (n, e) => e instanceof TransientHead && n < RETRY_MAX,
    retryDelay: (n) => 1000 * 2 ** n,
    queryFn: async ({ signal }) => {
      const r = await listStd(api, p.area.id, v.ver, { limit: 1 }, signal);
      if (r.ok) return r.data.head;
      if (TRANSIENT.has(r.status)) throw new TransientHead(`판정 머리 일시 오류 ${r.status}`);
      return null;
    },
    // StandardizePage 131 ~ 138줄과 같은 규칙 — building · stale이면 다시 읽고(처음 본 뒤 POLL_MS × POLL_MAX 동안 POLL_MS, 그 뒤 POLL_SLOW_MS), 끝나면 시작 시각을 지운다
    refetchInterval: (x) => {
      const h = x.state.data;
      if (!h || (h.state !== 'building' && !h.stale) || h.state === 'failed') {
        pollSince.current = null;
        return false;
      }
      const now = Date.now();
      pollSince.current ??= now;
      return now - pollSince.current < POLL_MS * POLL_MAX ? POLL_MS : POLL_SLOW_MS;
    },
  });
  /**
   * 조회가 꺼지거나([닫기] · 판정 대기 등) 대상(영역 · 버전)이 바뀌거나 화면이 닫히면 그 조회를 취소한다(TP6G6R3-02).
   * enabled false는 새 조회 · 폴링만 막고, 이미 예약된 일시 오류 다시 읽기(재시도)는 관찰자가 남아 있는 한 그대로 나간다 — 취소해야 멈춘다.
   */
  const qc = useQueryClient();
  const areaId = p.area.id, ver = v.ver;
  useEffect(() => {
    const stop = () => void qc.cancelQueries({ queryKey: ['model-band-std', areaId, ver], exact: true });
    if (!enabled) {
      stop();
      return;
    }
    return stop;
  }, [qc, enabled, areaId, ver]);
  // 문서가 바뀌고 서버가 받았으면(미저장 0) 머리를 다시 읽는다 — 조회가 꺼져 있으면 지금 서명을 기준으로 삼는다(켜질 때 새로 읽음)
  const seen = useRef(p.sig);
  const { refetch } = q;
  useEffect(() => {
    if (!enabled) {
      seen.current = p.sig;
      return;
    }
    if (seen.current === p.sig || p.unsaved > 0) return;
    const t = setTimeout(() => {
      seen.current = p.sig;
      pollSince.current = null;
      void refetch();
    }, RELOAD_MS);
    return () => clearTimeout(t);
  }, [enabled, p.sig, p.unsaved, refetch]);
  const head = q.data;
  const counts = !shown ? null : p.ents === 0 ? ZERO : head && head.state !== 'building' && head.state !== 'failed' ? head.counts : null;
  const band = counts ? modelBandSteps({ area: p.area.id, state: p.state, counts, ents: p.ents, attrs: p.attrs, block: p.block, warn: p.warn, noRole: p.noRole, noSubmit: p.noSubmit }) : null;
  const primary = !!band && band.steps.some((s) => s.acts.some((a) => a.t === 'btn' && a.primary));
  const { onPrimary } = p;
  useEffect(() => onPrimary(primary), [onPrimary, primary]);
  useEffect(() => () => onPrimary(false), [onPrimary]);
  if (!band) return null;
  const close = () => {
    closeBand(me.id, p.area.id);
    setClosedNow(true);
    toast('‘처음 표준화’ 진행 띠를 닫았습니다 — 이 영역에서는 다시 보이지 않습니다. 마이페이지 › 환경에서 다시 켤 수 있습니다', 'info');
    // 목업 485줄 U-05: 닫은 뒤 초점은 캔버스 도구 막대로
    setTimeout(() => document.querySelector<HTMLElement>('.cv-toolbar button:not([disabled])')?.focus(), 0);
  };
  return (
    <div
      style={{ display: 'contents' }}
      onClickCapture={(e) => {
        const a = (e.target as HTMLElement).closest('[data-flow-act="check"]');
        // R1-02: 보조 키 · 가운데 버튼은 브라우저 기본 동작(새 탭)에 맡긴다
        if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        p.onCheck();
      }}
    >
      <FlowBand steps={band.steps} cur={band.cur} why={band.why} noRole={p.noRole} onClose={close} onDim={(w) => toast(w, 'info')} onSame={(_f, href) => void nav(href)} />
    </div>
  );
}
