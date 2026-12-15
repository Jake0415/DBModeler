/**
 * 홈(SC-55) 섹션 계산 — 업무 영역(목업 home.html 136 ~ 145줄) · 현황(147 ~ 164줄) · 내 후보(168 ~ 169줄) · 사전 변경 · 최근 6주(199 ~ 203줄) ·
 * 머리 판 링크(72줄). 화면과 떨어진 순수 함수 — 받은 값만 쓴다(권한 판정 없음).
 * 영역의 끝나지 않은 연결 신청(목업 a.open)은 홈 집계(homeGetSummary areas[].next linkWait)로 받는다 — ‘{번호} 완료 후 확정’(BH-home-026 · T-P5-006).
 */
import type { Area, CandKind, CandState, Candidate, DictChange, HomeSummary } from '@neodb/api-client';
import { HOME_TOP, homeLinkWaitText } from '@neodb/domain';
import { docAge, docLate, STEP_NAME } from '../approvals/apprRules';
import { fmtAt } from '../audit/rows';

/** 영역 하나의 준수 — 엔터티 · 속성 수(tot) · 미준수(bad) · 준수율(정수 %, tot 0이면 null = 미산정) */
export interface AreaComp {
  tot: number;
  bad: number;
  rate: number | null;
}

export type NextAct =
  | { k: 'review'; doc: string; late: boolean; age: number; step: string }
  /** 결재 중이나 결재 문서를 볼 수 없음(reviewDocId 없음) — 흐린 ‘열람 제한’(목업 areaView label, TP4G6S8-R01) */
  | { k: 'hidden' }
  | { k: 'next' }
  | { k: 'empty'; edit: boolean }
  | { k: 'std' }
  /** 연결 신청 진행 중 — ‘{번호} 완료 후 확정’(목업 a.open · domain homeLinkWaitText, BH-home-026) */
  | { k: 'wait'; text: string }
  /** 집계를 읽는 중(busy) · 읽지 못함(fail) — 연결 신청 대기 여부를 모르니 ‘확정 신청’을 보류(HomeAreaRow.next, BH-home-026 · TP5006-02) */
  | { k: 'hold'; fail: boolean }
  | { k: 'confirm' };

export interface AreaRow {
  id: string;
  name: string;
  sys: string;
  dbms: string;
  state: Area['version']['state'];
  /** 작업 중 단계 이름(목업 stage) */
  stage: string;
  comp: AreaComp | null;
  /** 준수를 읽지 못함 — 준수율 · 미준수 자리는 흐린 ‘—’(TP4G6S8-02). 단계 · 다음 행동은 영역 목록의 미준수 수(같은 판)로 */
  compFail: boolean;
  /** 목표 미만(F-016 — 빈 영역은 판정 없음). 목표를 모르면 false */
  below: boolean;
  next: NextAct;
}

export interface AreaInput {
  area: Area;
  sys: { name: string; dbms: string };
  comp: AreaComp | null;
  /** 준수를 읽지 못함(comp는 null) */
  compFail?: boolean;
  /** canNow(model.edit, { area }) */
  canEdit: boolean;
  /** 홈 집계(homeGetSummary areas[].next)가 linkWait이면 볼 수 있는 연결 신청 번호(빈 목록 = 볼 수 없는 신청만). 아니면 undefined */
  linkWait?: readonly string[] | undefined;
  /** 홈 집계를 아직 못 받음(busy) · 실패(fail) — 그동안 ‘확정 신청’ 대신 보류. 집계를 받았으면 undefined */
  linkHold?: 'busy' | 'fail' | undefined;
}

/** 업무 영역 표 한 줄(목업 137 ~ 143줄) — 엔터티 수 = tables */
export function areaRow(i: AreaInput, goal: number | null, today: string): AreaRow {
  const a = i.area;
  const st = a.version.state;
  const bad = i.comp ? i.comp.bad : (a.bad ?? 0);
  const stage = st === 'confirmed' ? '확정' : st === 'review' ? '검토' : !a.tables ? '작업' : bad ? '표준 맞추기' : '확정 신청 전';
  let next: NextAct;
  // 결재 중 분기를 빈 영역 · 미준수 분기보다 먼저 — 문서를 볼 수 없어도 ‘모델 시작’ · ‘표준 맞추기’를 띄우지 않는다(BH-home-026 · TP4G6S8-R01)
  if (st === 'review') {
    if (a.reviewDocId) {
      const d = { step: a.reviewStep ?? 'da', createdAt: a.submittedAt ?? '' } as const;
      const ok = !!a.submittedAt;
      next = { k: 'review', doc: a.reviewDocId, late: ok && docLate(d, today), age: ok ? (docAge(d, today) ?? 0) : 0, step: STEP_NAME[a.reviewStep ?? 'da'] };
    } else next = { k: 'hidden' };
  } else if (st === 'confirmed') next = { k: 'next' };
  else if (!a.tables) next = { k: 'empty', edit: i.canEdit };
  else if (bad) next = { k: 'std' };
  else if (i.linkWait) next = { k: 'wait', text: homeLinkWaitText(i.linkWait) };
  else if (i.linkHold) next = { k: 'hold', fail: i.linkHold === 'fail' };
  else next = { k: 'confirm' };
  const below = !!i.comp && i.comp.tot > 0 && goal !== null && i.comp.rate !== null && i.comp.rate < goal;
  return { id: a.id, name: a.name, sys: i.sys.name, dbms: i.sys.dbms.split(' ')[0] ?? i.sys.dbms, state: st, stage, comp: i.comp, compFail: !!i.compFail, below, next };
}

