import { ATTR_SECURITY_AUDIT, DICT_KIND_NAME, DICT_KINDS, apprActLabel, type DictKind } from '@neodb/domain';

/**
 * 감사 목록의 종류(kind 칩) — 목업 docs/ux/mockups/audit.html 29 ~ 31줄 `data-k` 값과 같은 순서.
 * 전체(빈 값)는 종류가 아니다 — 질의에서 kind를 비우면 모든 종류.
 */
export const AUDIT_LIST_KINDS = ['self', 'purge', 'appr', 'role', 'set', 'dict', 'model'] as const;
export type AuditListKind = (typeof AUDIT_LIST_KINDS)[number];

/**
 * 감사 act → 종류 대응 — apps/api 한 곳(이 표). 지금 감사를 쓰는 곳 전부:
 * - apps/api auth.controller.ts: 로그인 · 로그인 실패 · 계정 잠김 · 비밀번호 변경(‘로그인 잠김’은 T-P1-27 전에 쌓인 옛 기록)
 * - packages/db seed.ts: 최초 관리자 발급 / test-accounts.ts: 시험 계정 재생성
 * - apps/api iam/users.service.ts: 설정 › 사용자(T-P1-05) — user-rules.ts USER_ACTS
 * - apps/api model-imports: 모델 엑셀 올리기 · 가져오기 · 버리기 · 가져오기 취소(F-416 — model)
 * - apps/api outputs: 내려받기 — DDL · 테이블 정의서(검토용 포함, T-P2-702 — model)
 * 계정 · 인증 기록은 역할·권한(목업 F2: /역할|계정|사용자|인증|비밀번호|잠금/ → role).
 * 표에 없는 act는 종류 없음 — ‘전체’에서만 보인다(목업 F2처럼 설정으로 넘기지 않는다).
 * 새 act를 쓰는 작업은 이 표와 시험(test/audit/audit-list.test.ts)에 한 줄을 더한다. domain으로 옮기는 것은 후속.
 */
/** 결재 이력 문구가 감사 act가 되는 행위(approvals.service 결정 · 의견 · 서버 이력) */
const APPR_LABEL_ACTS = ['approve', 'reject', 'reject_items', 'withdraw', 'comment', 'biz_unassigned', 'final_unassigned'] as const;
/** F-1439 전 반려 문구(apprActLabel reject = ‘{단계} 반려’) — 이미 쌓인 감사 행 */
const APPR_LEGACY_REJECT_ACTS = ['DA 반려', '업무 검토 반려', '최종 반려'];
/** F-1465 전 최종 단계 승인 문구(apprActLabel final approve = ‘최종 승인’ → 목업 STEP_ROLE.final ‘기관 담당자 승인’) — 이미 쌓인 감사 행 */
const APPR_LEGACY_FINAL_APPROVE = '최종 승인';
/** F-1509 전 업무 검토 단계 승인 문구(apprActLabel biz approve = ‘업무 검토 승인’ → 목업 STEP_ROLE.biz ‘업무 담당자 승인’) — 이미 쌓인 감사 행(TP5001-01) */
const APPR_LEGACY_BIZ_APPROVE = '업무 검토 승인';

