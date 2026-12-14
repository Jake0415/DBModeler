/**
 * ‘처음 표준화’ 진행 띠(BH-standardize-054 · 060 — T-P2-505w). 목업 app.js flowBandShown 1870 · flowCounts 1860 · flowBand 1875 ~ 1892줄,
 * standardize.html 127 ~ 132(띠 자리 · noPrimary) · 302 · 357줄(③ 단계의 [선택 적용]).
 * 숫자는 표준 맞추기 목록과 같은 판정(서버 투영 head.counts — 목업 stdJudge)이고, 엔터티 · 속성 수는 판정 행에서 센다.
 * 모델 검증(막음 · 경고) 수는 이 화면에 작업본이 없어 계산하지 않는다 — ④ 단계는 ‘모델 검증에서 확인’(자리만, 계약 요청).
 * [닫기]는 사용자 · 영역별로 이 브라우저에 저장한다(목업 dbm-flow-off-<사용자>).
 */
import type { ModelVersion } from '@neodb/api-client';
import type { StdJudgeCounts } from '@neodb/domain';
import type { StdAlignRow } from './port';

/** 띠를 보이나 — 확정한 적 없는 영역(이전 확정본 없음 · 아직 확정 전)만, 사용 중지 · 닫은 영역은 아님(목업 1870줄 !m.off && !m.base) */
export function bandShown(v: ModelVersion, areaOff: boolean, closed: boolean): boolean {
  return !areaOff && !closed && v.baseVer == null && v.state !== 'confirmed';
}

const offKey = (user: string) => `neodb-flow-off-${user}`;
function offMap(user: string): Record<string, 1> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(offKey(user)) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, 1>) : {};
  } catch {
    return {};
  }
}
export const bandClosed = (user: string, area: string): boolean => offMap(user)[area] === 1;
/** 닫아 둔 띠를 모두 다시 켠다 — 다시 켠 영역 수(마이페이지 › 환경 [닫은 띠 다시 켜기], 목업 app.js flowBandReset · BH-mypage-064) */
export function reopenBands(user: string): number {
  const n = Object.keys(offMap(user)).length;
  try {
    localStorage.removeItem(offKey(user));
  } catch {
    return 0;
  }
  return n;
}
export function closeBand(user: string, area: string): void {
  const m = offMap(user);
  m[area] = 1;
  try {
    localStorage.setItem(offKey(user), JSON.stringify(m));
  } catch {
    /* 저장 못 해도 이번 화면에서는 닫힌다 */
  }
}

export type BandStepNo = 1 | 2 | 3 | 4;
/** 지금 단계(목업 1880줄 cur) — 엔터티 없음 1 · 사전에 있음 남음 2 · 남은 미준수(조합 가능 · 미등록 · 기준 위반) 3 · 그 밖 4 */
export function bandCur(c: { ents: number; apply: number; left: number }): BandStepNo {
  return !c.ents ? 1 : c.apply ? 2 : c.left ? 3 : 4;
}

/** 엔터티 · 속성 수(목업 flowCounts ents · attrs) — 판정 행에서 */
export function bandEnts(rows: readonly Pick<StdAlignRow, 'entityId' | 'kind'>[]): { ents: number; attrs: number } {
  return { ents: new Set(rows.map((r) => r.entityId)).size, attrs: rows.filter((r) => r.kind === 'attr').length };
}

/** [선택 적용]이 주 버튼인가(BH-060 · 목업 357줄) — ③ 단계에서 용어 신청 · 후보 등록을 고르면 보조(용어 자동분석이 주 경로) */
export function applyPrimary(cur: BandStepNo | null, bar: { req: number; cand: number }): boolean {
  return !(cur === 3 && (bar.req > 0 || bar.cand > 0));
}

export type BandAct =
  | { t: 'note'; text: string; link?: { href: string; label: string } }
  | { t: 'btn'; href: string; label: string; primary: boolean }
  | { t: 'dim'; label: string };

export interface BandStep {
  n: BandStepNo;
  name: string;
  text: string;
  state: 'done' | 'cur' | 'todo';
  acts: BandAct[];
}

