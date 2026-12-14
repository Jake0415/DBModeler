/**
 * 홈 배치(SC-55) — 목업 home.html 75줄 lead · 76줄 showStats · 211 ~ 222줄 ‘내 결재 · 기한 넘김’ · 231 ~ 235줄 역할별 배치.
 * 대표 역할(lead)은 화면 배치를 고르는 데만 쓴다(권한 판정이 아님 — 섹션의 보임 · 숨김은 canNow 결과를 입력으로 받는다).
 */
import type { Role } from '@neodb/domain';

export type Lead = 'admin' | 'da' | 'owner' | 'modeler';

/**
 * 섹션 — appr 내 결재 · 기한 넘김 · todo 오늘 할 일 · guide 사전 구축 순서 · areas 업무 영역 · flow 결재 흐름 · block 막힘 사유 ·
 * ledger 현황 · mine 내 신청 · stale 오래 머무는 결재 · weeks 사전 변경 · 최근 6주 · cand 내 후보
 */
export type SectionId = 'appr' | 'todo' | 'guide' | 'areas' | 'flow' | 'block' | 'ledger' | 'mine' | 'stale' | 'weeks' | 'cand';

export interface LayoutInput {
  lead: Lead;
  /** canNow(me, 'model.edit') — 못 하면 첫 칸 맨 위에 ‘내 결재 · 기한 넘김’(목업 211줄 !can('model.edit')) */
  canEditModel: boolean;
  /** DA 역할 — 사전 구축 순서 카드(227줄 ME.has('da')) */
  isDa: boolean;
  /** 모델러 역할 — 내 후보(160줄) · Admin/기관 담당자 배치의 내 신청(233줄) */
  isModeler: boolean;
  /** 내가 등록한 후보가 있나 — false면 내 후보 섹션 없음(생략 = 있다고 봄) */
  hasCands?: boolean;
  /** 사용자가 사전 구축 순서를 닫았나(dbm-home-buildguide-<id>) */
  guideClosed: boolean;
}

/** 목업 75줄 — admin > da > owner > modeler(그 밖 · 역할 없음도 modeler 배치) */
export function leadOf(roles: readonly Role[]): Lead {
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('da')) return 'da';
  if (roles.includes('owner')) return 'owner';
  return 'modeler';
}

/** 두 칸의 섹션 순서 — lf = Admin · 기관 담당자의 4:8(.hl.lf) */
export function homeLayout(i: LayoutInput): { lf: boolean; cols: [SectionId[], SectionId[]] } {
  const modelerLead = i.lead === 'modeler';
  const guide: SectionId[] = i.isDa && !i.guideClosed ? ['guide'] : [];
  // 내 후보는 모델러이고 내가 등록한 후보가 있을 때만(목업 180줄 ME.has('modeler') && myC.length — BH-home-037)
  const cand: SectionId[] = i.isModeler && i.hasCands !== false ? ['cand'] : [];
  const left: SectionId[] = modelerLead ? ['todo', 'areas'] : ['todo', ...guide, 'areas', 'flow', 'block'];
  const lf = i.lead === 'admin' || i.lead === 'owner';
  const right: SectionId[] = modelerLead
    ? ['mine', ...cand]
    : lf
      ? ['ledger', 'stale', 'weeks', ...(i.isModeler ? (['mine'] as SectionId[]) : [])]
      : ['ledger', 'mine', 'stale', 'weeks', ...cand];
  const appr: SectionId[] = i.canEditModel ? [] : ['appr'];
  return lf ? { lf, cols: [[...appr, ...right], left] } : { lf, cols: [[...appr, ...left], right] };
}

/** 머리 날짜 — 목업 70줄 `M/D(요일)`. today = 기관 기준 오늘(YYYY-MM-DD) */
export function homeDate(today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}/${d}(${'일월화수목금토'[day]})`;
}