export const ACT_KIND: Readonly<Record<string, AuditListKind>> = Object.freeze({
  로그인: 'role',
  '로그인 실패': 'role',
  '계정 잠김': 'role',
  '로그인 잠김': 'role', // T-P1-27 전 옛 기록 — 이미 쌓인 감사도 역할·권한 칩에 남게
  '비밀번호 변경': 'role',
  '최초 관리자 발급': 'role',
  '시험 계정 재생성': 'role',
  // T-P1-05 설정 › 사용자(apps/api iam/users.service.ts · user-rules.ts USER_ACTS) — 종류는 목업 F2 그대로:
  // 역할 · 계정 · 사용자 · 비밀번호 · 잠금이 든 act = role, ‘담당 시스템 변경’ · ‘소속 · 기한 · 조회 범위 변경’ · ‘첫 기관 담당자 지정’ = set
  '사용자 등록': 'role',
  '첫 기관 담당자 지정': 'set',
  '역할 변경': 'role',
  '담당 시스템 변경': 'set',
  '소속 · 기한 · 조회 범위 변경': 'set',
  '사용자 정보 수정': 'role',
  '비밀번호 초기화': 'role',
  '계정 잠금 해제': 'role',
  '계정 사용 중지': 'role',
  '계정 다시 사용': 'role',
  // T-P5-002 — 계정 삭제(domain USER_DELETE_AUDIT_ACT) · 인증 방식 변경(USER_AUTH_AUDIT_ACT) · 역할 변경 요청 거절(ROLE_CHANGE_REJECT_AUDIT_ACT) — 목업 F2: 사용자 · 역할 = role, 인증은 계정 사건
  '사용자 삭제': 'role',
  '인증 방식 변경': 'role',
  '역할 요청 거절': 'role',
  // T-P2-302 엑셀 정의서 가져오기(apps/api model-imports) — 모델 칩(F-416, T-P2-303 수정 1 조정자 예외)
  '모델 엑셀 올리기': 'model',
  '모델 엑셀 가져오기': 'model',
  '모델 엑셀 가져오기 버리기': 'model',
  '모델 엑셀 가져오기 취소': 'model',
  // T-P2-702 산출물 내려받기(apps/api outputs — R-14) — 모델 칩(F-416 선례). 목업 audit.html F2 기본은 set이라 다르다(보고)
  '내려받기 — DDL': 'model',
  '내려받기 — DDL (검토용)': 'model',
  '내려받기 — 테이블 정의서': 'model',
  '내려받기 — 테이블 정의서 (검토용)': 'model',
  // T-P2-602 모델 확정 신청(apps/api model-versions) — 목업 audit.html 31줄: 결재 이력은 결재(appr) 칩, 확정 신청 실패 · 작업 버전 시작은 모델 칩(F-416 선례)
  // T-P2-G6F11 자기 승인(apps/api approvals.service SELF_APPROVE_AUDIT) — 목업 approvals.html 143줄 · audit.html 29줄 ‘자기 승인’ 칩(self)
  '자기 승인': 'self',
  '확정 신청': 'appr',
  '재검사 실패': 'appr',
  '확정 신청 실패 — 고정 해제': 'model',
  '확정 신청 고정 이어받기': 'model',
  '모델 작업 버전 시작': 'model',
  // T-P2-G6F12b 작성 상태(@neodb/domain WORK_AUDIT_ACTS — 목업 model.html 327 · 336 · 344 문구 그대로) — 모델 칩
  '작업 완료 표시': 'model',
  '작업 완료 풀기': 'model',
  // T-P2-406kb 작업본 되돌리기(@neodb/domain CHECKPOINT_AUDIT_ACTS — collab 묶음 트랜잭션이 api 문구로 쓴다)
  '작업본 되돌리기': 'model',
  '작업본 전체 되돌리기': 'model',
  // T-P5-407 F-1688 보안 속성 직접 지정 · 도메인으로 되돌림(@neodb/domain ATTR_SECURITY_AUDIT — collab 저장이 같은 트랜잭션에 남긴다)
  [ATTR_SECURITY_AUDIT.set]: 'model',
  [ATTR_SECURITY_AUDIT.reset]: 'model',
  // T-P3-202b 사전 공표 · 영구 삭제(apps/api publications · dict) — 목업 audit.html: 공표 행 = dict, 영구 삭제 행 = purge.
  // 목업은 영구 삭제를 별도 삭제 로그(dbm-purge)에서 합쳐 감사의 같은 줄을 뺐지만, 제품은 감사 행 하나뿐이라 그 행이 purge로 나온다
  '사전 공표': 'dict',
  '영구 삭제': 'purge',
  // 목업 F2(62줄)의 기본값 = set
  '내려받기 — 사전 변경 내역': 'set',
  // T-P4-202 감사 로그 내보내기(apps/api audit-log.service AUDIT_EXPORT_ACT · F-195 · D-150) — 같은 자리 set
  '내려받기 — 감사 로그': 'set',
  // T-P4-102f 이름 · 부서 수정 요청 결정 · 취소(apps/api org/admin-requests.service adminDecisionAudit · withdrawProfile) — 목업 F2 기본값 = set
  '이름 · 부서 수정(본인 요청 승인)': 'set',
  '이름 · 부서 수정 요청 거절': 'set',
  '이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜': 'set',
  '이름 · 부서 수정 요청 취소': 'set',
  // T-P4-APL(F-1451) 관리 변경 요청 만들기 · 결정 · 자동 취소(apps/api org/org-store adminRequestAudit · ADMIN_REQUEST_EXPIRED_AUDIT_ACT · admin-requests.service adminDecisionAudit)
  // — 목업 F2(61줄): ‘역할’이 들면 역할·권한(role), 그 밖은 설정(set) 기본값
  '이름 · 부서 수정 요청': 'set',
  '역할 · 담당 변경 요청': 'role',
  '역할 · 담당 변경 요청 처리함': 'role',
  '역할 · 담당 변경 요청 거절': 'role',
  '역할 · 담당 변경 요청 취소': 'role',
  '역할 · 담당 변경 요청 적용 안 함 — 값이 바뀜': 'role',
  '관리 변경 확인 요청': 'set',
  '관리 변경 확인 — 적용': 'set',
  '관리 변경 거절': 'set',
  '관리 변경 확인 요청 취소': 'set',
  '관리 변경 적용 안 함 — 값이 바뀜': 'set',
  '관리 변경 확인 자동 취소': 'set',
  // T-P4-APL(F-1449) 결재 이력 감사(아래 APPR_AUDIT_ACTS — 자기 승인 · 확정 신청 · 재검사 실패는 위) — 목업 audit.html 53줄: 결재 이력 행은 모두 결재(appr) 칩
  ...Object.fromEntries(['신청', '재검사 실패', '결재 실행 취소', ...['da', 'biz', 'final'].flatMap((s) => APPR_LABEL_ACTS.map((a) => apprActLabel(s as 'da', a))), ...APPR_LEGACY_REJECT_ACTS, APPR_LEGACY_FINAL_APPROVE, APPR_LEGACY_BIZ_APPROVE].map((a) => [a, 'appr' as const])),
});

