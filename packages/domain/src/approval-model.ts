/**
 * 결재 문서 모델 칸 · 다음 작업 버전 · 참조자 후보 계약(T-P2-602a2 — F-455, 603 계약 공백).
 * - ApprovalDetail(모델 문서)의 평평한 선택 칸 — 603 포트 ModelDocExtra 이름 그대로(ver · snapshotId · snapshotHash · snapshotLegacy · check · rate · bad · exList)
 *   + linkedReqs(연결 용어 신청 — step은 읽을 때 지금 단계) · diffCount(vN-1 대비 변경 수). 사전 문서에는 이 칸이 없다.
 * - 신청 시점 기록(appr.documents.submit_meta — 0012)은 **표시용**이다. 승인 판정(§13.3)은 이 기록이 아니라 제출 사본을 원본(사전 · 검수 기준)으로 다시 계산한다.
 * 쓰는 쪽: 602(확정 신청 — 기록 쓰기 · 다음 버전 · 참조자 후보 구현) · 603w(PN-38 포트) · 605(결재 상세 응답).
 */
import type { Role, Step } from './index.js';
import { MODEL_CHECK_GROUPS, snapHashLabel, type ModelCheckGroup } from './model-snapshot.js';

/* ---------- 비교 수(확정본 대비 — 목업 app.js docDiffCount) ---------- */

/** 비교 수 칸 — 엔터티 · 속성 · 관계마다 추가 · 삭제 · 변경(목업 n = { addE … chgR }) */
export const MODEL_DIFF_KEYS = ['addE', 'delE', 'chgE', 'addA', 'delA', 'chgA', 'addR', 'delR', 'chgR'] as const;
export type ModelDiffKey = (typeof MODEL_DIFF_KEYS)[number];
/** 비교 수 — total = 아홉 칸의 합(@neodb/rules modelDiffCount 결과, 문구는 modelDiffText) */
export type ModelDiffCount = Record<ModelDiffKey, number> & { total: number };

/* ---------- 신청 시점 기록(submit_meta) ---------- */

/** 기록 꼴 판 — 꼴이 바뀌면 올리고 읽는 쪽이 판마다 푼다 */
export const APPROVAL_SUBMIT_META_VER = 1;

/** 묶음 하나의 수 — 막음 · 경고 */
export interface ApprovalModelCheckCount { block: number; warn: number }
/**
 * 신청 시점 모델 검증(R2-10 — approvals.html 463 ~ 467줄 d.check) — rulesVer = 그 신청 사본의 검수 기준 판(model.snapshots.check_ver).
 * 묶음별 수(T-P2-G6F18 · BH-model-535 — model.html 1524줄 check: modelCheck(copy) 결과를 grp마다 { block, warn }): 이름 = @neodb/domain MODEL_CHECK_GROUPS
 * (rules modelCheck items의 grp). 선택 칸 — 넷 다 있거나(새 기록) 넷 다 없다(옛 기록). 있으면 묶음 합이 block · warn과 같다(모든 검사 항목은 네 묶음 중 하나).
 * 저장된 묶음 칸이 틀리면(일부만 · 모양 · 합 불일치) 파서는 묶음 칸만 뺀다(F-734 ①).
 */
export interface ApprovalModelCheckAt extends Partial<Record<ModelCheckGroup, ApprovalModelCheckCount>> { block: number; warn: number; rulesVer: number }
/** 표준 예외 한 행(approvals.html 523줄 표 — 위치 · 항목 · 사유) */
export interface ApprovalExItem { at: string; item: string; why: string }
/** 연결 용어 신청(model.html 505 ~ 515줄 — 신청 중 표시 a.s = req · a.reqDoc). item = `엔터티.속성`(엔터티 용어면 엔터티 이름), docId = 연결된 사전 신청(없으면 null) */
export interface ApprovalLinkedReqAt { item: string; entityId: string; attrId: string | null; docId: string | null }
/** 읽을 때 붙이는 지금 단계 — 047 ‘확정 차단 n건’ · 086 ‘반려 · 회수 n건’이 본다. 연결 문서를 열람자가 볼 수 없거나(canUserSeeDoc 거짓) 없거나 docId가 null이면 docId · step 둘 다 null(TP2602a2-01) */
export interface ApprovalLinkedReq extends ApprovalLinkedReqAt { step: Step | null }

