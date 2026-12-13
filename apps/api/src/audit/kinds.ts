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
});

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