/**
 * 결재 감사 act(approvals.service · model-versions.service) — 목업 audit.html 53줄의 결재 이력 행. 이력 문구는 domain apprActLabel 그대로(F-1439):
 * 신청 · DA/업무 검토/최종 승인 · 반려 · 항목 반려 · 회수 · 의견 · 담당자 없음 두 가지 · 재검사 실패 · 결재 실행 취소(approvals.service UNDO_AUDIT_ACT) ·
 * 자기 승인(SELF_APPROVE_AUDIT — 첫 종류 self) · 확정 신청(model-versions SUBMIT_ACT). 옛 반려 문구(F-1439 전 ‘DA 반려’ 등) · 옛 최종 승인 문구(F-1465 전 ‘최종 승인’) · 옛 업무 검토 승인 문구(F-1509 전 ‘업무 검토 승인’)도 결재 기록이다.
 */
export const APPR_AUDIT_ACTS: readonly string[] = Object.freeze(Object.keys(ACT_KIND).filter((a) => ACT_KIND[a] === 'appr' || a === '자기 승인'));
const APPR_AUDIT_SET = new Set(APPR_AUDIT_ACTS);
/** 단계 승인 감사 act — 문서를 승인 완료(done)로 끝낼 수 있는 결정(사전 반영 칩 · 완료 꼬리) */
export const APPR_APPROVE_AUDIT_ACTS: readonly string[] = Object.freeze([...new Set([...(['da', 'biz', 'final'] as const).map((s) => apprActLabel(s, 'approve')), APPR_LEGACY_BIZ_APPROVE, APPR_LEGACY_FINAL_APPROVE, '자기 승인'])]);
const APPROVE_SET = new Set(APPR_APPROVE_AUDIT_ACTS);