/** 표준 준수율 합(목업 RATE) — 모든 영역의 엔터티 · 속성 중 준수 비율(내림) */
export function totalRate(comps: ReadonlyArray<AreaComp | null>): { tot: number; rate: number } {
  const tot = comps.reduce((n, c) => n + (c?.tot ?? 0), 0);
  const ok = comps.reduce((n, c) => n + (c ? c.tot - c.bad : 0), 0);
  return { tot, rate: tot ? Math.floor((ok / tot) * 100) : 0 };
}

export interface LedgerRow {
  label: string;
  href: string | null;
  value: string;
  /** 값 아래 작은 글씨(좁은 칸) · 기준 칸 */
  basis: string | null;
  /** 판정 — bad = 빨강, null = ‘—’ */
  gap: { bad: boolean; text: string } | null;
}

export interface LedgerInput {
  goal: number | null;
  sla: number;
  /** compFail = 준수를 못 읽은 영역이 있음 — 일부만 더한 표준 준수율은 거짓 값이라 그 줄은 만들지 않는다(TP4G6S8-02) */
  areas: { comps: ReadonlyArray<AreaComp | null>; compFail?: boolean; confirmed: number; review: number; total: number } | null;
  late: number | null;
  avgDays: number | null;
  live: number | null;
  liveHref: string;
  dict: number | null;
  month: number | null;
  /** 변경 이력을 상한까지만 읽어 이번 달 건수가 일부만 센 값(F-1526) — ‘N건 이상’ */
  monthPartial?: boolean;
  cand: number | null;
}

const judge = (bad: boolean, text: string) => ({ bad, text });

/** 현황 표(목업 156 ~ 162줄) — 값을 못 읽은 줄은 만들지 않는다(거짓 0건 금지) */
export function ledgerRows(i: LedgerInput): LedgerRow[] {
  const R: LedgerRow[] = [];
  if (i.areas && !i.areas.compFail) {
    const { tot, rate } = totalRate(i.areas.comps);
    const g = i.goal;
    R.push({
      label: '표준 준수율',
      href: '#areas',
      value: tot ? `${rate}%` : '미산정',
      basis: g === null ? null : `목표 ${g}%`,
      gap: tot && g !== null ? judge(rate < g, rate < g ? `${g - rate}%p 부족` : '충족') : null,
    });
  }
  if (i.late !== null) R.push({ label: '기한 넘긴 결재 · 기관 전체', href: '#stale', value: String(i.late), basis: '0건', gap: judge(i.late > 0, i.late ? `${i.late}건 넘김` : '충족') });
  if (i.avgDays !== null) {
    const a = i.avgDays;
    R.push({ label: '평균 처리 기간', href: null, value: `${a.toFixed(1)}일`, basis: `${i.sla}일 이내`, gap: judge(a > i.sla, a > i.sla ? `${(a - i.sla).toFixed(1)}일 초과` : '충족') });
  }
  if (i.live !== null) R.push({ label: '진행 중 결재', href: i.liveHref, value: String(i.live), basis: null, gap: null });
  if (i.areas) R.push({ label: '확정된 업무 영역', href: '#areas', value: `${i.areas.confirmed}/${i.areas.total}`, basis: null, gap: judge(false, `검토 중 ${i.areas.review}`) });
  if (i.dict !== null) R.push({ label: '표준 사전 항목', href: '/dictionary', value: String(i.dict), basis: null, gap: i.month === null ? null : judge(false, `이번 달 ${i.month}건${i.monthPartial ? ' 이상' : ''} 변경`) });
  if (i.cand !== null) R.push({ label: '후보 큐 대기', href: '/candidates', value: String(i.cand), basis: null, gap: null });
  return R;
}

/** 한국 시간 날짜(YYYY-MM-DD) */
export const kstDay = (iso: string): string => fmtAt(iso).slice(0, 10);
const ymdMs = (ymd: string): number => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const msYmd = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** 사전 항목마다 마지막 변경 날짜(목업 getDict()의 dt — 항목 하나에 하나) */
export function lastChangeDays(changes: readonly DictChange[]): string[] {
  const m = new Map<string, string>();
  for (const c of changes) {
    const k = `${c.kind}:${c.itemId ?? c.item}`;
    const d = kstDay(c.at);
    if (!m.has(k) || m.get(k)! < d) m.set(k, d);
  }
  return [...m.values()];
}