/** appr.documents.submit_meta — 모델 문서만, 신청 때 한 번 쓰고 바꾸지 않는다(트리거 documents_submit_meta_guard) */
export interface ApprovalModelSubmitMeta {
  v: typeof APPROVAL_SUBMIT_META_VER;
  check: ApprovalModelCheckAt;
  /** 준수율(%) 0 ~ 100 · 미준수 수(model.html 465 ~ 466줄 lastComp). null = 평가 대상 없음(미산정 — F-792, 예전 기록은 100으로 남아 있다) */
  rate: number | null;
  bad: number;
  exList: ApprovalExItem[];
  linkedReqs: ApprovalLinkedReqAt[];
  /** vN-1 확정본 대비 변경 수(BH-approvals-076) — 첫 버전(기준 없음)이면 null */
  diffCount: ModelDiffCount | null;
}

type O = Record<string, unknown>;
const obj = (v: unknown): O | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as O) : null);
const nat = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown, max = 500): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const strOrNull = (v: unknown): v is string | null => v === null || text(v);

function diffOf(v: unknown): ModelDiffCount | null | undefined {
  if (v === null) return null;
  const o = obj(v);
  if (!o || !nat(o.total)) return undefined;
  let sum = 0;
  const out = {} as ModelDiffCount;
  for (const k of MODEL_DIFF_KEYS) {
    if (!nat(o[k])) return undefined;
    out[k] = o[k];
    sum += o[k];
  }
  if (sum !== o.total) return undefined;
  out.total = sum;
  return out;
}

/** 묶음 칸 — 넷 다 맞는 모양 + 합계가 block · warn과 같을 때만 묶음 수, 아니면 null(일부만 · 모양 틀림 · 합 불일치) */
function groupsOf(c: O, block: number, warn: number): Record<ModelCheckGroup, ApprovalModelCheckCount> | null {
  const out = {} as Record<ModelCheckGroup, ApprovalModelCheckCount>;
  let b = 0;
  let w = 0;
  for (const g of MODEL_CHECK_GROUPS) {
    const x = obj(c[g]);
    if (!x || !nat(x.block) || !nat(x.warn)) return null;
    out[g] = { block: x.block, warn: x.warn };
    b += x.block;
    w += x.warn;
  }
  return b === block && w === warn ? out : null;
}

/**
 * check 칸 — block · warn · rulesVer가 틀리면 undefined(기록 전체 무효).
 * 묶음 칸이 틀리면(일부만 · 모양 · 합 불일치) **묶음 칸만 뺀다**(F-734 ① · TPG6F18-02 — 유효한 block · warn · rulesVer는 남긴다. 화면은 옛 기록처럼 묶음 없이 보인다)
 */
function checkOf(v: unknown): ApprovalModelCheckAt | undefined {
  const c = obj(v);
  if (!c || !nat(c.block) || !nat(c.warn) || !nat(c.rulesVer) || c.rulesVer < 1) return undefined;
  const out: ApprovalModelCheckAt = { block: c.block, warn: c.warn, rulesVer: c.rulesVer };
  const groups = groupsOf(c, c.block, c.warn);
  return groups ? { ...out, ...groups } : out;
}

/** 저장된 기록 형 검사 — 틀리면 null(표시용이라 없는 것과 같게 보인다: ‘신청 시점 기록 없음’) */
export function parseApprovalModelSubmitMeta(v: unknown): ApprovalModelSubmitMeta | null {
  const o = obj(v);
  if (!o || o.v !== APPROVAL_SUBMIT_META_VER) return null;
  const check = checkOf(o.check);
  if (!check) return null;
  const rate = o.rate;
  if (rate !== null && (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100)) return null;
  if (!nat(o.bad)) return null;
  if (!Array.isArray(o.exList) || !Array.isArray(o.linkedReqs)) return null;
  const exList: ApprovalExItem[] = [];
  for (const x of o.exList) {
    const e = obj(x);
    if (!e || !text(e.at) || !text(e.item) || typeof e.why !== 'string') return null;
    exList.push({ at: e.at, item: e.item, why: e.why });
  }
  const linkedReqs: ApprovalLinkedReqAt[] = [];
  for (const x of o.linkedReqs) {
    const l = obj(x);
    if (!l || !text(l.item) || !text(l.entityId) || !strOrNull(l.attrId) || !strOrNull(l.docId)) return null;
    linkedReqs.push({ item: l.item, entityId: l.entityId, attrId: l.attrId, docId: l.docId });
  }
  const diffCount = diffOf(o.diffCount);
  if (diffCount === undefined) return null;
  return { v: APPROVAL_SUBMIT_META_VER, check, rate, bad: o.bad, exList, linkedReqs, diffCount };
}