/** 종류 판정 입력 — 감사 행 act · before · after와, 대상 끝 ‘(문서 id)’에 맞는 결재 문서(없으면 null — rev는 판정에만, 응답에 싣지 않는다) */
export interface AuditKindInput {
  act: string;
  doc: { id: string; type: 'dict' | 'model'; step: string; rev?: number } | null;
  before: unknown;
  after: unknown;
}

const stepIn = (v: unknown): string | null => (v && typeof v === 'object' && typeof (v as { step?: unknown }).step === 'string' ? (v as { step: string }).step : null);
const fieldIn = (v: unknown, k: string): unknown => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined);

/** 결재 실행 취소 감사 act(approvals.service UNDO_AUDIT_ACT) — before.step = 취소 직전 단계, after.step = 되돌린 결정의 단계 */
const UNDO_ACT = '결재 실행 취소';

/**
 * 단계 기록이 없는 감사 행의 행위 단계 — 문구가 한 단계에서만 쓰이는 결재 act(apprActLabel · 옛 반려 문구)만. 여러 단계가 같은 문구(반려 · 회수 · 의견 · 재검사 실패)는 표에 없다.
 */
export const ACT_STEP: Readonly<Record<string, 'da' | 'biz' | 'final'>> = Object.freeze(
  (() => {
    const seen = new Map<string, Set<'da' | 'biz' | 'final'>>();
    const add = (a: string, s: 'da' | 'biz' | 'final') => seen.set(a, (seen.get(a) ?? new Set()).add(s));
    for (const s of ['da', 'biz', 'final'] as const) for (const a of APPR_LABEL_ACTS) if (!a.endsWith('_unassigned')) add(apprActLabel(s, a), s);
    // 담당자 없음 서버 이력은 그 단계에서만 쓴다(approvals.service — 업무 검토 · 최종)
    add(apprActLabel('biz', 'biz_unassigned'), 'biz');
    add(apprActLabel('final', 'final_unassigned'), 'final');
    add('DA 반려', 'da');
    add('업무 검토 반려', 'biz');
    add('최종 반려', 'final');
    add(APPR_LEGACY_FINAL_APPROVE, 'final');
    add(APPR_LEGACY_BIZ_APPROVE, 'biz');
    return Object.fromEntries([...seen].filter(([, v]) => v.size === 1).map(([a, v]) => [a, [...v][0]!]));
  })(),
);

/**
 * 감사 행위가 일어난 단계(TP4APL-02) — 결재 결정 · 재검사 실패 · 의견 = before.step(없으면 after.step), 실행 취소 = after.step(되돌린 결정의 단계),
 * 단계 기록이 없는 옛 행은 행위 종류 표(ACT_STEP). 문서의 지금 단계는 쓰지 않는다. 목록 칩 SQL(audit-log.service ACT_STEP_SQL)도 같은 규칙.
 */
export function auditActStep(x: Pick<AuditKindInput, 'act' | 'before' | 'after'>): string | null {
  if (x.act === UNDO_ACT) return stepIn(x.after);
  return stepIn(x.before) ?? stepIn(x.after) ?? (Object.hasOwn(ACT_STEP, x.act) ? ACT_STEP[x.act]! : null);
}

/**
 * 이 행이 문서를 승인 완료로 끝낸 결정이고 문서가 지금도 완료인가 — 목업 audit.html 54줄 ‘완료 문서의 마지막 이력’ 꼬리(· 확정본 · 사전 반영, BH-audit-005).
 * 결정 감사 after.step = 결정 뒤 단계(approvals.service). 실행 취소로 되돌아간 문서는 지금 완료가 아니라 꼬리가 없다.
 * 공통표준 일괄 반영(TP4APL-01): 마지막 승인 감사는 after = { step: 그대로, rev, apply: 'queued' }이고 worker(common-apply)가 rev를 바꾸지 않고 문서를 done으로 끝낸다 —
 * 그 대기 승인 뒤 문서가 바뀌지 않았고(지금 rev = after.rev) 지금 완료면 그 승인이 문서를 끝낸 결정. 반영 실패 뒤 다시 승인했으면 rev가 달라 앞선 승인은 아니다.
 */