export interface BandInput {
  area: string;
  state: ModelVersion['state'];
  counts: StdJudgeCounts;
  ents: number;
  attrs: number;
  /** 이 영역 편집 권한 없음(model.edit) */
  noRole: boolean;
  /** 확정 신청 권한 없음(model.submit) */
  noSubmit: boolean;
  /** 화면의 주 버튼(승인 띠 [반영] · 켜진 [선택 적용])이 보이는 중 — 띠 버튼은 보조 */
  noPrimary: boolean;
}

/** 단계 네 칸(목업 표준 맞추기 화면 here = 'std') */
export function bandSteps(i: BandInput): { cur: BandStepNo; steps: BandStep[]; why: string } {
  const c = i.counts;
  const A = encodeURIComponent(i.area);
  const std = `/standardize?area=${A}&f=todo`;
  const wiz = `/term-wizard?area=${A}&from=standardize`;
  const chk = `/model?area=${A}&check=1`;
  const imp = `/import-excel?area=${A}`;
  const rul = `/standardize?area=${A}&f=rule`;
  const locked = i.state !== 'edit';
  const why = locked ? (i.state === 'review' ? '확정 결재 중이라 지금은 바꿀 수 없습니다' : '확정본입니다 — 다음 작업 버전에서 이어갑니다') : '';
  const cur = bandCur({ ents: i.ents, apply: c.okapply, left: c.left });
  const act = (href: string, label: string, primary = true): BandAct =>
    i.noRole ? { t: 'note', text: '모델러가 처리할 단계' } : why ? { t: 'dim', label } : { t: 'btn', href, label, primary: primary && !i.noPrimary };
  const checkLink: BandAct = { t: 'note', text: '', link: { href: chk, label: '모델 검증 보기' } };

  const s1: BandAct[] = cur === 1 ? [act(imp, '모델 엑셀로 시작', false)] : [];
  const s2: BandAct[] = cur === 2 ? [!i.noRole && !why ? { t: 'note', text: '아래 목록에서 [사전에 있음]을 골라 [선택 적용]' } : act(std, '표준 맞추기')] : [];
  const s3: BandAct[] = [];
  if (c.done) s3.push(!i.noRole && !why ? { t: 'note', text: `승인 ${c.done}건 반영 가능 — `, link: { href: std, label: '표준 맞추기에서 반영' } } : { t: 'note', text: `승인 ${c.done}건 반영 가능` });
  if (cur === 3) s3.push(c.rule && c.rule === c.left ? act(rul, '검수 기준 위반 보기') : act(wiz, '용어 자동분석'));
  const s4: BandAct[] =
    cur !== 4 ? [] : i.noRole ? [checkLink] : locked ? [checkLink, ...(i.noSubmit ? [] : [act(chk, '확정 신청')])] : [act(chk, i.noSubmit ? '모델 검증' : '모델 검증 · 확정 신청')];

  const left = [c.comb ? `조합 가능 ${c.comb}` : '', c.unreg + c.rule ? `미등록 단어 · 기준 위반 ${c.unreg + c.rule}` : '', c.req ? `신청 중 ${c.req}` : ''].filter(Boolean).join(' · ');
  const rows: Array<[string, string, BandAct[]]> = [
    ['모델 등록', i.ents ? `엔터티 ${i.ents} · 속성 ${i.attrs}` : '아직 엔터티가 없습니다', s1],
    ['표준 입히기', `사전에 있음 ${c.okapply}`, s2],
    ['남은 용어', left || '남은 용어 없음', s3],
    ['검증 · 신청', locked ? (i.state === 'review' ? '확정 결재 중' : '확정됨') : '모델 검증에서 확인', s4],
  ];
  const steps = rows.map(([name, text, acts], k): BandStep => {
    const n = (k + 1) as BandStepNo;
    return { n, name, text, acts, state: n < cur ? 'done' : n === cur ? 'cur' : 'todo' };
  });
  return { cur, steps, why };
}
