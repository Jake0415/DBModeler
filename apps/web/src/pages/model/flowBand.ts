/**
 * 모델 화면 ‘처음 표준화’ 진행 띠 단계(BH-model-472 · 474 · 492 — T-P2-705f). 목업 app.js flowBand(here = 'model') 1875 ~ 1897줄.
 * 표준 맞추기 화면 것(standardize/band.ts bandSteps)과 다른 점: ① 엔터티 0이면 버튼 대신 ‘캔버스 가운데 [모델 엑셀로 시작]’ 안내,
 * ② 목록이 없어 [표준 맞추기] 버튼, ③ 용어 자동분석은 from=model, ④ 숫자는 이 화면의 모델 검증(막음 · 경고)으로.
 * 지금 단계 판정 · 닫기 기억 · 띠 모양은 표준 맞추기와 같은 것을 쓴다(band.ts · FlowBand.tsx).
 */
import type { ModelVersion } from '@neodb/api-client';
import type { StdJudgeCounts } from '@neodb/domain';
import { bandCur, type BandAct, type BandStep, type BandStepNo } from '../standardize/band';

export interface ModelBandInput {
  area: string;
  state: ModelVersion['state'];
  /** 표준 맞추기 판정 수(서버 투영 head.counts) */
  counts: StdJudgeCounts;
  /** 자기 엔터티 · 속성 수(참조 엔터티 제외 — 목업 flowCounts own) */
  ents: number;
  attrs: number;
  /** 모델 검증 막음 · 경고 수(모델 검증 패널과 같은 계산) */
  block: number;
  warn: number;
  /** 이 영역 편집 권한 없음(model.edit) */
  noRole: boolean;
  /** 확정 신청 권한 없음(model.submit) */
  noSubmit: boolean;
}

const NO_ROLE = '모델러가 처리할 단계';

export function modelBandSteps(i: ModelBandInput): { cur: BandStepNo; steps: BandStep[]; why: string } {
  const c = i.counts;
  const A = encodeURIComponent(i.area);
  const std = `/standardize?area=${A}&f=todo`;
  const wiz = `/term-wizard?area=${A}&from=model`;
  const chk = `/model?area=${A}&check=1`;
  const rul = `/standardize?area=${A}&f=rule`;
  const locked = i.state !== 'edit';
  const why = locked ? (i.state === 'review' ? '확정 결재 중이라 지금은 바꿀 수 없습니다' : '확정본입니다 — 다음 작업 버전에서 이어갑니다') : '';
  const cur = bandCur({ ents: i.ents, apply: c.okapply, left: c.left });
  const act = (href: string, label: string): BandAct => (i.noRole ? { t: 'note', text: NO_ROLE } : why ? { t: 'dim', label } : { t: 'btn', href, label, primary: true });
  const checkLink: BandAct = { t: 'note', text: '', link: { href: chk, label: '모델 검증 보기' } };

  const s1: BandAct[] = cur === 1 ? [{ t: 'note', text: i.noRole ? NO_ROLE : '캔버스 가운데 [모델 엑셀로 시작]에서 시작합니다' }] : [];
  const s2: BandAct[] = cur === 2 ? [act(std, '표준 맞추기')] : [];
  const s3: BandAct[] = [];
  if (c.done) s3.push(!i.noRole && !why ? { t: 'note', text: `승인 ${c.done}건 반영 가능 — `, link: { href: std, label: '표준 맞추기에서 반영' } } : { t: 'note', text: `승인 ${c.done}건 반영 가능` });
  if (cur === 3) s3.push(c.rule && c.rule === c.left ? act(rul, '검수 기준 위반 보기') : act(wiz, '용어 자동분석'));
  const s4: BandAct[] =
    cur !== 4 ? [] : i.noRole ? [checkLink] : locked ? [checkLink, ...(i.noSubmit ? [] : [act(chk, '확정 신청')])] : [act(chk, i.block || i.noSubmit ? '모델 검증' : '모델 검증 · 확정 신청')];

  const left = [c.comb ? `조합 가능 ${c.comb}` : '', c.unreg + c.rule ? `미등록 단어 · 기준 위반 ${c.unreg + c.rule}` : '', c.req ? `신청 중 ${c.req}` : ''].filter(Boolean).join(' · ');
  const check = locked ? (i.state === 'review' ? '확정 결재 중' : '확정됨') : i.block ? `모델 검증 막음 ${i.block}` : `막음 0${i.warn ? ` · 경고 ${i.warn}` : ''}`;
  const rows: Array<[string, string, BandAct[]]> = [
    ['모델 등록', i.ents ? `엔터티 ${i.ents} · 속성 ${i.attrs}` : '아직 엔터티가 없습니다', s1],
    ['표준 입히기', `사전에 있음 ${c.okapply}`, s2],
    ['남은 용어', left || '남은 용어 없음', s3],
    ['검증 · 신청', check, s4],
  ];
  const steps = rows.map(([name, text, acts], k): BandStep => {
    const n = (k + 1) as BandStepNo;
    return { n, name, text, acts, state: n < cur ? 'done' : n === cur ? 'cur' : 'todo' };
  });
  return { cur, steps, why };
}
