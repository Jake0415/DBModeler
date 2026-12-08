/**
 * 모델 화면 ‘처음 표준화’ 진행 띠(BH-model-472 · 474 · 492 — T-P2-705f). 목업 model.html 57 · 485 · 1490줄 · app.js flowBand(here = 'model').
 * - 보이는 영역: 한 번도 확정되지 않은 영역(band.ts bandShown) · 사본 보기(?snap=)는 아님 · 닫은 영역은 아님.
 * - 숫자: ① 이 화면 모델(자기 엔터티 · 속성) ②③ 표준 맞추기 판정 수(std-align 머리 counts — 표준 맞추기 칩과 같은 수) ④ 모델 검증 막음 · 경고.
 *   판정을 만드는 중 · 실패면 숫자를 몰라 띠를 그리지 않는다(엔터티가 없으면 ①이라 판정 없이 그린다).
 * - ④ [모델 검증] 링크(check=1)는 이 화면에서 누르면 주소를 바꾸지 않고 모델 검증 패널을 연다(목업 1490줄).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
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

interface Props {
  area: Area;
  /** 지금 버전 상태(확정 신청 뒤 결재 중 등 — 없으면 영역 목록 값) */
  state: Area['version']['state'];
  snap: boolean;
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
  const shown = !p.snap && bandShown({ ...v, state: p.state }, p.area.off, closedNow || bandClosed(me.id, p.area.id));
  const q = useQuery({
    queryKey: ['model-band-std', p.area.id, v.ver],
    enabled: shown && p.ents > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await listStd(api, p.area.id, v.ver, { limit: 1 }, signal);
      return r.ok ? r.data.head : null;
    },
    refetchInterval: (x) => (x.state.data?.state === 'building' ? POLL_MS : false),
  });
  if (!shown) return null;
  const head = q.data;
  const counts = p.ents === 0 ? ZERO : head && head.state !== 'building' && head.state !== 'failed' ? head.counts : null;
  if (!counts) return null;
  const band = modelBandSteps({ area: p.area.id, state: p.state, counts, ents: p.ents, attrs: p.attrs, block: p.block, warn: p.warn, noRole: p.noRole, noSubmit: p.noSubmit });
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