/* ---------- ApprovalDetail 모델 칸 ---------- */

/** 결재 상세(모델 문서)의 평평한 칸 — 사전 문서는 빈 객체. 기록 칸(check ~ diffCount)은 기록이 없으면 null */
export interface ApprovalModelFields {
  ver: number;
  snapshotId: string | null;
  /** sha256: 접두 꼴(API 꼴 — DB는 64자) */
  snapshotHash: string;
  /** 0009 이전 문서 — 제출 사본 없이 해시만 */
  snapshotLegacy: boolean;
  check: ApprovalModelCheckAt | null;
  rate: number | null;
  bad: number | null;
  exList: ApprovalExItem[] | null;
  linkedReqs: ApprovalLinkedReq[] | null;
  diffCount: ModelDiffCount | null;
}

const linkedOf = (l: ApprovalLinkedReqAt, visible: Readonly<Record<string, Step>>): ApprovalLinkedReq => {
  const step = l.docId && Object.hasOwn(visible, l.docId) ? visible[l.docId]! : null;
  return { ...l, docId: step ? l.docId : null, step };
};

/** appr.documents 행에서 읽는 칸 */
export interface ApprovalModelRow {
  type: 'model' | 'dict';
  modelVer: number | null;
  snapshotId: string | null;
  snapshotHash: string | null;
  snapshotLegacy: boolean;
  submitMeta: unknown;
}

/**
 * 결재 상세 응답의 모델 칸(BE 605 · 602가 approvalsGet 응답에 펼쳐 싣는다). visibleSteps = 연결 용어 신청 문서 중 **이 열람자가 볼 수 있는**(@neodb/rules canUserSeeDoc —
 * 설계 §13.2) 문서 id → 지금 단계. BE는 연결 문서마다 열람 판정을 하고 통과한 문서만 넣는다. 맵에 없는 문서(볼 수 없음 · 없음)는 docId · step 둘 다 null —
 * 숨겨진 사전 결재의 존재 · 진행 상태를 드러내지 않는다(TP2602a2-01). 사전 신청 문서 제목 · 내용은 싣지 않는다. 사전 문서 · 모델 칸이 비정상인 행은 {}.
 */
export function approvalModelFields(row: ApprovalModelRow, visibleSteps: Readonly<Record<string, Step>>): ApprovalModelFields | Record<string, never> {
  if (row.type !== 'model' || row.modelVer == null || !row.snapshotHash) return {};
  const m = parseApprovalModelSubmitMeta(row.submitMeta);
  return {
    ver: row.modelVer,
    snapshotId: row.snapshotId,
    snapshotHash: snapHashLabel(row.snapshotHash),
    snapshotLegacy: row.snapshotLegacy,
    check: m ? m.check : null,
    rate: m ? m.rate : null,
    bad: m ? m.bad : null,
    exList: m ? m.exList : null,
    linkedReqs: m ? m.linkedReqs.map((l) => linkedOf(l, visibleSteps)) : null,
    diffCount: m ? m.diffCount : null,
  };
}

/* ---------- 다음 작업 버전 · 참조자 후보 ---------- */

/** modelVersionsStartNext 응답 — created = 이번 호출이 행을 만들었는가(false = 이미 열린 다음 버전을 돌려줌 — 605 확정이 만든 행 · 두 번째 탭) */
export interface ModelNextVersionResult { ver: number; baseVer: number; state: 'edit' | 'review'; rev: number; created: boolean }

/** 참조자 후보 한 명 — 최소 칸만(이메일 · 상태 · 소속 · 전화는 싣지 않는다) */
export interface CcCandidate { id: string; name: string; roles: Role[] }
/** modelVersionsListCcCandidates 응답 — defaultIds = 나를 뺀 기관 담당자 한 명(없으면 빈 배열 — 화면 ‘없음’) */
export interface CcCandidateList { items: CcCandidate[]; defaultIds: string[] }
/** 참조자 후보 응답 상한(modelVersionsListCcCandidates — 범위로 거른 뒤 이름순 앞 500명) */
export const CC_CANDIDATES_MAX = 500;
/** 신청 본문 참조자 상한(ModelSubmitRequest.cc maxItems · ApprovalCreate.cc와 같음) */
export const CC_MAX = 20;