/** 6주 칸의 시작일(가장 오래된 주의 첫날) — 이보다 오래된 변경은 읽지 않아도 된다 */
export const weeksFrom = (today: string): string => msYmd(ymdMs(today) - (5 * 7 + 6) * 864e5);

export interface WeekBar {
  label: string;
  n: number;
  pub: boolean;
  /** 막대 높이(px, 최대 64) */
  h: number;
}

/** 최근 6주(목업 199 ~ 203줄) — 주 끝 = 오늘 − 7i, 시작 = 끝 − 6. 공표일이 든 주는 강조 + ‘ 공표’ */
export function weekBars(days: readonly string[], today: string, pubAt: string | null): WeekBar[] {
  const T0 = ymdMs(today);
  const pub = pubAt ? ymdMs(kstDay(pubAt)) : null;
  const W = [5, 4, 3, 2, 1, 0].map((i) => {
    const end = T0 - i * 7 * 864e5;
    return { start: end - 6 * 864e5, end, n: 0 };
  });
  for (const d of days) {
    const t = ymdMs(d);
    const w = W.find((x) => t >= x.start && t <= x.end);
    if (w) w.n++;
  }
  const max = Math.max(...W.map((w) => w.n), 1);
  return W.map((w) => {
    const p = pub !== null && pub >= w.start && pub <= w.end;
    const e = new Date(w.end);
    return { label: `${e.getUTCMonth() + 1}/${e.getUTCDate()}${p ? ' 공표' : ''}`, n: w.n, pub: p, h: (w.n / max) * 64 };
  });
}

/** 이번 달(오늘의 YYYY-MM) 바뀐 사전 항목 수 */
export const monthCount = (days: readonly string[], today: string): number => days.filter((d) => d.startsWith(today.slice(0, 7))).length;

export interface MyCand {
  id: string;
  name: string;
  kind: string;
  state: CandState;
  label: string;
}
const KIND: Readonly<Record<CandKind, string>> = { word: '단어', term: '용어' };
const STATE: Readonly<Record<CandState, string>> = { open: '판단 대기', converting: '신청 전환', done: '등록 완료', rejected: '반려', guided: '기존 표준어 안내' };

/**
 * 내 후보(목업 168 ~ 169 · 179줄 c.loc.some(l => l.by === ME.id)) — 내가 등록했거나 발생 위치를 더한 후보.
 * 목록의 mine(서버 판정 — 등록 또는 위치 추가, F-1531)을 쓰고, 내가 등록한 후보는 mine이 없어도 넣는다. 없으면 빈 배열(섹션 없음)
 */
export function myCands(list: readonly Candidate[], me: string): MyCand[] {
  return list.filter((c) => c.mine || c.createdBy.id === me).map((c) => ({ id: c.id, name: c.name, kind: KIND[c.kind], state: c.state, label: STATE[c.state] }));
}

/**
 * SSO 시작 화면 ‘최근 업무 영역’(F-1471) — IdP에서 /?start=recent로 돌아오면 사람을 안 뒤 그 사람이 마지막에 연 영역으로(login startPath와 같은 규칙).
 * start=recent가 아니면 null(홈 그대로)
 */
export function recentStartPath(search: string, lastArea: string): string | null {
  if (new URLSearchParams(search).get('start') !== 'recent') return null;
  return lastArea ? `/model?area=${encodeURIComponent(lastArea)}` : '/model';
}

/** 막힘 사유 한 줄 — 글이 하나면 head = 실제 문구 · docs = 문서 번호(최대 3), 여럿이면 head = 유형 · sub = 글 · 문서(최대 3) · more = 남은 건수 */
export interface BlockItem {
  head: string;
  n: number;
  docs: string[];
  sub: Array<{ text: string; doc: string }>;
  more: number;
}

const BLOCK_SUB = 3;

/**
 * 막힘 사유(목업 home.html 188 ~ 196줄 reasonLi · BH-home-040) — 홈 집계 blocks(유형 · 문서 수 · 글마다 문서 번호 최대 3 + 나머지 수)를
 * 문서 수 순 상위 5개 줄로. 글이 여럿이면 하위 목록은 (글, 문서) 쌍 앞 3개, 넘치면 ‘외 N건 — 결재함에서 보기’(more)
 */
export function blockItems(blocks: NonNullable<HomeSummary['blocks']>): BlockItem[] {
  return blocks
    .slice()
    .sort((a, b) => b.n - a.n)
    .slice(0, HOME_TOP)
    .map((b) => {
      if (b.texts.length === 1) {
        const t = b.texts[0]!;
        return { head: t.text, n: b.n, docs: t.docs.slice(0, BLOCK_SUB), sub: [], more: 0 };
      }
      const inst = b.texts.flatMap((t) => t.docs.map((doc) => ({ text: t.text, doc })));
      const total = b.texts.reduce((s, t) => s + t.docs.length + t.more, 0);
      return { head: b.kind, n: b.n, docs: [], sub: inst.slice(0, BLOCK_SUB), more: Math.max(0, total - BLOCK_SUB) };
    });
}