export function auditDocCompletes(x: AuditKindInput): boolean {
  if (!x.doc || x.doc.step !== 'done' || !APPROVE_SET.has(x.act)) return false;
  if (stepIn(x.after) === 'done') return true;
  const rev = Number(fieldIn(x.after, 'rev'));
  return fieldIn(x.after, 'apply') === 'queued' && typeof x.doc.rev === 'number' && Number.isFinite(rev) && rev === x.doc.rev;
}

/**
 * 행의 종류 전부(첫 값 = kindOfAct) — 목업 audit.html 53줄 결재 이력 행 f = 'appr' + (self) + (model) + (dict):
 * - 결재 감사 act면 appr(자기 승인이면 self가 먼저)
 * - 모델 문서에서 최종 단계에 일어난 행위(auditActStep = final — 문서의 지금 단계가 아니다) · ‘확정’이 든 act면 model
 * - 사전 문서를 승인 완료로 끝낸 승인(auditDocCompletes)이면 dict
 * 결재 문서가 아닌 기록은 표의 종류 하나(없으면 빈 배열). 목록 칩 거르기(audit-log.service kindCond)도 같은 규칙.
 */
export function auditKindsOf(x: AuditKindInput): AuditListKind[] {
  const first = kindOfAct(x.act);
  const out = new Set<AuditListKind>(first ? [first] : []);
  if (APPR_AUDIT_SET.has(x.act)) {
    out.add('appr');
    if (x.doc?.type === 'model' && (auditActStep(x) === 'final' || x.act.includes('확정'))) out.add('model');
    if (x.doc?.type === 'dict' && auditDocCompletes(x)) out.add('dict');
  }
  return [...out];
}

/** 영구 삭제 행의 꼬리 자료 — 목업 audit.html 63줄 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’(BH-audit-008). before = domain dictPurgeAudit { kind · docId } */
export interface AuditPurgeTail {
  itemKind: DictKind | null;
  itemKindName: string | null;
  docId: string | null;
}

export function auditPurgeOf(x: Pick<AuditKindInput, 'act' | 'before'>): AuditPurgeTail | null {
  if (x.act !== '영구 삭제') return null;
  const b = (x.before && typeof x.before === 'object' ? x.before : {}) as { kind?: unknown; docId?: unknown };
  const itemKind = (DICT_KINDS as readonly unknown[]).includes(b.kind) ? (b.kind as DictKind) : null;
  return { itemKind, itemKindName: itemKind ? DICT_KIND_NAME[itemKind] : null, docId: typeof b.docId === 'string' && b.docId ? b.docId : null };
}

/** act의 종류 — 표에 없으면 null */
export function kindOfAct(act: string): AuditListKind | null {
  return Object.hasOwn(ACT_KIND, act) ? ACT_KIND[act]! : null;
}

/** 그 종류에 드는 act 목록(질의 조건 act IN (…)) */
export function actsOfKind(kind: AuditListKind): string[] {
  return Object.keys(ACT_KIND).filter((a) => ACT_KIND[a] === kind);
}

/**
 * 감리(auditor) 좁은 범위 — 목업 audOnly(63줄) `/^내려받기|공표|사전 반영/`: 내려받기로 시작하거나 공표 · 사전 반영이 든 act만.
 * 기관 관리 기록(설정 · 계정)은 빠진다(29 R-12). P4(F-003)에서 조회 범위(시스템)까지 넓혀 정할 때까지 이 규칙만.
 * 질의 조건(LIKE)과 판정 함수가 같은 표를 쓴다.
 */
export const AUDITOR_ACT_RULES: readonly { readonly prefix?: string; readonly contains?: string }[] = [
  { prefix: '내려받기' },
  { contains: '공표' },
  { contains: '사전 반영' },
];

export function auditorVisibleAct(act: string): boolean {
  return AUDITOR_ACT_RULES.some((r) => (r.prefix !== undefined ? act.startsWith(r.prefix) : act.includes(r.contains!)));
}
