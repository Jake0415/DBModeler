// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

export type ClientOptions = {
    baseUrl: string;
};

export type ActorConflict = SessionActorMismatchError;

/**
 * 관리 변경 확인 요청(domain AdminRequest) — kind에 따라 before · after 모양: policy_loosen = PolicyLoosenValues · role_grant · role_widen = RoleGrantValues · profile = ProfileValues
 */
export type AdminRequest = {
    after: AdminRequestValues;
    before: AdminRequestValues;
    /**
     * 부른 사람이 지금 확인 · 거절할 수 있는가(rules canConfirmAdminRequest)
     */
    canConfirm: boolean;
    createdAt: string;
    decidedAt: string | null;
    decidedBy: string | null;
    decidedByName: string | null;
    /**
     * 대기 중인데 확인할 수 없는 이유(문구 domain ADMIN_REQUEST_DENY_TEXT) — 끝났거나 확인할 수 있으면 null
     */
    deny: 'self_request' | 'self_target' | 'no_perm' | null;
    id: string;
    /**
     * 영향 한 줄(목업 impact)
     */
    impact: string;
    kind: 'policy_loosen' | 'role_grant' | 'role_widen' | 'profile' | 'role_change';
    no: string;
    rejectWhy: string | null;
    requester: string;
    requesterName: string;
    rev: number;
    /**
     * 화면 이름 domain adminRequestStatusLabel
     */
    status: 'wait' | 'ok' | 'no' | 'withdrawn' | 'expired' | 'stale';
    /**
     * 받는 사람 — 정책은 null
     */
    target: string | null;
    targetName: string | null;
    title: string;
    /**
     * 자동 취소 시각(신청 + 기한 설정값)
     */
    until: string;
    why: string;
};

export type AdminRequestDecision = {
    /**
     * true = after를 적용함(확인 — status ok). 거절은 false. 시작 값 바뀜(stale)은 200이 아니라 409 CONFLICT_STATE(detail.reason stale)
     */
    applied: boolean;
    request: AdminRequest;
};

export type AdminRequestList = {
    items: Array<AdminRequest>;
};

export type AdminRequestPage = {
    items: Array<AdminRequest>;
    nextCursor: string | null;
    /**
     * 내가 확인할 수 있는 대기 수
     */
    waitMine: number;
};

export type AdminRequestRejectBody = {
    why: string;
};

/**
 * 거절 규칙 보강(BH-settings-122 · TP5001-03) — 거절 본문은 요청 종류별: kind role_change = RoleChangeRejectBody(why 선택), 그 밖 = org AdminRequestRejectBody(why 필수 1 ~ 1000자 — 없거나 빈 글이면 지금처럼 400 VALIDATION_REQUIRED_INPUT(field why)). 본문만으로는 종류를 모르므로 서버가 요청 행 kind로 고른다 — 이미 있는 operation의 본문 스키마(org AdminRequestRejectBody)는 바꾸지 않고, 앱 문서는 두 스키마의 anyOf로 받은 뒤 서비스가 종류별로 다시 검사한다. role_change 처리 권한은 users(rules adminConfirmPerm — Admin이 아니면 403, 화면 문구 domain ROLE_CHANGE_ADMIN_DENY). 거절하면 본인에게 알림(제목 domain roleChangeRejectedTitle(roleChangeLabel)) · 감사 act ‘역할 요청 거절’(domain ROLE_CHANGE_REJECT_AUDIT_ACT) · target 이름 · why 요청 라벨. 화면 토스트 domain roleChangeRejectToast(이름)
 */
export type AdminRequestRejectByKind = {
    [key: string]: unknown;
};

export type AdminRequestValues = PolicyLoosenValues | RoleGrantValues | ProfileValues | RoleChangeValues;

export type AlignBasisChangedError = {
    code: 'ALIGN_BASIS_CHANGED';
    detail: {
        basis: JudgeBasis;
        changed: Array<'dict' | 'type' | 'policy' | 'rules'>;
    };
    message: string;
    requestId?: string;
};

export type ApiError = {
    /**
     * packages/domain ERROR_CODES 중 하나
     */
    code: 'AUTH_REQUIRED' | 'AUTH_INVALID_CREDENTIALS' | 'AUTH_ACCOUNT_LOCKED' | 'AUTH_ACCOUNT_STOPPED' | 'AUTH_ACCOUNT_EXPIRED' | 'AUTH_SSO_ONLY' | 'AUTH_TEMP_PASSWORD_EXPIRED' | 'AUTH_PASSWORD_MISMATCH' | 'AUTH_PASSWORD_WEAK' | 'AUTH_PASSWORD_SAME' | 'SESSION_EXPIRED' | 'SESSION_REVOKED' | 'SESSION_PASSWORD_CHANGE_REQUIRED' | 'SESSION_PASSWORD_EXPIRED' | 'SESSION_ORIGIN_MISMATCH' | 'SESSION_ACTOR_MISMATCH' | 'FORBIDDEN' | 'FORBIDDEN_SCOPE' | 'FORBIDDEN_STALE_PERMISSION' | 'FORBIDDEN_SELF_ROLE_CHANGE' | 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_REQUIRED_SELECT' | 'VALIDATION_FORMAT' | 'VALIDATION_FILE_TYPE' | 'VALIDATION_FILE_TOO_LARGE' | 'VALIDATION_MALFORMED' | 'NOT_FOUND' | 'CONFLICT_STALE_REVISION' | 'CONFLICT_DUPLICATE' | 'CONFLICT_STATE' | 'IMPORT_PLAN_CHANGED' | 'IMPORT_BLOCKED' | 'CONFLICT_GATE_BLOCKED' | 'CONFLICT_FROZEN' | 'VALIDATION_MODEL_CHECK' | 'ALIGN_BASIS_CHANGED' | 'RESTORE_PLAN_CHANGED' | 'DICT_BATCH_CHANGED' | 'DBCAT_FILE_TOO_LARGE' | 'DBCAT_FILE_TYPE' | 'DBCAT_BLOCKED' | 'DBCAT_PREVIEW_CHANGED' | 'DBCAT_PREVIEW_NOT_READY' | 'DBCAT_WRITE_LOCKED' | 'DBCAT_CODE_HELD' | 'DBCAT_DDL_INVALID' | 'DBCAT_MIXED_FORMAT' | 'DBCAT_IMPORT_FORBIDDEN' | 'DBCAT_SNAPSHOT_NOT_LATEST' | 'DBCAT_IMPORT_STALE' | 'DBCAT_IMPORT_EMPTY' | 'DBCAT_AREA_MISMATCH' | 'DBCAT_ARCHIVE_FORBIDDEN' | 'LIBRARY_IN_USE' | 'MODEL_SUBTYPE_INVALID' | 'AUDIT_EXPORT_TOO_MANY' | 'LOCK_HELD' | 'SERVER_INTERNAL' | 'SERVER_UNAVAILABLE' | 'SERVER_AUDIT_FAILED';
    /**
     * 화면이 쓰는 추가 값(개인정보 · 내부 경로 금지)
     */
    detail?: unknown;
    /**
     * 입력 검증의 칸 이름
     */
    field?: string;
    /**
     * 디자인 가이드 §11.2 형식 문구
     */
    message: string;
    /**
     * 요청 ID — 5xx에만(응답 헤더 X-Request-Id와 같은 값). 오류 화면의 ‘오류 ID’
     */
    requestId?: string;
};

export type ApprovalActBody = {
    /**
     * 처리 id(선택 · TP3004-R1-02) — 반려 표시와 승인을 한 번의 처리로 할 때 화면이 그 처리마다 새 UUID 하나를 만들어 항목별 반려(reject-items)와 승인(approve) 두 요청에 같은 값을 보낸다. 서버는 승인(approve) 이력 행 op_id에 그대로 남긴다(없으면 NULL). 실행 취소는 되돌릴 승인보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items만 함께 되돌린다(@neodb/rules apprUndoWithItems — 결정은 이력 행 id로 찾는다 · TP3004-R3-01) — 따로 끝낸 반려(opId 없음 · 다름)는 유지. 반려 표시 없는 승인 · 단독 항목별 반려는 보내지 않는다. 한 결정에 한 번(TP3004-R2-01) — 같은 문서에서 이미 결정(승인 · 반려) 이력 행이 쓴 처리 id로 승인 · 항목별 반려를 요청하면 409 CONFLICT_STATE(detail.reason OP_ID_USED · 문구 @neodb/domain APPR_OP_ID_USED_MSG — 결정 행은 DB 0026 부분 유일 색인 doc_history_op_uq(doc_id, op_id)가 한 번 더 막는다 · 23505). 다음 처리는 새 UUID를 만든다(승인이 실패해 같은 처리를 다시 보낼 때는 아직 결정 행이 쓰지 않았으니 같은 값). uuid 형식이 아니면 400 VALIDATION_FORMAT(field opId).
     */
    opId?: string;
    /**
     * 요청이 본 단계 — 지금 단계와 다르면 409 CONFLICT_STATE
     */
    step?: ApprovalLineStep;
    /**
     * 승인 의견 — 남의 문서면 선택, 자기 승인(신청자 = 처리자)이면 필수(앞뒤 공백 제외 1 ~ 1,000자, 없거나 공백만이면 400 VALIDATION_REQUIRED_INPUT)
     */
    why?: string;
};

export type ApprovalActions = {
    approve: boolean;
    reject: boolean;
    rejectItems: boolean;
    withdraw: boolean;
};

/**
 * 엑셀 일괄 문서(T-P3-101 · appr.documents.batch_id) — 결재함 표시 · 업로드 이력 연결 · 행 숫자(domain DictBatchDocSub — 결과 화면 · 알림과 같은 값). 바구니 문서는 batch 칸이 null
 */
export type ApprovalBatchRef = {
    /**
     * 선택 칸(T-P3-052 · BH-approvals-075) — 올린 편집용 파일의 기준본 번호(BL-…). 기준본 없이 올렸으면 null(화면 ‘기준본 없음’)
     */
    baselineId?: string | null;
    /**
     * 원본 파일 이름 — 올린 사람 · excel.viewall(DA)에게만, 그 밖에는 null(T-P3-052)
     */
    fileName: string | null;
    id: string;
    kind: 'word' | 'domain' | 'term' | 'code';
    no: string;
    part: number;
    sub: {
        chg: number;
        conflict: number;
        ex: number;
        hold: number;
        new: number;
        pick: number;
        unuse: number;
    };
};

/**
 * @neodb/domain CheckProblem — 신청 검사(rules checkItem) 결과 한 줄. 신청 · 승인 재검사가 쓰는 것과 같은 모양
 */
export type ApprovalCheckProblem = {
    /**
     * 칸(name · abbr · …)
     */
    f: string;
    /**
     * 필드 규칙의 칸
     */
    field?: string;
    /**
     * 필드 규칙의 종류
     */
    k?: string;
    /**
     * 막음(승인 재검사 실패) · 경고
     */
    lvl: 'block' | 'warn';
    /**
     * 문구 — 다른 진행 중 신청을 가리키는 문구는 호출자가 그 문서를 볼 수 있을 때만 신청번호를 싣는다(볼 수 없는 문서는 번호 없는 문구)
     */
    msg: string;
    /**
     * 규칙 id — 예 word.abbr.max · naming.compose(필드 규칙 · 명명 규칙에서 나온 줄만)
     */
    rule?: string;
    /**
     * 검수 기준 판
     */
    ver?: number;
};

export type ApprovalClassAdd = {
    after: ClassFields;
    kind: 'class';
    name: string;
    op: 'add';
};

export type ApprovalClassChange = {
    after: ClassFieldsChanged;
    /**
     * 분류 id
     */
    id: string;
    kind: 'class';
    name: string;
    op: 'change';
    /**
     * 읽을 때의 버전(DomainClass.ver)
     */
    ver: number;
};

/**
 * 분류 신청(domain-groups 조각) — 사전 신청의 항목 종류 class. 추가는 네 칸 모두, 변경은 바뀐 칸만, 사용 중지는 사유. 서버가 rules classProblems로 다시 검사한다(신청 · 승인 직전)
 */
export type ApprovalClassItem = ApprovalClassAdd | ApprovalClassChange | ApprovalClassRetire;

export type ApprovalClassRetire = {
    /**
     * 분류 id
     */
    id: string;
    kind: 'class';
    name: string;
    op: 'retire';
    /**
     * 읽을 때의 버전(DomainClass.ver)
     */
    ver: number;
    /**
     * 사용 중지 사유(BH-domain-groups-054) — appr.doc_items.why에 저장하고 결재 상세 · 분류 변경 이력에 보인다. 신청 전체의 사유(documents.why)와 따로다
     */
    why: string;
};

export type ApprovalCommentBody = {
    /**
     * 의견(1 ~ 200자 — 목업 approvals.html 732줄 maxlength 200). 서버는 앞뒤 공백을 뺀 글을 저장한다 — 공백만이면 빈 값(400 VALIDATION_REQUIRED_INPUT · field text). 판정 = @neodb/domain apprCommentText
     */
    text: string;
};

export type ApprovalCommon = {
    apply: CommonApply;
    batchId: string;
    no: string;
    round: number;
    ver: string;
};

export type ApprovalCreate = {
    /**
     * 선택 칸(T-P2-G6F18 · F-729 · BH-approvals-163) — 표준 맞추기(standardize.html)에서 낸 용어 신청의 업무 영역. 저장하면 문서 area가 되고 완료 뒤 신청자 띠 [표준 맞추기에서 반영](standardize.html?area=)이 이 값을 쓴다. 없으면(사전 화면 · 엑셀 일괄) 영역 없는 사전 신청 — 지금과 같다. 서버는 신청자가 그 영역을 볼 수 있는지(model.view + 열람 범위 §13.2) 다시 판정한다: 없는 영역 · 범위 밖 영역 · 사용 중지 영역은 같은 400 VALIDATION_FORMAT(field area) — 영역 존재를 드러내지 않고 새 오류 코드를 만들지 않는다. 사전 문서의 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)은 area와 상관없다(사전 = 기관 전체, areas 절은 모델 문서만)
     */
    area?: string;
    /**
     * 바구니 · 직접 등록 · 엑셀 묶음 ID — 문서 key(dict:<basket>), 같은 바구니 진행 중 두 번째 신청은 409
     */
    basket: string;
    /**
     * 이 신청으로 전환하는 후보(/dictionary?cand= — BH-dictionary-200). 신청과 같은 트랜잭션에서 후보를 항목에 잇는다. 후보 전환은 후보 처리라 비어 있지 않으면 서버가 approvalsCreate의 dict.request에 더해 cand.decide를 다시 검사한다(rules candLinksAllowed — 임시 비밀번호 막음 포함, D-109 1). 아니면 403 FORBIDDEN이고 신청도 만들지 않는다. cand.decide가 없는 사람(모델러)이 ?cand=로 열면 폼만 채워지고, 화면은 candLinks를 빼고 연결 없이 보통 신청을 낸다. 후보가 대기가 아니면 409 CONFLICT_STATE(detail { reason: cand, candId }), 항목이 같은 종류 · 같은 이름의 추가가 아니면(rules candLinkable) 400 VALIDATION_FORMAT(field candLinks) — 화면은 이름을 바꾼 항목의 링크를 빼고 보낸다
     */
    candLinks?: Array<{
        candId: string;
        itemKey: string;
    }>;
    cc?: Array<string>;
    items: Array<DictRequestItem>;
    title: string;
    type: 'dict';
    /**
     * 사유(앞뒤 공백 제외 1 ~ 1,000자)
     */
    why: string;
};

/**
 * 결재 문서 상세 — ApprovalSummary의 칸 전부 + 상세 칸(why · cc · items · history · actions) + 모델 문서 칸(ver ~ diffCount) + stepApprovers를 한 객체에 평평하게 둔다(TP2602a2-02: allOf로 ApprovalSummary(additionalProperties false)를 합치면 상세 칸이 거부돼 평평한 한 스키마로 바꿈 — 요약 칸을 바꾸면 여기도 같이 바꾼다, 계약 시험이 두 칸 목록을 대조). T-P2-G6F15 선택 칸: n · approveBlock · impact · warnAtSubmit · recheck · rulesVerAtSubmit.
 */
export type ApprovalDetail = {
    actions: ApprovalActions;
    /**
     * 자기 승인 조건 때문에 승인 버튼이 막힌 이유 — 화면이 결재 정책(settings)을 읽지 않고 문구를 가른다(BH-approvals-108). 값을 주는 조건은 넷 모두다(TPG6F15-04 — @neodb/rules apprTransition 판정 순서 그대로: 진행 상태 → 단계 → 행위자 권한 → 자기 승인 조건): ① 진행 중 문서(step이 da · biz · final) ② 지금 단계가 da ③ 호출자에게 그 단계 승인 권한이 있다(appr.da — 범위 · 계정 상태 포함) ④ 내 신청(req = 호출자)이고, 자기 승인 조건 하나 때문에만 actions.approve가 false다. 값: self = 자기 승인 비허용 정책(org.selfAppr = false), no_final = 자기 승인은 허용(org.selfAppr = true)인데 @neodb/rules selfApprovalHasFinal(ctx, doc, 호출자) === false(TPG6F15-R1-01). 풀어 쓰면 — 업무 검토(biz) 단계가 없을 때: 신청자가 아닌 최종 승인자가 한 명도 없다. 업무 검토(biz) 단계가 있을 때: ‘신청자가 아닌 업무 검토자 → 신청자도 그 업무 검토자도 아닌 최종 승인자’ 조합이 하나도 없다 — 최종 승인자가 있어도 적격 업무 검토자가 없으면, 또는 남는 최종 승인자가 그 업무 검토자뿐이면 false다(F7-07 — 업무 검토 · 최종이 서로 다른 사람으로 끝까지). 서버는 ‘최종 승인자 유무’만 따로 계산하지 않고 이 함수의 결과를 그대로 쓴다(승인 전이 apprTransition이 같은 함수로 403을 낸다 — 버튼 흐림과 실제 거부가 어긋나지 않게). 화면 문구는 두 경우 모두 ‘자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요’(목업 approvals.html 904줄). 그 밖에는 칸을 내지 않는다 — 승인 권한이 없는 신청자 · 끝난 문서 · 다른 단계(biz · final) · 남의 신청 · 승인할 수 있는 경우(actions.approve = true) 모두. 정책 · 최종 승인자 유무가 드러나지 않게 하기 위해서다. 값 목록 = @neodb/domain APPR_APPROVE_BLOCKS. 선택 칸(T-P2-G6F15)
     */
    approveBlock?: 'self' | 'no_final';
    area: string | null;
    /**
     * 모델 문서: 신청 시점 미준수 수 — 기록 없으면 null
     */
    bad?: number | null;
    /**
     * 엑셀 일괄 문서면 묶음(선택 칸 — 없거나 null이면 바구니 문서)
     */
    batch?: ApprovalBatchRef | null;
    cc: Array<string>;
    /**
     * 모델 문서: 신청 시점 모델 검증 — 기록 없으면 null(화면 ‘신청 시점 기록 없음’)
     */
    check?: ApprovalModelCheckAt | null;
    /**
     * 공통표준 신청 문서면 묶음 · 판 · 반영 상태(T-P3-601). 다른 문서는 없거나 null
     */
    common?: ApprovalCommon | null;
    createdAt: string;
    /**
     * 모델 문서: vN-1 확정본 대비 변경 수(BH-approvals-076 ‘vN-1 대비 변경’) — 첫 버전 · 기록 없으면 null
     */
    diffCount?: ModelDiffCount | null;
    doneAt: string | null;
    /**
     * 모델 문서: 신청 시점 표준 예외 목록 — 기록 없으면 null
     */
    exList?: Array<ApprovalExItem> | null;
    history: Array<ApprovalHistoryEntry>;
    /**
     * 신청번호
     */
    id: string;
    /**
     * 사전 문서: ‘영향’ 탭 — 항목별 사용처 · 기대는 항목 · 주의(신청 순서, 항목이 있는 사전 문서만 — BH-approvals-053 · 087 · 088). 모델 문서에는 없다. 선택 칸(T-P2-G6F15)
     */
    impact?: Array<ApprovalImpactItem>;
    items: Array<ApprovalItem>;
    line: ApprovalLine;
    /**
     * 모델 문서: 연결 용어 신청 — docId · step은 이 열람자가 그 사전 문서를 볼 수 있을 때만(canUserSeeDoc), 못 보거나 없으면 둘 다 null. step = 읽을 때 지금 단계. 기록 없으면 null
     */
    linkedReqs?: Array<ApprovalLinkedReq> | null;
    /**
     * 지금 단계를 내가 처리할 수 있음(canUserAct)
     */
    myTurn: boolean;
    /**
     * 건수(목록 ‘건수’ 열 — 목업 approvals.html 272줄 d.n, BH-approvals-023). 사전 문서 = 신청 항목 수(항목별 반려 포함). 모델 문서 = 제출 모델의 엔터티 수(목업 model.html 1524줄 n: E.length — 제출 사본에서 센다, 지운 엔터티 제외. 제출 사본이 없는 옛 문서는 0). 변경 수는 diffCount를 쓴다(TPG6F15-06). 선택 칸(T-P2-G6F15)
     */
    n?: number;
    /**
     * 모델 문서: 신청 시점 준수율(%) — 기록 없으면 null
     */
    rate?: number | null;
    /**
     * 결재자가 읽는 검사 결과(검사 결과 탭 · 머리 ‘검사 실패 n건 / 검사 통과’ — BH-approvals-046 · 047 · 086 · 165) — 읽는 때에 서버가 다시 돌린 조회용 계산값이다(이력 · 상태를 바꾸지 않는다). 문서를 볼 수 있는 사람이면 읽는다(상세 열람 규칙 그대로) — dict.request가 없는 최종 승인자도. 칸을 낼 때는 문서 유형에 맞는 하나가 반드시 있다: 사전 문서 = ApprovalRecheckDict(items), 모델 문서 = ApprovalRecheckModelDoc(model) — 둘을 함께 싣거나 둘 다 없이 rulesVer만 싣지 않는다. 문서 type이 dict(사전 신청)면 ApprovalRecheckDict, model이면 ApprovalRecheckModelDoc만 낸다 — 종류와 다른 갈래를 내지 않는다(스키마의 oneOf는 갈래의 모양만 가른다 — 문서 type과의 짝은 이 문장이 정한다, TPG6F15-R1-03). 기준(TPG6F15-05): 조회 = 오늘 검수 기준 판(rulesVer — 목업 462 ~ 468줄 ‘제출 모델 재검사 (현재 vB)’, BH-approvals-086). 승인 = 제출 사본의 검수 기준 판(model.snapshots.check_ver)으로 다시 검사한다 — 모델 문서의 승인 재검사는 신청 때 판으로 고정돼 있어, 두 판이 다르면(rulesVerAtSubmit ≠ recheck.rulesVer) 이 조회 결과와 승인 때 결과가 다를 수 있다. 화면은 그때 ‘신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다’를 보인다. 사전 문서의 승인 재검사는 승인하는 때의 사전 · 검수 기준으로 한다. recheck 칸을 내지 않는다: 끝난 문서(done · rejected · withdrawn — 목업 469줄, 끝난 문서는 반영 결과를 보인다) · 제출 사본이 없는 옛 모델 문서(snapshotLegacy = true — 다시 계산할 원본이 없다. 승인 재검사도 건너뛴다) · 항목이 없는 사전 문서. 선택 칸(T-P2-G6F15)
     */
    recheck?: ApprovalRecheckDict | ApprovalRecheckModelDoc;
    req: string;
    reqName?: string;
    rev: number;
    /**
     * 신청 시점 검수 기준 판(‘검수 기준: 신청 시점 vA · 현재 vB’ — BH-approvals-081 · 086). 모델 문서 = 제출 사본의 판(model.snapshots.check_ver — check.rulesVer와 같은 값, 0009 이전 문서는 null). 사전 문서 = 신청 때 저장한 검수 기준 판(appr.documents.check_ver — 0022, 신청 · 엑셀 일괄 · 공통표준 신청이 그때의 검사 정책 판을 남긴다). 사전 문서도 늘 싣는다: 판을 남기지 않은 문서(0022 이전에 신청한 사전 문서)는 null — 화면 ‘신청 시점 기록 없음’. 두 종류 모두 recheck.rulesVer(오늘 판)와 다르면 ‘신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다’ + ‘무엇이 바뀌었나’(rules.html?from=vA). 선택 칸(T-P2-G6F15 · 사전 문서 T-P4-001 · F-842 · F-938)
     */
    rulesVerAtSubmit?: number | null;
    /**
     * 모델 문서: 제출 사본 해시 — sha256: 접두 꼴(API 꼴, DB는 64자). R2-15 d.hash · 결재함 · DDL · 산출물이 같은 값
     */
    snapshotHash?: string;
    /**
     * 모델 문서: 제출 사본 id(model.snapshots) — 이전 판(snapshotLegacy) 문서는 null
     */
    snapshotId?: string | null;
    /**
     * 모델 문서: 0009 이전 문서 — 제출 사본 없이 해시만(화면 ‘제출 사본 없음’ — approvals.html 560 · 592줄)
     */
    snapshotLegacy?: boolean;
    step: ApprovalStep;
    /**
     * 지금 단계를 처리할 수 있는 사람 수(목업 approversFor(d, d.step).length — 승인 토스트 ‘업무 담당자 N명에게 알렸습니다’ · ‘최종 승인 담당자 N명’ · 0이면 멈춤 문구, approvals.html 912 · 917줄). 끝난 문서는 null. 사전 · 모델 문서 모두
     */
    stepApprovers?: number | null;
    /**
     * 지금 단계에 들어온 시각 — 앞 단계의 마지막 승인(실행 취소한 결정 제외), 첫 단계면 신청 시각. 진행 중 문서(da · biz · final)에만 있다. 머문 일 · 기한 넘김을 이 값부터 센다(목업 app.js docAge 2705줄 · rules stepEnteredAt — 결재 집계와 같은 기준, TP4107-01 · D-139). 선택 칸
     */
    stepAt?: string;
    title: string;
    type: ApprovalDocType;
    /**
     * 모델 문서: 신청 버전(appr.documents.model_ver). 사전 문서에는 이 칸부터 diffCount까지 없다
     */
    ver?: number;
    /**
     * 사전 문서: 신청 시점 경고(BH-dictionary-197 — 경고가 있던 항목만, 없으면 빈 배열). 모델 문서에는 없다. 선택 칸(T-P2-G6F15)
     */
    warnAtSubmit?: Array<ApprovalWarnAtSubmit>;
    why: string;
};

export type ApprovalDocType = 'dict' | 'model';

/**
 * 표준 예외 한 행(approvals.html 523줄 — 위치 · 항목 · 사유)
 */
export type ApprovalExItem = {
    /**
     * 위치(테이블 물리명, 없으면 엔터티 이름)
     */
    at: string;
    /**
     * 항목(컬럼 물리명, 없으면 속성 이름)
     */
    item: string;
    /**
     * 예외 사유(없으면 —)
     */
    why: string;
};

export type ApprovalGap = {
    code: string;
    name: string;
    steps: Array<'da' | 'biz' | 'final'>;
};

export type ApprovalGaps = {
    gaps: Array<ApprovalGap>;
};

export type ApprovalHistoryEntry = {
    /**
     * 이력 act. submit = 신청, approve · reject · reject_items · withdraw · recheck_fail = 사용자 요청 행위(전이표). 서버가 남기는 이력(요청 act로는 받지 않음 — T-P2-605a): attach_final = 자기 승인으로 최종 단계를 붙임 — 그 자기 승인 승인과 같은 트랜잭션, step da · who = 승인자 · why = 자기 승인한 문서는 최종 승인을 거칩니다(R-02) · label 자기 승인 — 최종 승인 단계 추가(F-438). biz_unassigned = 업무 검토 단계로 넘어갔는데 결재할 수 있는 할당자(approversFor biz)가 0명 — 그 전이와 같은 트랜잭션, step biz · who = 그 전이를 만든 승인자 · label 업무 검토 담당자 없음 — 할당 필요(FB-7). final_unassigned = 최종 승인 단계로 넘어갔는데 결재할 수 있는 사람(approversFor final)이 0명 — 그 전이를 만든 승인과 같은 트랜잭션, step final · who = 그 승인자 · label 최종 승인 담당자 없음 — 담당 지정 필요(목업 approvals.html 917줄, BH-approvals-118 · T-P2-G6F15). comment = 의견(POST /approvals/{id}/comments — 결재에 영향 없음: 단계 · 상태 · rev를 바꾸지 않는다. step = 그때 문서 단계 · who = 쓴 사람 · why = 의견 글 · label 의견, 목업 699 · 731줄, BH-approvals-090). act comment 행은 상세 · 목록의 결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다 — 참여로 세는 행은 @neodb/domain APPR_PART_ACTS(approve · reject · reject_items · withdraw · recheck_fail)뿐이다(신청 submit · 서버 이력 attach_final · biz_unassigned · final_unassigned도 세지 않는다). 서버는 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)에 넣는 이력(ApprovalDoc.hist)과 목록 SQL의 ‘이미 처리한 사람’ 조건을 이 묶음의 행으로만 만든다(목업: 의견은 d.comments에 따로 두고 열람 판정은 d.hist만 본다 — approvals.html 699 · 773줄, app.js 1679줄). · undo = 처리 [실행 취소](T-P3-004 — why = 되돌린 결정 문구, 되돌린 결정 행은 그대로 남는다) handover(T-P4-201 · F-1372) = 사업 종료가 진행 중 신청을 인수자에게 넘김 — 사업 종료 트랜잭션이 남긴다(step = 그때 단계 · who = 종료 실행자 · why = ‘인계 — 원래 신청자 … → 인수자 …’ · forId 없음) · label 인계.
     */
    act: 'submit' | 'approve' | 'reject' | 'reject_items' | 'withdraw' | 'recheck_fail' | 'attach_final' | 'biz_unassigned' | 'final_unassigned' | 'comment' | 'handover' | 'undo';
    at: string;
    /**
     * 대리 처리면 원 담당자
     */
    forId: string | null;
    /**
     * 대리 처리면 원 담당자 이름(처리 당시 — T-P4-201 선택 칸). 화면 = label + @neodb/domain apprProxySuffix(forName) → ‘DA 승인 (대리 — 김DA)’(BH-approvals-089 · 124)
     */
    forName?: string | null;
    /**
     * 항목별 반려 대상
     */
    items: Array<string>;
    /**
     * 이력 문구(@neodb/domain apprActLabel — 예 DA 승인 · 재검사 실패. 승인 취소(목업 approvals.html 898줄, BH-approvals-115) · 의견)
     */
    label: string;
    /**
     * 자기 문서 승인
     */
    self: boolean;
    step: ApprovalStep;
    who: string;
    whoName?: string;
    why: string;
};

/**
 * 사전 문서 ‘영향’ 탭의 항목 한 줄(목업 approvals.html 481 ~ 497줄 impactOf · 499 ~ 510줄 impact) — 읽을 때의 사전 · 작업 모델 기준 계산값(저장하지 않는다)
 */
export type ApprovalImpactItem = {
    /**
     * 이 항목에 기대는 사전 항목 이름 — 단어 = 이 단어를 쓰는 용어 · 엔터티 용어, 도메인 = 이 도메인을 쓰는 용어, 그 밖은 빈 배열. 같은 신청 안의 항목이면 이름 뒤에 ‘ (이 신청)’을 붙인다(목업 487 ~ 489줄). 화면은 6개까지 보이고 ‘외 n건’
     */
    deps: Array<string>;
    /**
     * 새로 추가하는 항목(지금 사전에 없음) — ‘신규 — 사용하는 모델 컬럼 0곳’
     */
    isNew: boolean;
    /**
     * 문서 안 항목 키(ApprovalItem.key)
     */
    key: string;
    /**
     * 이 항목을 쓰는 모델 컬럼 수(‘사용하는 모델 컬럼 n곳’) — 호출자가 볼 수 있는 영역(시스템)의 컬럼만 센다. 조회 범위 밖 영역의 컬럼은 세지 않는다(설계 §13.2 — 집계에도 열람 필터: 수만으로도 범위 밖 모델의 존재 · 크기가 드러나므로). 그래서 사람마다 값이 다를 수 있다. 신규 항목은 0
     */
    use: number;
    /**
     * 주의 문구(화면은 받은 글을 그대로 보인다 — 목업 490 ~ 494줄): ‘허용 값이 바뀜 — 기존 데이터 위반 가능. 반영 전 운영 데이터 점검 필요’ · ‘이름·약어·규격이 바뀜 — 사용처 다시 판정 필요’ · ‘{사용 중지|삭제} 대상인데 아직 쓰는 곳이 있음’ · 용어 삭제의 연결 끊김 안내(FB-4) 문구에 들어가는 건수도 use와 같은 규칙이다(설계 §13.2 — 집계에도 열람 필터, TPG6F15-02): 용어 · 엔터티 용어 삭제의 ‘삭제되면 작업본 {n}곳 · 결재 중 {n}건 · 확정본 {n}버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)’(목업 approvals.html 494줄 · app.js 685 ~ 689줄 termImpact)에서 작업본 = 호출자가 볼 수 있는 영역(시스템)의 컬럼만, 결재 중 = 호출자가 볼 수 있는(@neodb/rules canUserSeeDoc) 모델 문서만, 확정본 = 호출자가 볼 수 있는 영역의 버전만 센다 — 범위 밖 영역 · 문서는 세지 않는다. ‘아직 쓰는 곳이 있음’ · ‘사용처 다시 판정 필요’ 경고를 낼지도 이 걸러진 수(use · deps)로 정한다(범위 밖에만 쓰는 곳이 있으면 경고를 내지 않는다 — 경고 유무로 범위 밖 사용이 드러나지 않게).
     */
    warn: Array<string>;
};

export type ApprovalItem = {
    abbr: string;
    after?: {
        [key: string]: unknown;
    } | null;
    before?: {
        [key: string]: unknown;
    } | null;
    /**
     * 같은 신청 안에서 먼저 판정할 항목 이름(MD-14)
     */
    dep: Array<string>;
    itemId: string | null;
    itemVer: number | null;
    key: string;
    kind: ApprovalItemKind;
    name: string;
    op: DictItemOp;
    rejectWhy: string | null;
    /**
     * 의존 순서(basketOrder)
     */
    seq: number;
    status: 'pending' | 'rejected' | 'applied';
    /**
     * 분류 사용 중지의 사유(domain-groups 조각 ApprovalClassRetire) — 그 밖의 항목에는 없다
     */
    why?: string;
};

/**
 * 결재 · 변경 내역 항목의 종류(domain APPR_ITEM_KINDS) — 사전 다섯 종류 + 도메인 분류. 사전 검색 · 상세의 DictKind는 그대로 다섯
 */
export type ApprovalItemKind = 'word' | 'domain' | 'term' | 'entity-term' | 'code' | 'class';

/**
 * 결재선 스냅샷 — 신청 당시(실제 자격은 실행 때 다시 평가)
 */
export type ApprovalLine = {
    /**
     * 신청 당시 결재 정책 판
     */
    policyVer: number;
    steps: Array<ApprovalLineStep>;
    /**
     * 모델 문서: 신청 당시 시스템 코드, 사전: null
     */
    systemCode: string | null;
};

export type ApprovalLineStep = 'da' | 'biz' | 'final';

/**
 * 연결 용어 신청(model.html 505 ~ 515줄) — 신청 시점에 신청 중이던 항목. docId · step은 열람자가 그 사전 신청 문서를 볼 수 있을 때만(canUserSeeDoc — §13.2): step = **읽을 때** 지금 단계(047 ‘확정 차단 n건’ · 086 ‘반려 · 회수 n건’). 볼 수 없거나 문서가 없거나 연결이 없으면 docId · step 둘 다 null(존재 · 진행 상태 비공개 — TP2602a2-01)
 */
export type ApprovalLinkedReq = {
    attrId: string | null;
    /**
     * 연결된 사전 신청 문서 id — 열람자가 볼 수 없거나 없으면 null
     */
    docId: string | null;
    entityId: string;
    /**
     * 엔터티.속성(엔터티 용어면 엔터티 이름)
     */
    item: string;
    /**
     * 그 문서의 지금 단계 — docId가 null이면 null
     */
    step: ApprovalStep | null;
};

/**
 * 신청 시점 모델 검증(R2-10 · approvals.html 463 ~ 467줄 d.check) — rulesVer = 그 신청 사본의 검수 기준 판(model.snapshots.check_ver). 묶음별 수(T-P2-G6F18 · BH-model-535 — model.html 1524줄 check = modelCheck(copy)를 grp마다 { block, warn }): struct(구조) · std(표준) · name(이름 · 설명) · sync(논리 · 물리 동기화) — 이름은 @neodb/domain MODEL_CHECK_GROUPS(rules modelCheck items의 grp). 선택 칸 — 넷 다 있거나(새 기록) 넷 다 없다(옛 기록 — 화면은 묶음 표시 없이 전체 수만). 있으면 묶음 합 = block · warn. 묶음 칸이 일부만 · 모양 틀림 · 합 불일치면 domain parseApprovalModelSubmitMeta가 **묶음 칸만 빼고** 나머지(block · warn · rulesVer · 준수율 등)는 그대로 싣는다(F-734 ① · TPG6F18-02 — 화면은 옛 기록처럼 묶음 없이 전체 수만)
 */
export type ApprovalModelCheckAt = {
    block: number;
    name?: ApprovalModelCheckCount;
    rulesVer: number;
    std?: ApprovalModelCheckCount;
    struct?: ApprovalModelCheckCount;
    sync?: ApprovalModelCheckCount;
    warn: number;
};

/**
 * 묶음 하나의 신청 시점 수 — 막음 · 경고
 */
export type ApprovalModelCheckCount = {
    block: number;
    warn: number;
};

export type ApprovalPage = {
    /**
     * 호출자가 작성자(who)인 결재 이력 행이 하나라도 있는지 — 빈 대기함 문구 갈래: true면 ‘처리할 결재를 모두 마쳤습니다’ + ‘내 신청 보기’, 아니면 ‘지금 처리할 결재가 없습니다’(목업 approvals.html 273줄 d.hist.some(h => h.who === ME.name), BH-approvals-027). 세는 act = @neodb/domain APPR_PART_ACTS: approve · reject · reject_items · withdraw · recheck_fail(목업이 d.hist에 쌓는 행 — 895 ~ 899 · 945줄). 세지 않는다: submit · comment(서버가 이력 표에 함께 저장하지만 목업 d.hist의 처리 행이 아니다) · 서버 이력(attach_final · biz_unassigned · final_unassigned). 대리 처리는 실제 처리한 사람(who) 기준. 쪽 · 필터 · box와 상관없이 같은 값(TPG6F15-07). 선택 칸(T-P2-G6F15)
     */
    handledAny?: boolean;
    items: Array<ApprovalSummary>;
    nextCursor: string | null;
};

export type ApprovalPolicy = {
    adminRequest?: PendingAdminRequest;
    /**
     * 사전 신청 최종 승인 사용
     */
    finalDict: boolean;
    /**
     * 목표 준수율(%)
     */
    goalPct?: number;
    /**
     * 자기 승인 허용(허용하면 최종 승인 자동 부착)
     */
    selfAppr: boolean;
    /**
     * 결재 기한(일, 달력 기준)
     */
    slaDays?: number;
    updatedAt: string | null;
    updatedBy: string | null;
    /**
     * 정책 판(저장 전 0)
     */
    ver: number;
};

export type ApprovalPolicyUpdate = {
    finalDict: boolean;
    goalPct?: number;
    selfAppr: boolean;
    slaDays?: number;
    why: string;
};

/**
 * 반려 표시 재검사 요청(F-828) — 검사에서 뺄 항목 키(화면의 반려 · 반려 표시 항목)
 */
export type ApprovalRecheckBody = {
    /**
     * 뺄 항목 키(ApprovalItem.key) — 빈 배열 = 반려되지 않은 항목 전부
     */
    exclude: Array<string>;
};

export type ApprovalRecheckCount = {
    block: number;
    warn: number;
};

/**
 * 사전 문서의 조회 재검사 — 항목별 문제(신청 순서, 항목별 반려된 항목 제외)
 */
export type ApprovalRecheckDict = {
    /**
     * 사전 문서: 항목별 문제(신청 순서)
     */
    items: Array<ApprovalRecheckItem>;
    /**
     * 이 조회 재검사에 쓴 오늘의 검수 기준 판(‘현재 vB’ — 목업 approvals.html 464 · 472줄)
     */
    rulesVer: number;
};

/**
 * 사전 문서 재검사 — 항목 하나의 문제 전부(막음 · 경고). 문제가 없으면 빈 배열(‘통과’). 항목별 반려된 항목은 싣지 않는다(목업 checkDictDoc — 반려 항목은 건너뜀) 문제 문구가 다른 진행 중 신청을 가리킬 때(같은 이름을 먼저 올린 신청 — rules checkItem ‘{신청번호}에서 같은 이름을 신청 중’)는 그 다른 문서에 호출자 기준 열람 판정(@neodb/rules canUserSeeDoc과 같은 판정)을 적용한다: 볼 수 있으면 번호 있는 문구, 볼 수 없으면 신청번호를 싣지 않는다 — 번호 없는 문구 ‘같은 이름으로 다른 신청이 진행 중입니다’(검사 문맥 GET /dictionary/check-context의 볼 수 없는 문서 규칙과 같다 — 설계 §13.2, TPG6F15-03). 막음 여부(lvl)는 번호를 가려도 그대로다. 그래서 같은 문서라도 읽는 사람에 따라 문구가 다를 수 있다.
 */
export type ApprovalRecheckItem = {
    /**
     * 문서 안 항목 키(ApprovalItem.key)
     */
    key: string;
    problems: Array<ApprovalCheckProblem>;
};

/**
 * 모델 문서 재검사 — 제출 사본(지금 작업 중인 모델이 아님)을 오늘 검수 기준으로 rules modelCheck에 넣은 결과(@neodb/domain ModelCheckBlockedDetail에 묶음별 수를 더한 모양). 제출 사본에 없는 지운 항목은 보지 않는다(BH-approvals-165). 목업 approvals.html 462 ~ 468줄 ‘제출 모델 재검사’ 열
 */
export type ApprovalRecheckModel = {
    /**
     * 막음 수(0이면 ‘통과’)
     */
    block: number;
    /**
     * 묶음별 막음 · 경고 수(목업 547줄 MC_GRP — 구조 · 표준 · 정의 · 논리 · 물리 동기화 ‘막음’ 행). 키 = @neodb/domain MODEL_CHECK_GROUPS
     */
    groups: {
        name: ApprovalRecheckCount;
        std: ApprovalRecheckCount;
        struct: ApprovalRecheckCount;
        sync: ApprovalRecheckCount;
    };
    /**
     * 문제 줄(선택 — 서버가 줄 수를 줄이거나 뺄 수 있다. 수는 block · warn · groups가 기준)
     */
    rows?: Array<ApprovalRecheckModelRow>;
    /**
     * 표준 판정(std 묶음)을 했는가 — false면 std 항목 0건(공용 판정 없음 — 화면 ‘미준수 (조합 가능·미등록)’ 갈래)
     */
    stdJudged?: boolean;
    /**
     * 동기화 묶음 기준 — none이면 sync 항목을 만들지 않았다
     */
    syncBasis?: 'phys' | 'none';
    /**
     * 경고 수(0이면 ‘없음’)
     */
    warn: number;
};

/**
 * 모델 문서의 조회 재검사 — 제출 사본을 오늘 검수 기준 판으로 다시 검사한 막음 · 경고 수
 */
export type ApprovalRecheckModelDoc = {
    model: ApprovalRecheckModel;
    /**
     * 이 조회 재검사에 쓴 오늘의 검수 기준 판(‘현재 vB’ — 목업 approvals.html 464 · 472줄)
     */
    rulesVer: number;
};

/**
 * @neodb/domain ModelCheckItem — rules modelCheck 결과 한 줄(목업 modelCheck item)
 */
export type ApprovalRecheckModelRow = {
    /**
     * 속성 이름
     */
    a: string | null;
    /**
     * 속성 id
     */
    ai: string | null;
    code: string;
    /**
     * 엔터티 id
     */
    e: string | null;
    /**
     * 엔터티 이름
     */
    en: string | null;
    /**
     * 묶음 — 표준 · 정의(이름) · 구조 · 논리/물리 동기화
     */
    grp: 'std' | 'name' | 'struct' | 'sync';
    lvl: 'block' | 'warn';
    msg: string;
    /**
     * 관계 항목: 관계 id
     */
    rel?: string;
    /**
     * sync 항목: 미동기화 키
     */
    sync?: string;
};

export type ApprovalRejectBody = {
    step?: ApprovalLineStep;
    why: string;
};

export type ApprovalRejectItemsBody = {
    items: Array<string>;
    /**
     * 처리 id(선택 · TP3004-R1-02) — 반려 표시와 승인을 한 번의 처리로 할 때 화면이 그 처리마다 새 UUID 하나를 만들어 항목별 반려(reject-items)와 승인(approve) 두 요청에 같은 값을 보낸다. 서버는 항목별 반려(reject_items) 이력 행 op_id에 그대로 남긴다(없으면 NULL). 실행 취소는 되돌릴 승인보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items만 함께 되돌린다(@neodb/rules apprUndoWithItems — 결정은 이력 행 id로 찾는다 · TP3004-R3-01) — 따로 끝낸 반려(opId 없음 · 다름)는 유지. 반려 표시 없는 승인 · 단독 항목별 반려는 보내지 않는다. 한 결정에 한 번(TP3004-R2-01) — 같은 문서에서 이미 결정(승인 · 반려) 이력 행이 쓴 처리 id로 승인 · 항목별 반려를 요청하면 409 CONFLICT_STATE(detail.reason OP_ID_USED · 문구 @neodb/domain APPR_OP_ID_USED_MSG — 결정 행은 DB 0026 부분 유일 색인 doc_history_op_uq(doc_id, op_id)가 한 번 더 막는다 · 23505). 다음 처리는 새 UUID를 만든다(승인이 실패해 같은 처리를 다시 보낼 때는 아직 결정 행이 쓰지 않았으니 같은 값). uuid 형식이 아니면 400 VALIDATION_FORMAT(field opId).
     */
    opId?: string;
    step?: ApprovalLineStep;
    why: string;
};

/**
 * @neodb/rules ApprStats
 */
export type ApprovalStats = {
    approvePct: number | null;
    avgMs: number | null;
    done: number;
    ended: number;
    from: string | null;
    itemRejected: number;
    items: number;
    late: number;
    live: number;
    oldest: Array<{
        days: number;
        id: string;
        late: boolean;
        title: string;
    }>;
    period: 'week' | 'month' | 'all';
    reasons: Array<{
        kinds: Array<'doc' | 'item'>;
        n: number;
        text: string;
    }>;
    rejected: number;
    requesters: Array<{
        done: number;
        id: string;
        items: number;
        late: number;
        live: number;
        n: number;
        name: string;
        rejected: number;
        withdrawn: number;
    }>;
    slaDays: number;
    total: number;
    /**
     * 같은 유형의 전체 기간 건수
     */
    totalAll: number;
    type: '' | 'dict' | 'model';
    waiting: Array<{
        late: number;
        n: number;
        step: 'da' | 'biz' | 'final';
    }>;
    withdrawn: number;
};

/**
 * 결재 중 = da · biz · final, 끝남 = done · rejected · withdrawn
 */
export type ApprovalStep = 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';

export type ApprovalSummary = {
    area: string | null;
    /**
     * 엑셀 일괄 문서면 묶음(선택 칸 — 없거나 null이면 바구니 문서)
     */
    batch?: ApprovalBatchRef | null;
    /**
     * 공통표준 신청 문서면 묶음 · 판 · 반영 상태(T-P3-601). 다른 문서는 없거나 null
     */
    common?: ApprovalCommon | null;
    createdAt: string;
    doneAt: string | null;
    /**
     * 신청번호
     */
    id: string;
    line: ApprovalLine;
    /**
     * 지금 단계를 내가 처리할 수 있음(canUserAct)
     */
    myTurn: boolean;
    /**
     * 건수(목록 ‘건수’ 열 — 목업 approvals.html 272줄 d.n, BH-approvals-023). 사전 문서 = 신청 항목 수(항목별 반려 포함). 모델 문서 = 제출 모델의 엔터티 수(목업 model.html 1524줄 n: E.length — 제출 사본에서 센다, 지운 엔터티 제외. 제출 사본이 없는 옛 문서는 0). 변경 수는 diffCount를 쓴다(TPG6F15-06). 선택 칸(T-P2-G6F15)
     */
    n?: number;
    req: string;
    reqName?: string;
    rev: number;
    step: ApprovalStep;
    /**
     * 지금 단계에 들어온 시각 — 앞 단계의 마지막 승인(실행 취소한 결정 제외), 첫 단계면 신청 시각. 진행 중 문서(da · biz · final)에만 있다. 머문 일 · 기한 넘김을 이 값부터 센다(목업 app.js docAge 2705줄 · rules stepEnteredAt — 결재 집계와 같은 기준, TP4107-01 · D-139). 선택 칸
     */
    stepAt?: string;
    title: string;
    type: ApprovalDocType;
};

/**
 * 신청 시점 경고 한 항목(목업 dictionary.html createDoc warnAtSubmit [{ name, problems }], BH-dictionary-197) — 막음 없이 통과한 항목의 경고 문구. 신청 때 문서에 굳힌 기록이라 반려된 항목도 그대로 남는다
 */
export type ApprovalWarnAtSubmit = {
    /**
     * 문서 안 항목 키(ApprovalItem.key)
     */
    key: string;
    /**
     * 항목 이름(신청 때 값)
     */
    name: string;
    /**
     * 경고 문구
     */
    problems: Array<string>;
};

export type ApprovalWithdrawBody = {
    /**
     * 회수 사유 — 필수, 앞뒤 공백 제외 1 ~ 1,000자(공백만 = 빈 사유 400)
     */
    why: string;
};

export type Area = {
    /**
     * 선택 칸(T-P3-052 · BH-model-108) — 미준수 수. areasList를 bad=true로 물었을 때만 싣는다. tables와 같은 기준의 모델을 준수율 조회(outputsGetCompliance)와 같은 계산으로 센 값이고, 호출자가 볼 수 있는 모델이 없으면 칸 없음
     */
    bad?: number;
    description: string;
    id: string;
    /**
     * 선택 칸(T-P6-405 · D-190 · F-1836 · BH-model-527) — areasGet 응답에만 싣는다. 영역 수명 상태(area-life AreaLifeState와 같은 값 — @neodb/domain AREA_LIFE_STATES): live 사용 · off 사용 중지(보관함) · deleted 삭제(30일 보관). deleted면 화면은 조회 전용으로 연다(목업 model.html 262 areaOpenNotice)
     */
    lifeState?: 'live' | 'off' | 'deleted';
    name: string;
    /**
     * 선택 칸(T-P2-G6F18 · F-728 · BH-system-014) — areasCreate 201 응답에만 싣는다(다른 응답은 칸 없음). true = 만든 시점에 이 시스템을 편집할 수 있는 활성 계정(stopped 아님 · 기한 안 · rules canUser(model.edit, { system }))이 하나도 없다 — 목업 system.html 141줄 ma-go: 영역은 만들고 토스트 ‘<시스템>을 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다’. 받는 사람은 areasCreate를 부를 수 있는 호출자 — 권한 id area.create(@neodb/rules PERMS, 범위 sys — 그 시스템 범위 안. 어떤 역할이 가졌는지는 PERMS가 정한다)를 가진 계정뿐이라 수 · 이름을 드러내지 않고 있음/없음 한 비트만 준다(지금 편집할 수 있는 계정 수는 시스템 응답 editorCount — T-P3-011)
     */
    noEditor?: boolean;
    off: boolean;
    /**
     * 담당 사용자 id
     */
    owner: string | null;
    /**
     * 담당(owner) 이름 — 담당이 없거나 계정을 찾을 수 없으면 null(화면 ‘—’). 목업 areaOwnerName
     */
    ownerName: string | null;
    /**
     * 선택 칸(T-P6-405 · D-190) — areasGet 응답에만, lifeState가 deleted일 때 영구 삭제 예정일(YYYY-MM-DD, KST — 삭제일 + 30일, area-life holdPurgeDate와 같은 값). deleted가 아니면 null
     */
    purgeDate?: string | null;
    rev: number;
    /**
     * 선택 칸(T-P2-G6F18 · BH-system-076) — 이 영역의 진행 중 확정 신청 문서 id(결재 신청번호 — ApprovalSummary.id와 같은 모양, 결재 화면 링크 approvals.html?doc=). 목업 system.html 146줄: 상태 배지 ‘검토 중(단계)’ 아래 문서 번호(L.state === review일 때 L.doc.id). version.state가 review일 때만, 그리고 호출자가 그 결재 문서를 볼 수 있을 때만(@neodb/rules canUserSeeDoc — 결재 중 = 신청자 · 결재선) 싣는다. 못 보거나 결재 중이 아니면 칸 없음(null 아님) — 숨겨진 결재의 번호를 드러내지 않는다(reviewStep · submittedAt은 지금처럼 그대로)
     */
    reviewDocId?: string;
    /**
     * 결재 중(version.state review)일 때 결재 문서의 지금 단계, 아니면 null
     */
    reviewStep: WorkReviewStep | null;
    /**
     * 결재 중 · 확정 버전의 신청 시각(결재 문서 — 목업 L.doc.date · 자동 완료일 docDay), 작업 버전이면 null
     */
    submittedAt: string | null;
    systemCode: string;
    /**
     * 호출자가 열람할 수 있는 모델 기준의 살아 있는 엔터티 수 — 참조(ref) · 지운 것 제외(목업 system.html 115 sizeOf → app.js 1686 areaView). 작업 버전 · 확정본은 그 버전, 결재 중은 제출 사본을 볼 수 있는 사용자(신청자 · 결재선 — @neodb/rules canUserSeeDoc)에게만 제출 사본 기준이고 그 밖의 사용자에게는 마지막 확정본 기준(확정본이 없으면 0) — 설계 §13.2: 목록 · 집계에도 같은 열람 필터. 0이면 빈 영역(기록 없음 + 0 = 작업 전)
     */
    tables: number;
    version: ModelVersion;
};

export type AreaArchive = {
    deleted: Array<AreaArchiveItem>;
    holdDays: number;
    off: Array<AreaArchiveItem>;
    /**
     * F-1904 · D-196: 영역이 속한 시스템 — state가 off · deleted면 [다시 사용] · [되살리기]를 흐리게 + 이유(AREA_LIFE_DENY system_off · system_deleted)
     */
    system: {
        name: string;
        state: AreaLifeState;
    };
};

export type AreaArchiveItem = {
    at: string;
    byName: string | null;
    description: string;
    expired: boolean;
    id: string;
    /**
     * domain holdLeftText
     */
    leftText: string | null;
    name: string;
    purgeDate: string | null;
    rev: number;
    state: 'off' | 'deleted';
    systemCode: string;
    ver: number;
    verState: 'edit' | 'review' | 'confirmed';
    why: string;
};

export type AreaBulkBody = {
    offOriginals: boolean;
    owners: boolean;
    planHash: string;
    target: string;
};

export type AreaBulkPlan = {
    from: string;
    owners: Array<{
        id: string;
        name: string;
    }>;
    planHash: string;
    rows: Array<AreaBulkPlanRow>;
    target: string;
};

export type AreaBulkPlanRow = {
    action: 'move' | 'clone' | 'skip';
    areaId: string;
    name: string;
    order: number;
    refsKeep: number;
    refsLost: number;
    skipWhy: string | null;
    typeChanges: number;
    why: '확정본' | '결재 이력' | null;
};

export type AreaBulkResult = {
    left: number;
    relinked: number;
    rows: Array<{
        areaId: string;
        name: string;
        openId: string | null;
        result: 'ok' | 'fail' | 'skip';
        text: string;
    }>;
};

export type AreaCleanupBody = {
    kind: 'off' | 'delete';
    /**
     * 사용 중지는 필수 · 삭제는 선택 — 다듬은 뒤 1000자까지(AREA_LIFE_WHY_MAX)
     */
    why: string;
};

export type AreaCleanupPreview = {
    areaId: string;
    deny: AreaLifeDeny | null;
    kind: 'off' | 'delete';
    name: string;
    purgeDate: string | null;
    rev: number;
    use: AreaUse;
};

export type AreaCloneBody = {
    /**
     * 다듬은 뒤 1 ~ 100자(AREA_NAME_MAX)
     */
    name: string;
    target: string;
};

export type AreaCloneResult = {
    areaId: string;
    cloneId: string;
    converted: number;
    dropped: number;
    message: string;
    name: string;
    relinked: number;
    target: string;
};

export type AreaCreate = {
    description?: string;
    name: string;
    owner?: string | null;
};

export type AreaLifeDeny = {
    code: string;
    msg: string;
    reason: AreaLifeDenyReason;
};

/**
 * @neodb/domain AREA_LIFE_DENY_REASONS — 오류 코드 · 문구는 AREA_LIFE_DENY
 */
export type AreaLifeDenyReason = 'not_found' | 'role_changed' | 'no_perm' | 'not_scope' | 'review' | 'review_request' | 'is_off' | 'is_deleted' | 'not_off' | 'not_deleted' | 'has_history' | 'needs_clone' | 'expired' | 'not_expired' | 'name_taken_restore' | 'name_taken_revive' | 'name_taken_move' | 'name_taken_clone' | 'why_required' | 'why_too_long' | 'name_required' | 'name_too_long' | 'confirm_required' | 'no_target' | 'same_system' | 'target_inactive' | 'no_admin' | 'not_modeler' | 'admin_direct' | 'system_off' | 'system_deleted';

export type AreaLifeResult = {
    areaId: string;
    /**
     * domain areaLifeDone
     */
    message: string;
    name: string;
    purgeDate: string | null;
    rev: number | null;
    state: 'live' | 'off' | 'deleted' | 'gone';
};

/**
 * @neodb/domain AREA_LIFE_STATES — live 사용 · off 사용 중지(보관함) · deleted 삭제(30일 보관). 영구 삭제하면 행이 없다(응답 state gone)
 */
export type AreaLifeState = 'live' | 'off' | 'deleted';

export type AreaMoveBody = {
    target: string;
};

export type AreaMovePreview = {
    areaId: string;
    cloneWhy: '확정본' | '결재 이력' | null;
    deny: AreaLifeDeny | null;
    mode: 'move' | 'clone';
    name: string;
    noModeler: boolean;
    /**
     * 옮기기만 — 들어오는 참조: 이 영역을 참조하는 원래 시스템 영역 이름(끊김). 복제는 빈 목록
     */
    refsIn: Array<string>;
    refsKeep: number;
    refsLost: number;
    /**
     * 옮기기만 — 나가는 참조 중 끊길 것: 이 영역이 참조하던, 원래 시스템에 남는 영역 이름(대상에 복제본 없음). 복제는 빈 목록
     */
    refsOut: Array<string>;
    /**
     * 옮기기만 — 나가는 참조 중 대상 시스템의 복제본(copied_from · 사용 중)으로 다시 이을 영역 이름. 복제는 빈 목록
     */
    refsRelink: Array<string>;
    rev: number;
    target: string | null;
    targets: Array<{
        code: string;
        dbms: string;
        name: string;
    }>;
    /**
     * 변환 불가 타입 ‘엔터티.속성 타입’ — 경고 자료(막지 않음 · deny에 넣지 않음 — TP6101-06). 실행은 그 타입을 그대로 둔 채 옮긴다
     */
    typeBlocked: Array<string>;
    typeChanges: number;
};

export type AreaMoveResult = {
    areaId: string;
    converted: number;
    message: string;
    /**
     * 대상 복제본으로 다시 이은 나가는 참조 수
     */
    relinked: number;
    target: string;
    /**
     * 지운 업무 담당자 영역 할당(user_areas) 수 — 0보다 크면 감사 unassign 한 건(FB-7 · F7-04)
     */
    unassigned: number;
};

export type AreaPage = {
    items: Array<Area>;
    nextCursor: string | null;
};

export type AreaPurgeBody = {
    confirm: boolean;
};

export type AreaPurgeExpiredResult = {
    count: number;
    purged: Array<AreaPurgedItem>;
};

export type AreaPurgedItem = {
    areaId: string;
    name: string;
    systemCode: string;
};

export type AreaRef = {
    areaId: string;
    name: string;
};

export type AreaRequestBody = {
    /**
     * 필수 — 다듬은 뒤 1 ~ 1000자
     */
    why: string;
};

export type AreaRequestResult = {
    kind: 'off' | 'delete';
    message: string;
    to: number;
};

export type AreaUpdate = {
    description?: string;
    name?: string;
    owner?: string | null;
};

/**
 * 영역 이력(목업 areaUse) — confirmed 확정본 · docs 모델 확정 결재 문서 수 · review 결재 중 · refBy 참조하는 다른 영역 이름(보관이면 ‘(보관)’) · ents 실체 엔터티 수
 */
export type AreaUse = {
    confirmed: boolean;
    docs: number;
    ents: number;
    refBy: Array<string>;
    review: boolean;
};

/**
 * 감사 로그 한 쪽. scope(보는 사람의 감사 조회 범위)는 iam-me 조각 AuditViewScope가 x-adds-to로 더한다(T-P4-202 · F-003)
 */
export type AuditEventPage = {
    counts: {
        /**
         * 기간 안 전체(보는 사람 범위 안)
         */
        inPeriod: number;
        /**
         * 기간 안에서 종류 · 검색까지 맞은 수
         */
        matched: number;
        /**
         * 기간보다 오래된 기록 수 — 전체 기간이면 0
         */
        older: number;
    };
    items: Array<AuditListItem>;
    /**
     * 다음 페이지 커서 — 마지막 페이지면 null
     */
    nextCursor: string | null;
    scope?: AuditViewScope;
};

/**
 * F-1421 계약 자리 — 422 AUDIT_EXPORT_TOO_MANY의 detail(@neodb/domain AuditExportTooManyDetail): 맞은 행 수 · 한 번 상한(AUDIT_EXPORT_MAX) · 나눌 수(auditExportParts). 화면(T-P6-401)은 안내 문구 + [n번째 받기]
 */
export type AuditExportTooManyDetail = {
    max: number;
    parts: number;
    total: number;
};

export type AuditListItem = {
    /**
     * 내용(동작)
     */
    act: string;
    actor: {
        id: string | null;
        /**
         * 당시 이름
         */
        name: string | null;
    };
    /**
     * UTC · 마이크로초까지
     */
    at: string;
    /**
     * 관리 / 업무 구분
     */
    category: 'admin' | 'work';
    /**
     * 바뀐 칸 이름(전후 값은 목록에 넣지 않는다)
     */
    changed: Array<string>;
    /**
     * 결재 기록이면 그 문서(대상 끝 ‘(신청번호)’에 맞는 결재 문서) — 아니면 null. 감리는 범위 안(승인 완료 · 담당 시스템) 문서 기록만 받는다
     */
    doc: {
        /**
         * 신청번호(REQ-…) — 화면 approvals.html?doc= 링크
         */
        id: string;
        /**
         * 문서의 지금 단계
         */
        step: 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';
        type: 'dict' | 'model';
    } | null;
    /**
     * 문서를 승인 완료로 끝낸 결정이고 문서가 지금도 완료 — 화면 꼬리 ‘ · 확정본’(모델) · ‘ · 사전 반영’(사전) (BH-audit-005)
     */
    docCompletes: boolean;
    /**
     * 대리였다면 원 담당자 ID
     */
    for: string | null;
    id: string;
    ip: string | null;
    /**
     * 종류(목업 칩) — 대응 없는 동작은 null(전체에서만)
     */
    kind: 'self' | 'purge' | 'appr' | 'role' | 'set' | 'dict' | 'model' | null;
    /**
     * 이 행이 드는 종류 칩 전부(첫 값 = kind, 대응 없으면 빈 배열) — 결재 이력은 결재 · 자기 승인 · 모델 확정(모델 문서 최종 단계 · 확정) · 사전 반영(사전 문서를 승인 완료로 끝낸 승인)에 함께 든다. 종류 질의(kind)도 같은 규칙
     */
    kinds: Array<'self' | 'purge' | 'appr' | 'role' | 'set' | 'dict' | 'model'>;
    /**
     * 영구 삭제 행이면 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 자료(BH-audit-008), 아니면 null
     */
    purge: {
        /**
         * 근거 신청번호 — 없거나 보는 사람 범위 밖(감리: 승인 완료 · 담당 시스템 아님)이면 null
         */
        docId: string | null;
        /**
         * 지운 사전 항목 종류
         */
        itemKind: 'word' | 'domain' | 'term' | 'entity-term' | 'code' | null;
        /**
         * 종류 이름(단어 · 도메인 · 용어 · 엔터티 용어 · 코드)
         */
        itemKindName: string | null;
    } | null;
    result: 'ok' | 'denied' | 'failed';
    /**
     * 보안 속성 직접 지정 · 도메인으로 되돌림 행이면 이전 → 새 보안 값(null = 도메인 상속), 그 밖의 행은 null — 다른 행의 전후 값은 싣지 않는다
     */
    sec: {
        /**
         * 보안 직접 지정 값 — null이면 도메인 상속
         */
        after: {
            /**
             * 법정 근거
             */
            basis: string | null;
            /**
             * 암호화(two 양방향 · one 일방향) — null이면 도메인 값
             */
            enc: 'two' | 'one' | null;
            /**
             * 개인정보 구분 — null이면 도메인 값
             */
            kind: 'general' | 'unique' | 'sensitive' | null;
            /**
             * 사유
             */
            why: string;
        } | null;
        /**
         * 보안 직접 지정 값 — null이면 도메인 상속
         */
        before: {
            /**
             * 법정 근거
             */
            basis: string | null;
            /**
             * 암호화(two 양방향 · one 일방향) — null이면 도메인 값
             */
            enc: 'two' | 'one' | null;
            /**
             * 개인정보 구분 — null이면 도메인 값
             */
            kind: 'general' | 'unique' | 'sensitive' | null;
            /**
             * 사유
             */
            why: string;
        } | null;
    } | null;
    sysCode: string | null;
    target: string;
    /**
     * 사유
     */
    why: string;
};

/**
 * 감사 목록 응답에 더하는 칸 scope(T-P4-201 · F-003 — 감리 보기 띠 · 내보내기 범위 표기, T-P4-206). 판정 = rules auditScopeOf(all = 감리 역할을 빼도 audit.view, auditor = 감리 역할로만), 질의 = rules auditScopeFilter(감리: 기관 관리 기록 kind admin 제외 · 담당 밖 sys_code 제외(기관 전체 null은 보임) · 문서 기록은 승인 완료(done) 문서만 — 반려 · 회수 · 진행 중 제외, D-144 ⑤ · 그 밖은 내려받기 · 공표 · 사전 반영 · 영구 삭제). 권한 없음(none)은 403. systems = 감리의 조회 범위(시스템 코드, 기관 전체면 null), all이면 null
 */
export type AuditViewScope = {
    kind: 'all' | 'auditor';
    systems: Array<string> | null;
};

export type AuthOptions = {
    mode: 'local' | 'both' | 'sso';
    protocol: 'saml' | 'oidc' | null;
    /**
     * 버튼 옆 글자(목업 67줄)
     */
    protocolLabel: 'SAML 2.0' | 'OIDC' | null;
};

export type AuthPolicy = {
    breakGlassNets: Array<string>;
    idleMin: number;
    lockFails: number;
    lockMin: number;
    mode: 'local' | 'both' | 'sso';
    pwDays: number;
    pwMin: number;
    /**
     * 저장 전 0
     */
    rev: number;
    sso: {
        /**
         * SAML IdP 서명 인증서 — 참조만
         */
        certRef: string | null;
        clientId: string | null;
        /**
         * OIDC 클라이언트 비밀값 — 참조만
         */
        clientSecretRef: string | null;
        /**
         * IdP 주소(https) — SAML SSO 엔드포인트 · OIDC 발급자 탐색 기준. 앞뒤 공백을 다듬지 않고 거절 · 스킴은 소문자 https:// 만(대문자 · 섞임 = 400 VALIDATION_FORMAT — DB 제약 auth_policy_url_ck와 같은 규칙, TP4301-R13). domain parseAuthPolicy가 원본을 검사, 저장 값 = 원문(접속할 때만 정규화, D-140)
         */
        entryUrl: string;
        /**
         * 첫 로그인 때 계정을 찾는 클레임(값 = 로그인 ID). email · upn 금지(domain SSO_FORBIDDEN_ID_CLAIMS)
         */
        idClaim: string | null;
        /**
         * IdP 발급자(SAML IdP entityID · OIDC iss) — 계정 연결 키의 앞부분. 식별자라 정규화 · 다듬기 없이 원본 그대로 저장 · 비교(domain ssoIssuerOk 검사만, rules ssoIssuerMatches 글자 그대로 비교). OIDC는 https 주소, 비우면 IdP 주소 원본
         */
        issuer: string | null;
        protocol: 'saml' | 'oidc';
        /**
         * 우리 쪽 SP entityID(SAML Audience)
         */
        spEntityId: string | null;
    } | null;
    updatedAt: string | null;
    updatedBy: string | null;
    warnMin: number;
};

export type AuthPolicyBody = {
    /**
     * 비상 로그인 허용 접속 경로(IPv4 · CIDR). 비우면 제한 없음(설계 §13.6 접속 경로 제한 — 목업에 칸 없음, 설치 때 정함)
     */
    breakGlassNets?: Array<string>;
    /**
     * ID만 · 겸용(+ SSO 선택) · SSO만(관리자 비상 로그인 허용) — domain AUTH_MODE_LABEL
     */
    mode: 'local' | 'both' | 'sso';
    sso: {
        /**
         * SAML IdP 서명 인증서 — 참조만
         */
        certRef?: string | null;
        clientId?: string | null;
        /**
         * OIDC 클라이언트 비밀값 — 참조만
         */
        clientSecretRef?: string | null;
        /**
         * IdP 주소(https) — SAML SSO 엔드포인트 · OIDC 발급자 탐색 기준. 앞뒤 공백을 다듬지 않고 거절 · 스킴은 소문자 https:// 만(대문자 · 섞임 = 400 VALIDATION_FORMAT — DB 제약 auth_policy_url_ck와 같은 규칙, TP4301-R13). domain parseAuthPolicy가 원본을 검사, 저장 값 = 원문(접속할 때만 정규화, D-140)
         */
        entryUrl: string;
        /**
         * 첫 로그인 때 계정을 찾는 클레임(값 = 로그인 ID). email · upn 금지(domain SSO_FORBIDDEN_ID_CLAIMS)
         */
        idClaim?: string | null;
        /**
         * IdP 발급자(SAML IdP entityID · OIDC iss) — 계정 연결 키의 앞부분. 식별자라 정규화 · 다듬기 없이 원본 그대로 저장 · 비교(domain ssoIssuerOk 검사만, rules ssoIssuerMatches 글자 그대로 비교). OIDC는 https 주소, 비우면 IdP 주소 원본
         */
        issuer?: string | null;
        protocol: 'saml' | 'oidc';
        /**
         * 우리 쪽 SP entityID(SAML Audience)
         */
        spEntityId?: string | null;
    } | null;
};

export type BreakGlassBody = {
    id: string;
    password: string;
    /**
     * 비상 로그인 사유(필수 — 앞뒤 공백 뺀 뒤 1 ~ 200자)
     */
    why: string;
};

export type BreakGlassResult = {
    ok: true;
    /**
     * 새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님
     */
    pwChangeReason: 'temp' | 'expired' | null;
    pwChangeRequired: boolean;
};

export type CandConflict = CandStateConflict | CandStaleConflict | SessionActorMismatchError;

export type CandGuideRequest = {
    itemId: string;
    why: string;
};

/**
 * 단어 · 용어
 */
export type CandKind = 'word' | 'term';

export type CandLinkRequest = {
    docId: string;
    itemKey: string;
};

/**
 * areaId가 null이면 열 수 없는 위치(조회 범위 밖 · 지워진 영역) — 그때 areaName · systemName · ver · entId · attrId도 null이고 이름(entName · attrName)만 온다(D-109 3 · rules candPlaceView)
 */
export type CandPlace = {
    areaId: string | null;
    areaName: string | null;
    at: string;
    attrId: string | null;
    attrName: string | null;
    by: Person;
    entId: string | null;
    entName: string;
    systemName: string | null;
    ver: number | null;
};

export type CandPlaceHere = {
    attrId: string | null;
    attrName: string | null;
    entId: string;
    entName: string;
    ver: number;
};

/**
 * 속성 없이 엔터티만이면 attrId · attrName 둘 다 null
 */
export type CandPlaceInput = {
    areaId: string;
    attrId?: string | null;
    attrName?: string | null;
    entId: string;
    entName: string;
    ver: number;
};

export type CandRegisterConflict = IdempotencyKeyConflict | SessionActorMismatchError;

export type CandRegisterItem = {
    abbr?: string;
    kind: CandKind;
    name: string;
    places?: Array<CandPlaceInput>;
    why?: string;
};

export type CandRegisterRequest = {
    items: Array<CandRegisterItem>;
};

export type CandRegistered = {
    /**
     * 요청 순서
     */
    items: Array<{
        /**
         * 새로 더한 발생 위치 수
         */
        added: number;
        candidate: Candidate;
        /**
         * 새 후보인가
         */
        created: boolean;
        /**
         * 닫힌 후보를 다시 열었나
         */
        reopened: boolean;
    }>;
};

export type CandRejectRequest = {
    why: string;
};

/**
 * 지금 rev
 */
export type CandStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        rev: number;
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type CandStandard = {
    abbr: string;
    id: string;
    kind: 'word' | 'term' | 'entity-term';
    name: string;
    src: 'common' | 'org';
};

/**
 * 대기 · 신청 전환 · 등록 완료 · 반려 · 기존 표준어 안내
 */
export type CandState = 'open' | 'converting' | 'done' | 'rejected' | 'guided';

/**
 * state = 그사이 처리됨 · doc = 이을 수 없는 신청 · standard = 안내할 표준이 사용 중이 아님
 */
export type CandStateConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        reason: 'state' | 'doc' | 'standard';
        state: CandState;
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type Candidate = {
    /**
     * 제안 약어(없으면 빈 문자열)
     */
    abbr: string;
    createdAt: string;
    /**
     * 최초 요청자
     */
    createdBy: Person;
    /**
     * 전환 · 연결한 신청(없으면 null). 반려 · 회수된 신청이면 state는 다시 open이고 번호는 남는다
     */
    doc: {
        /**
         * 신청번호 — 볼 수 없는 문서면 null(진행 중 문서의 번호를 드러내지 않는다 — 설계 §13.2)
         */
        id: string | null;
        /**
         * 열람할 수 있는가(false면 링크하지 않는다)
         */
        visible: boolean;
    } | null;
    /**
     * (area를 준 목록에만) 그 업무 영역의 발생 위치 — 모델 화면의 단어 승인 대기 띠 · 후보 승인 알림(BH-model-017 · 125 · 126)
     */
    here?: Array<CandPlaceHere>;
    id: string;
    kind: CandKind;
    mine: boolean;
    name: string;
    /**
     * 발생 위치 수(전체)
     */
    placeCount: number;
    /**
     * 낙관적 잠금 — 처리 요청의 If-Match
     */
    rev: number;
    /**
     * 유사 표준어 하나(@neodb/rules similarStandard)
     */
    similar: CandStandard | null;
    state: CandState;
};

export type CandidateDecided = {
    candidate: CandidateDetail;
    /**
     * 알림을 받을 요청자 수(토스트 ‘요청자 n명에게 알림’)
     */
    notified: number;
};

export type CandidateDetail = {
    /**
     * 제안 약어(없으면 빈 문자열)
     */
    abbr: string;
    /**
     * DA가 닫은 처리
     */
    closed: {
        at: string;
        by: Person;
        standard: CandStandard | null;
        state: 'rejected' | 'guided';
        why: string;
    } | null;
    createdAt: string;
    /**
     * 최초 요청자
     */
    createdBy: Person;
    /**
     * 전환 · 연결한 신청(없으면 null). 반려 · 회수된 신청이면 state는 다시 open이고 번호는 남는다
     */
    doc: {
        /**
         * 신청번호 — 볼 수 없는 문서면 null(진행 중 문서의 번호를 드러내지 않는다 — 설계 §13.2)
         */
        id: string | null;
        /**
         * 열람할 수 있는가(false면 링크하지 않는다)
         */
        visible: boolean;
    } | null;
    id: string;
    kind: CandKind;
    name: string;
    /**
     * 같은 이름을 추가하는 다른 진행 중 신청 — 배너 · [연결]. 없거나 호출자가 볼 수 없는 신청이면 null(docId · itemKey를 싣지 않는다)
     */
    openRequest: {
        docId: string;
        itemKey: string;
    } | null;
    /**
     * 발생 위치 수(전체)
     */
    placeCount: number;
    places: Array<CandPlace>;
    /**
     * 최초 요청자 먼저 — 처리 알림을 받는 사람
     */
    requesters: Array<Person>;
    /**
     * 낙관적 잠금 — 처리 요청의 If-Match
     */
    rev: number;
    /**
     * 유사 표준어 하나(@neodb/rules similarStandard)
     */
    similar: CandStandard | null;
    state: CandState;
    /**
     * 등록 사유
     */
    why: string;
};

/**
 * 후보 목록 행에 더하는 칸(F-1531) — 부른 사람이 그 후보를 등록했거나(createdBy) 발생 위치(places) 하나 이상을 남겼으면 true. 홈 ‘내 후보’가 상세를 하나씩 부르지 않게 목록 질의에서 함께 계산한다(EXISTS — 상세 places와 같은 기준)
 */
export type CandidateMine = {
    mine: boolean;
};

export type CandidatePage = {
    counts: {
        all: number;
        converting: number;
        done: number;
        guided: number;
        open: number;
        rejected: number;
    };
    items: Array<Candidate>;
    nextCursor: string | null;
    /**
     * state 조건까지 적용한 수
     */
    total: number;
};

/**
 * 참조자 후보 한 명 — 최소 칸만(이메일 · 상태 · 소속 · 전화 · 담당 시스템은 싣지 않는다)
 */
export type CcCandidate = {
    id: string;
    name: string;
    roles: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
};

/**
 * @neodb/domain CcCandidateList — items = 그 영역 시스템 담당 사용자 중 후보(이름순 · 최대 500), defaultIds = 기본 참조자(그 안의 나를 뺀 기관 담당자 한 명 · 없으면 빈 배열 → 화면 ‘없음’)
 */
export type CcCandidateList = {
    defaultIds: Array<string>;
    items: Array<CcCandidate>;
};

export type ChangePasswordRequest = {
    current: string;
    next: string;
};

export type CheckpointChangeUser = {
    id: string;
    /**
     * 지운 사용자 = null
     */
    name: string | null;
};

/**
 * `<seq>-<kind>`(@neodb/domain checkpointIdOf)
 */
export type CheckpointId = string;

export type CheckpointItemChange = {
    /**
     * item_changes.item_key(model-doc 안정 id)
     */
    itemKey: string;
    /**
     * 마지막 변경 갱신(ydoc_updates.at)
     */
    lastAt: string;
    lastSeq: number;
    /**
     * 그 시점 뒤 그 항목을 바꾼 사람(collab 보정 = user_id null은 빼고, 처음 바꾼 순서)
     */
    users: Array<CheckpointChangeUser>;
};

/**
 * @neodb/domain MODEL_CHECKPOINT_LISTED — periodic · submit은 목록에 없다
 */
export type CheckpointListedKind = 'before_import' | 'before_bulk' | 'before_restore' | 'daily_first' | 'manual';

/**
 * @neodb/domain CheckpointRestoreBody
 */
export type CheckpointRestoreBody = {
    /**
     * 비교할 때 본 작업본 순번 — 그 뒤 남이 바꾼 항목이 keys와 겹치면 409 RESTORE_PLAN_CHANGED
     */
    baseSeq: number;
    /**
     * 406kc 비교 행 키(형식은 406kc checkpointDiff). 하한은 모드별이라 스키마는 0 — all은 keys를 무시하고 빈 목록 허용, pick은 빈 목록이면 400 VALIDATION_REQUIRED_SELECT(서버 판정 = @neodb/domain checkCheckpointRestoreBody). 상한 20000(CHECKPOINT_RESTORE_MAX_KEYS)은 두 모드 모두
     */
    keys: Array<string>;
    /**
     * pick = 선택 되돌리기(기본) · all = 전체 되돌리기(화면이 두 번 확인)
     */
    mode: 'pick' | 'all';
};

/**
 * 409 — 저장본 바뀜(다시 비교) · 멱등 키 충돌 · 상태(결재 중 LOCK_HELD · 확정본 CONFLICT_STATE · 고정 중 CONFLICT_FROZEN) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)
 */
export type CheckpointRestoreConflict = RestorePlanChangedError | IdempotencyKeyConflict | RestoreStateConflict | SessionActorMismatchError;

/**
 * @neodb/domain CheckpointRestoreResult
 */
export type CheckpointRestoreResult = {
    /**
     * 바뀐 항목 수
     */
    applied: number;
    changeBatchId: string;
    /**
     * true = 이번 요청이 새로 쓰지 않고 change_batches.request_key로 이미 커밋된 묶음을 DB에서 찾아 돌려줌(collab 묶음 RPC 결과 불명 · 재시도 뒤 복구). 같은 Idempotency-Key 재요청을 공용 멱등 인터셉터가 처리하면 첫 응답 본문 그대로라 이 값도 첫 응답과 같다(보통 false)
     */
    replayed: boolean;
    seqFrom: number;
    seqTo: number;
};

/**
 * @neodb/domain CheckpointStats — 지운 항목 제외(liveItems)
 */
export type CheckpointStats = {
    attrs: number;
    entities: number;
    relations: number;
};

/**
 * 분류의 네 칸(@neodb/domain ClassFields)
 */
export type ClassFields = {
    description: string;
    /**
     * 연결 형식단어
     */
    fw: string;
    groupId: string;
    name: string;
};

/**
 * 바뀐 칸만(하나 이상)
 */
export type ClassFieldsChanged = {
    description?: string;
    fw?: string;
    groupId?: string;
    name?: string;
};

/**
 * [버리고 이동](model.discard_leave) — 대상(업무 영역 · 버전) + 건수 · 보관 못 한 이유. 감사 글은 서버가 만든다(clientAuditRow)
 */
export type ClientAuditDiscardLeave = {
    /**
     * 업무 영역
     */
    areaId: string;
    /**
     * @neodb/domain CLIENT_AUDIT_EVENTS 키
     */
    event: 'model.discard_leave';
    /**
     * 서버 저장 · 브라우저 보관을 못 한 이유(빈 값 · 없음 = ‘서버 미저장’)
     */
    keepWhy?: string;
    /**
     * 버린 편집 건수(0이면 1건으로 적는다 — 목업 Math.max(unsaved, 1))
     */
    unsaved: number;
    /**
     * 편집하던 모델 버전
     */
    ver: number;
};

/**
 * 화면에서 바로 만든 ERD 그림 내보내기(model.erd_export) — 대상(업무 영역 · 버전) + 범위 · 형식 · 보기. 파일 이름은 서버가 만든다(erdImageFileName)
 */
export type ClientAuditErdExport = {
    /**
     * 업무 영역
     */
    areaId: string;
    /**
     * @neodb/domain CLIENT_AUDIT_EVENTS 키
     */
    event: 'model.erd_export';
    /**
     * @neodb/domain ERD_IMAGE_FORMATS
     */
    format: 'png' | 'svg' | 'pdf';
    /**
     * @neodb/domain ERD_IMAGE_MODES — 논리 · 물리 · 논리·물리 통합 보기
     */
    mode: 'logical' | 'physical' | 'all';
    /**
     * @neodb/domain ERD_IMAGE_SCOPES — 보이는 영역 · 전체
     */
    scope: 'view' | 'area';
    /**
     * 보고 있던 모델 버전
     */
    ver: number;
};

/**
 * 클라이언트 사건 — event가 사건 이름(@neodb/domain CLIENT_AUDIT_EVENTS 키). 감사 글은 서버가 만든다(clientAuditRow)
 */
export type ClientAuditEvent = ClientAuditDiscardLeave | ClientAuditErdExport | ClientAuditTemplateDownload;

/**
 * 가져오기 양식 내려받기(import.template_download) — 대상 시스템. 감사 글 · 파일 이름은 서버가 만든다(clientAuditRow)
 */
export type ClientAuditTemplateDownload = {
    /**
     * @neodb/domain CLIENT_AUDIT_EVENTS 키
     */
    event: 'import.template_download';
    /**
     * 시스템 코드
     */
    system: string;
};

export type CodeGroup = {
    /**
     * 영문 코드명
     */
    abbr: string;
    /**
     * 코드의 도메인 — 자체 규격 코드는 null(컬럼 도메인과 견주지 않는다)
     */
    domain: {
        id: string;
        name: string;
    } | null;
    /**
     * 코드 id — 모델 속성의 codeId 칸에 그대로 둔다
     */
    id: string;
    /**
     * domain 같은 도메인 · term 용어에 연결된 코드 · other 나머지
     */
    match: 'domain' | 'term' | 'other';
    name: string;
    scope: 'common' | 'system';
    src: 'common' | 'org';
    targetSystem: string | null;
    /**
     * 사용 중인 코드값 수
     */
    valueCount: number;
};

export type CodeGroupList = {
    items: Array<CodeGroup>;
};

/**
 * 반영 작업(domain COMMON_APPLY_STATES)
 */
export type CommonApply = {
    at: string | null;
    /**
     * 반영한 행 수(진행률)
     */
    done: number;
    error: string | null;
    state: 'none' | 'queued' | 'running' | 'failed' | 'done';
};

export type CommonBatch = {
    apply: CommonApply;
    baseRound: number | null;
    baseVer: string | null;
    by: string;
    byName: string;
    /**
     * warn은 저장한 집계 + 보는 사람의 범위에서 쓰이는 폐기 행(rules commonCountsSeen)
     */
    counts: CommonCounts | null;
    createdAt: string;
    doc: CommonDocRef | null;
    errorCode: string | null;
    errorMsg: string | null;
    expiresAt: string | null;
    fileName: string;
    id: string;
    mine: boolean;
    no: string;
    /**
     * 선택 칸(T-P3-052 · F-1223) — 이 묶음의 신청이 결재 · 반영 중인가. 문서를 볼 수 없는 사람(doc null)에게도 알린다 — 번호는 싣지 않는다. true인 묶음이 있으면 새로 올리거나 신청할 수 없다
     */
    open?: boolean;
    picked: number;
    rev: number;
    /**
     * 신청한 제정차수
     */
    round: number | null;
    rowsDone: number;
    rowsTotal: number;
    /**
     * 비교한 뒤 사전이나 판이 바뀜 — 다시 올려야 신청할 수 있다
     */
    stale: boolean;
    status: 'reading' | 'ready' | 'failed' | 'submitted' | 'discarded';
    submittedAt: string | null;
    ver: string;
};

export type CommonBatchPage = {
    items: Array<CommonBatch>;
    nextCursor: string | null;
};

export type CommonBatchUpload = {
    /**
     * .xlsx, 20971520바이트 이하
     */
    file: Blob | File;
    ver: EditionVer;
};

/**
 * 신규 · 변경(다시 사용 포함) · 폐기(사용 중지)
 */
export type CommonChange = 'add' | 'change' | 'retire';

/**
 * 공통 행정표준코드 목록 머리 집계(@neodb/domain CommonCodeSummary · @neodb/rules commonCodeSummary — 호출자의 열람 범위를 적용한 전체 기준, 검색 조건과 무관)
 */
export type CommonCodeSummary = {
    /**
     * 공통 행정표준코드 수
     */
    codes: number;
    /**
     * 원문 전체 코드 수(원문 칩 ‘원문 전체’)
     */
    full: number;
    /**
     * 연결 용어 수 합
     */
    linkedTerms: number;
    /**
     * 소관기관별 건수 — 기관 이름 가나다 순, 표기 없음(org null — 질의 org ‘-’)은 맨 끝
     */
    orgs: Array<{
        count: number;
        org: string | null;
    }>;
    /**
     * 원문 일부 코드 수(원문 칩 ‘원문 일부’)
     */
    partial: number;
};

/**
 * domain CommonCounts
 */
export type CommonCounts = {
    add: number;
    block: number;
    change: number;
    code: number;
    domain: number;
    newDomain: number;
    newTerm: number;
    newWord: number;
    retire: number;
    /**
     * 값까지 같은 기관 항목이 있어 뺀 신규
     */
    satisfied: number;
    term: number;
    warn: number;
    word: number;
};

export type CommonDocRef = {
    id: string;
    n: number;
    step: 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';
    title: string;
};

export type CommonEdition = {
    baseDate: string;
    codes: number;
    /**
     * 지금 쓰는 판
     */
    current: boolean;
    /**
     * 이 판을 반영한 결재 문서(T-P3-601) — 처음 적재한 판 · 볼 수 없는 문서는 null
     */
    docId?: string | null;
    domains: number;
    entityTerms: number;
    loadedAt: string;
    /**
     * 제정차수(8 = ‘8차(2025.11)’)
     */
    round: number;
    /**
     * 원본 SHA-256
     */
    sourceHash: string;
    terms: number;
    /**
     * 판 — 예 2025.11
     */
    ver: string;
    words: number;
};

export type CommonEditionList = {
    items: Array<CommonEdition>;
};

/**
 * 바뀐 칸의 전후
 */
export type CommonFields = {
    [key: string]: {
        after: unknown;
        before: unknown;
    };
};

export type CommonIssue = {
    /**
     * domain COMMON_ISSUES(① ~ ⑤)
     */
    code: 'same_name' | 'same_abbr' | 'same_words' | 'retired_used' | 'domain_used';
    items: Array<{
        abbr: string;
        domain: string | null;
        id: string;
        name: string;
    }>;
    level: 'block' | 'warn';
    n: number;
    /**
     * 모델 사용 수 — 보는 사람의 범위로 다시 센 값
     */
    uses?: number;
};

export type CommonKind = 'word' | 'domain' | 'term' | 'code';

export type CommonPickRequest = unknown & {
    /**
     * 보이는 행 모두 — 구분 · 종류 칩
     */
    all?: {
        change?: CommonChange;
        kind?: CommonKind;
    };
    keys?: Array<string>;
    picked: boolean;
};

export type CommonRow = {
    abbr: string;
    change: CommonChange;
    fields: CommonFields;
    issues: Array<CommonIssue>;
    itemId: string | null;
    itemVer: number | null;
    key: string;
    kind: CommonKind;
    /**
     * 폐기 표시 없이 원본에서 빠진 항목 — 처음에 고르지 않는다
     */
    missing: boolean;
    n: number;
    name: string;
    picked: boolean;
    supplement: boolean;
    /**
     * 모델에서 쓰는 곳
     */
    uses: number;
    usesPartial: boolean;
    /**
     * 새 판의 값(domain COMMON_VALUE_KEYS). 코드는 values = 코드값 목록
     */
    values: {
        [key: string]: unknown;
    };
};

export type CommonRowPage = {
    items: Array<CommonRow>;
    nextCursor: string | null;
};

export type CommonSubmitRequest = {
    /**
     * 제정 차수 — 지금 차수보다 커야 한다(rules commonRoundProblem)
     */
    round: number;
    why: string;
};

export type CommonSubmitted = {
    docId: string;
    n: number;
    title: string;
};

export type CommonSupplementRequest = {
    values: Array<{
        meaning: string;
        parentValue?: string | null;
        sort?: number;
        status?: 'active' | 'retired';
        value: string;
    }>;
};

export type Compliance = {
    bad: number;
    basis: DdlBasis;
    /**
     * 선택 칸(F-439 · ST-R08) — 엔터티별 대상 · 미준수 수 + 위반 바로가기. 엔터티 이름 순
     */
    entities?: Array<ComplianceEntity>;
    ex: number;
    gone: number;
    na: number;
    /**
     * 끈 규칙 수(미적용 규칙 n개)
     */
    off: number;
    /**
     * floor(준수 / 분모 × 100) — 분모 0이면 null(미산정)
     */
    rate: number | null;
    req: number;
    rule: number;
    tot: number;
};

/**
 * 엔터티별 준수 — 전체 Compliance와 같은 규칙(@neodb/rules complianceOf)을 그 엔터티 속성에만
 */
export type ComplianceEntity = {
    /**
     * 미준수 속성 수
     */
    bad: number;
    entityId: string;
    /**
     * 논리명
     */
    name: string;
    /**
     * 물리명 — 없으면 null
     */
    phys?: string | null;
    /**
     * 대상(분모에 드는) 속성 수
     */
    tot: number;
    /**
     * 미준수 속성 바로가기(bad개)
     */
    violations: Array<ComplianceViolationLink>;
};

/**
 * 위반 바로가기 — 모델 화면의 그 속성으로(?focus=)
 */
export type ComplianceViolationLink = {
    attrId: string;
    entityId: string;
};

export type CreateUserRequest = {
    /**
     * 할당 업무 영역 id — 업무 담당자 역할에만(아니면 400 field areas) · 담당 시스템 안 영역만(400) · 없거나 삭제된 영역 400. 넓히면 기관 담당자 확인 필요(409 needs_owner_confirm, detail.areas — D-017 임시 동작, 일부만 저장하지 않음), 줄이기 · 비우기는 바로 적용되고 그 사람의 열린 세션이 끝난다. 업무 담당자 역할을 빼면 할당도 비운다
     */
    areas?: Array<string>;
    company: string;
    /**
     * 영문 소문자로 시작 · 소문자 · 숫자 · . _ - · 4~20자(대문자는 소문자로 바꿔 저장) · 중복 · 삭제된 계정의 ID 불가
     */
    id: string;
    kind?: 'in' | 'out' | 'aud';
    /**
     * 다른 사용자와 겹치지 않는 이메일(대소문자 무시)
     */
    mail: string;
    name: string;
    org: string;
    /**
     * 010-1234-5678 · 02-123-4567 형식
     */
    phone: string;
    /**
     * 계정 사업 — 끝나지 않은 사업만(없음 400 field projectId · 끝남 409 CONFLICT_STATE project_ended — 수정에서 지금 사업을 그대로 보내면 통과) · null = 연결 풂. 사업 기간 연장 · 종료가 이 칸으로 계정을 찾는다
     */
    projectId?: string | null;
    riskyWhy?: string;
    /**
     * 하나 이상 — 비우려면 viewOnly: true. 높은 역할(업무 담당자 · DA · 기관 담당자 · Admin · 감리)은 지금 409(Q-6), 기관 담당자가 0명일 때 첫 기관 담당자만 바로
     */
    roles?: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
    /**
     * 담당 시스템 코드 또는 ["전체"]
     */
    systems: Array<string>;
    /**
     * 사용 기한 — 외주 · 감리는 필수
     */
    until?: string | null;
    /**
     * [조회만] — 역할 없이 보기만
     */
    viewOnly?: boolean;
    /**
     * 조회 범위 — 소속 기본값과 다르면 예외(사유 필수)
     */
    viewScope?: 'org' | 'sys' | null;
    viewWhy?: string | null;
};

export type DataType = {
    ab: string;
    arg: TypeArg;
    at: string;
    /**
     * 등록자 이름
     */
    by: string;
    dbms: Dbms | null;
    description: string;
    kind: TypeKind;
    /**
     * 새 축약명으로 옮겼으면 그 축약명
     */
    movedTo: string | null;
    name: string;
    phys: TypePhys;
    rev: number;
    /**
     * '공통' 또는 시스템 코드
     */
    scope: string;
    /**
     * 시스템 전용이면 그 시스템 이름, 기관 공통이면 null
     */
    scopeName: string | null;
    status: '사용' | '중지';
    usage: TypeUseCount;
    /**
     * 등록 사유
     */
    why: string;
};

/**
 * 보관 원천 — 시스템 목록에 없는 코드(영구 삭제 끝)의 원천. 고르기 글 = domain dbcatArchiveLabel(‘<시스템 이름>(<코드>) · 환경 · 스키마’)
 */
export type DbcatArchivedSource = {
    /**
     * 영구 삭제일(dbcat.sources.archived_at)
     */
    archivedAt: string;
    dbms: DbcatDbms;
    env: DbcatEnv;
    id: string;
    lastSnap: DbcatSnapRef | null;
    schemas: Array<string>;
    snapCount: number;
    /**
     * 영구 삭제 때 남긴 시스템 이름 사본(dbcat.sources.sys_name_snapshot)
     */
    sysName: string;
    systemCode: string;
};

/**
 * 없으면 빈 목록 — 화면 ‘보관된 카탈로그가 없습니다’
 */
export type DbcatArchivedSourceList = {
    items: Array<DbcatArchivedSource>;
};

/**
 * ddl.html ‘DBMS 비교’ 패널(05-c2 §7) — 이 업무 영역을 고른 원천(없으면 dbcatPickSource)의 최신 판과 고른 기준(확정본 · 작업본)으로 비교(이 영역 테이블만). rows = 다른 행 앞 6개. 판이 없으면 snapshotId null(‘수집한 판이 없습니다’)
 */
export type DbcatAreaSummary = {
    /**
     * 요청 기준(없으면 확정본이 있으면 conf, 없으면 work)
     */
    basis: 'conf' | 'work';
    counts: {
        db: number;
        diff: number;
        model: number;
    } | null;
    rate: number | null;
    rows: Array<DbcatMatchRow>;
    snapshotId: string | null;
    sourceId: string | null;
    /**
     * 이 영역의 실제 비교본 — 판이 없거나 확정본 기준에서 확정본이 없어 빠지면 null
     */
    used: DbcatRunRef | null;
};

export type DbcatColumn = {
    c: string;
    cm: string;
    cu: string;
    df: string;
    dt: string;
    i: number | null;
    len: number | null;
    nl: 'Y' | 'N';
    p: number | null;
    pk: boolean;
    s: string;
    sc: number | null;
    t: string;
    typeText: string;
};

/**
 * domain dbcatConform 결과 — rate.org = 전체 사전 기준(공통 + 기관), rate.common = 그중 공통표준. 분모는 둘 다 judged(제외 뺌). 도메인 물리 타입을 못 구하면 dom + nomap(표준 아님)
 */
export type DbcatConform = {
    counts: {
        dom: number;
        ex: number;
        ok: number;
        term: number;
        word: number;
    };
    dictGen: string | null;
    judged: number;
    okCommon: number;
    rate: {
        common: number | null;
        org: number | null;
    };
    rows: Array<DbcatConformRow>;
    rules: DbcatExRules;
    runId: string;
    snapshotId: string;
    sourceId: string;
    tables: Array<{
        n: number;
        ok: number;
        rate: number | null;
        s: string;
        t: string;
    }>;
};

export type DbcatConformRow = {
    c: string;
    cm: string;
    cmHit?: boolean;
    miss?: Array<string>;
    nomap?: boolean;
    s: string;
    st: 'ok' | 'dom' | 'term' | 'word' | 'ex';
    t: string;
    term?: {
        abbr: string;
        dom: string;
        name: string;
        src: 'common' | 'org';
    };
    termType?: string;
    type: string;
    why?: string;
};

export type DbcatCons = {
    c: string;
    dr: string;
    k: string;
    pos: number;
    rc: string;
    rs: string;
    rt: string;
    s: string;
    t: string;
    ty: 'P' | 'U' | 'R' | 'C';
};

export type DbcatCounts = {
    c: number;
    k: number;
    t: number;
};

export type DbcatDbms = 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL';

/**
 * domain dbcatDiff — 비교 키 = 스키마 · 테이블 · 컬럼 원래 철자, 변경은 필드별
 */
export type DbcatDiff = {
    cAdd: Array<string>;
    cChg: Array<{
        fields: Array<'타입' | '길이' | '단위' | '정밀도' | '소수점' | 'NULL'>;
        from: string;
        key: string;
        to: string;
    }>;
    cDel: Array<string>;
    tAdd: Array<string>;
    tDel: Array<string>;
    total: number;
};

/**
 * 환경(화면 글) — 원천 id 꼬리 OP · QA · DV(domain DBCAT_ENV_CODES)
 */
export type DbcatEnv = '운영' | '검증' | '개발';

/**
 * 비교 제외 규칙(05-c2 §4) — 테이블 패턴(* = 아무 글자, YYYYMMDD = 숫자 8자리, 대소문자 무시) · 시스템 컬럼 · 뷰 · 구체화 뷰 제외. domain dbcatExCheck로 다듬은 값
 */
export type DbcatExRules = {
    cols: Array<string>;
    tables: Array<string>;
    views: boolean;
};

/**
 * 다듬기 전 입력 — 서버가 domain dbcatExCheck로 공백 · 대문자 · 중복을 다듬고 글자 규칙을 본다(어긋나면 400 VALIDATION_FORMAT field tables|cols)
 */
export type DbcatExRulesInput = {
    cols: Array<string>;
    tables: Array<string>;
    views: boolean;
};

export type DbcatFileMeta = {
    name: string;
    sha256: string;
    size: number;
};

/**
 * 쓰기 판정(domain dbcatWriteGate 결과) — 화면은 ok=false면 버튼 흐리게 + why, 서버는 forbidden = 403 FORBIDDEN, 그 밖 = 409 DBCAT_WRITE_LOCKED(detail.reason)
 */
export type DbcatGate = {
    ok: boolean;
    reason: 'forbidden' | 'sys_missing' | 'sys_deleted' | 'sys_off' | 'redirect' | 'src_stopped' | null;
    why: string | null;
};

/**
 * DB에만 있는 테이블 후보 한 줄(domain DbcatImportCand · dbcatImportCands)
 */
export type DbcatImportCand = {
    /**
     * 테이블 코멘트(없으면 빈 글)
     */
    cm: string;
    /**
     * 빈 글 = 고를 수 있음. 아니면 흐린 줄 이유 ‘같은 이름이 앞 스키마 X에 있어 그 테이블만 가져옵니다’
     */
    dup: string;
    /**
     * ‘스키마.테이블’(판의 원래 철자) — 가져오기 미리보기 · 실행 tables의 값
     */
    key: string;
    s: string;
    t: string;
    /**
     * 컬럼 수
     */
    total: number;
};

/**
 * 판의 DB에만 있는 테이블 후보(C3 §3-1) — 같은 시스템 모든 업무 영역 기준(가져오기 판정과 같음). 업무 영역 이름 · id는 싣지 않는다
 */
export type DbcatImportCandidates = {
    items: Array<DbcatImportCand>;
    snapshotId: string;
};

export type DbcatImportCounts = {
    add: number;
    /**
     * 관계 없이 속성에 ‘FK 후보’ 표시만 한 FK
     */
    fkOnly: number;
    out: number;
    rels: number;
    skip: number;
};

/**
 * 가져오기 표시 판정(C3 §1 3단) — role=false: dbcat.import 역할 없음 → 고르기 칸 · [모델로 가져오기] 숨김 + 안내(domain DBCAT_IMPORT_WHY.role). role=true · why 있음: 담당 밖 시스템 · 사용 중지 · 최신 판 아님 · 가져올 영역 없음 → 흐리게 + why. role=true · why=null: 가져올 수 있음
 */
export type DbcatImportGate = {
    role: boolean;
    why: string | null;
};

/**
 * domain DbcatImportParent — 테이블 · 관계는 스키마.테이블로 식별(같은 이름이 다른 스키마에 있어도 부모를 잘못 잇지 않게)
 */
export type DbcatImportParent = {
    /**
     * kind entity — 그 영역의 기존 엔터티 id
     */
    id: string | null;
    /**
     * kind table — 함께 가져오는 테이블 ‘스키마.테이블’
     */
    key: string | null;
    kind: 'table' | 'entity';
};

/**
 * 가져오기 계획(저장하지 않음) — 기존 테이블 · 관계는 바꾸지 않고 추가만(RV-R01 DDL 가져오기와 같은 규칙)
 */
export type DbcatImportPlan = {
    areaId: string;
    areaName: string;
    counts: DbcatImportCounts;
    rels: Array<DbcatImportPlanRel>;
    /**
     * 그 버전 저장본 rev — 실행 요청에 그대로
     */
    rev: number;
    /**
     * 계획 서명(domain dbcatImportSig — 원천 · 판 · 시스템 · 영역 · 버전 · rev · 테이블별 판정 · 관계 부모). 실행 요청에 그대로
     */
    sig: string;
    snapshotId: string;
    sourceId: string;
    /**
     * 판 원천의 시스템(요청이 아니라 판에서 정함)
     */
    systemCode: string;
    tables: Array<DbcatImportPlanTable>;
    /**
     * 대상 영역 작업 중 버전
     */
    ver: number;
};

export type DbcatImportPlanRel = {
    child: string;
    /**
     * 식별 = FK 컬럼이 모두 PK
     */
    ident: boolean;
    /**
     * FK 제약 이름
     */
    k: string;
    /**
     * 필수 = FK 컬럼이 모두 필수
     */
    mandatory: boolean;
    parent: DbcatImportParent;
};

export type DbcatImportPlanTable = {
    cm: string;
    cols: number;
    key: string;
    s: string;
    t: string;
    verdict: DbcatImportVerdict;
    /**
     * 건너뜀 · 뺌 이유 — 같은 물리명이 열람 밖 영역이면 영역 이름 대신 ‘열람 권한 밖의 업무 영역’(domain DBCAT_IMPORT_WHY.hiddenArea)
     */
    why: string | null;
};

export type DbcatImportPreviewRequest = {
    /**
     * 대상 업무 영역 — 판 원천의 시스템 소속 · 사용 중이어야 한다(아니면 422 DBCAT_AREA_MISMATCH)
     */
    areaId: string;
    /**
     * 고른 테이블 ‘스키마.테이블’(판의 원래 철자). 비면 422 DBCAT_IMPORT_EMPTY
     */
    tables: Array<string>;
};

export type DbcatImportRequest = {
    /**
     * 대상 업무 영역 — 판 원천의 시스템 소속 · 사용 중이어야 한다(아니면 422 DBCAT_AREA_MISMATCH)
     */
    areaId: string;
    rev: number;
    sig: string;
    /**
     * 고른 테이블 ‘스키마.테이블’(판의 원래 철자). 비면 422 DBCAT_IMPORT_EMPTY
     */
    tables: Array<string>;
};

export type DbcatImportResult = {
    areaId: string;
    /**
     * model.change_batches(kind import_dbcat) — 가져오기 묶음 id(만든 엔터티 · 속성 · 관계 · 보기에 단다)
     */
    changeBatchId: string;
    counts: DbcatImportCounts;
    /**
     * model-imports 이력 한 건(kind dbcat) — modelImportsGet · modelImportsUndo로 이어진다
     */
    importId: string;
    ver: number;
    /**
     * domain dbcatImportViewName — ‘가져온 테이블 (DB 카탈로그 <판>)’
     */
    viewName: string;
};

/**
 * domain DBCAT_IMPORT_VERDICTS — 추가 · 건너뜀(같은 시스템 어느 영역의 작업본 · 확정본에 같은 물리명, 대소문자 무시) · 뺌(뷰 · 구체화 뷰 · 제외 규칙)
 */
export type DbcatImportVerdict = 'add' | 'skip' | 'out';

/**
 * 종류 → 파일 이름(판별된 것만). DDL 미리보기는 ddl 하나
 */
export type DbcatKinds = {
    columns?: string;
    cons?: string;
    /**
     * DDL 읽기 — 읽은 파일 이름(‘, ’로 이음)
     */
    ddl?: string;
    tables?: string;
};

/**
 * domain dbcatMatch 결과 — 일치율 = 일치 ÷ (모델 ∪ DB 컬럼, 제외 뺌), DB에만 테이블 = ‘영역 미배정’(시스템 단위만). used[].label = 실제 기준 글(작업본이 열람 제한이면 확정본 — C2X-01)
 */
export type DbcatMatch = {
    areas: Array<DbcatMatchArea>;
    basis: 'conf' | 'work';
    counts: {
        db: number;
        diff: number;
        ex: number;
        model: number;
        same: number;
    };
    dbDup: Array<string>;
    dbms: DbcatDbms;
    dup: Array<{
        keep: string;
        skip: string;
        t: string;
    }>;
    ex: {
        cols: number;
        isDefault: boolean;
        rules: DbcatExRules;
        tables: Array<string>;
        views: Array<string>;
    };
    noConf: Array<string>;
    rows: Array<DbcatMatchRow>;
    runId: string;
    snapshotId: string;
    sourceId: string;
    sys: {
        rate: number | null;
        same: number;
        total: number;
    };
    tables: Array<DbcatMatchTable>;
    used: Array<DbcatRunRef>;
};

export type DbcatMatchArea = {
    area: string | null;
    label?: string;
    name: string;
    rate: number | null;
    same: number;
    tables: number;
    total: number;
    ver?: number | null;
};

export type DbcatMatchRow = {
    area: string | null;
    areaName: string;
    c: string;
    dt: string;
    items: Array<'타입' | '길이' | '정밀도' | '소수점' | 'NULL' | 'PK' | 'FK'>;
    kind: 'same' | 'diff' | 'model' | 'db' | 'ex';
    mt: string;
    s: string;
    t: string;
    why?: string;
};

export type DbcatMatchTable = {
    area: string | null;
    areaName: string;
    dbt: string;
    ex: string;
    rate: number | null;
    s: string;
    same: number;
    side: 'both' | 'model' | 'db';
    t: string;
    total: number;
};

export type DbcatOutputCard = {
    kind: 'dbcat-match' | 'dbcat-conform';
    rate: number | null;
    snapshotId: string | null;
    sourceId: string | null;
    summary: string;
    title: string;
};

/**
 * 산출물 2종(05-c2 §7) — ‘모델-DB 일치 검증 결과’ · ‘DB 표준 준수 진단’. 미리보기 · 내려받기는 카탈로그 화면(match/conform export)으로
 */
export type DbcatOutputList = {
    items: Array<DbcatOutputCard>;
};

/**
 * 이 계정 · 이 시스템의 표시 판정. view 없음은 403(화면 대신 ‘볼 권한 없음’ 안내). collect 없음 = 수집 버튼 흐리게 + 이유(숨김 아님). source 없음(false) = [원천 관리] 숨김 · import = 모델로 가져오기 표시(DbcatImportGate) · archive = [삭제한 시스템 보관] 보임(T-P5-208)
 */
export type DbcatPerms = {
    /**
     * dbcat.archive(Admin · 감리) — false면 머리의 [삭제한 시스템 보관] 숨김
     */
    archive: boolean;
    collect: DbcatGate;
    import: DbcatImportGate;
    source: boolean;
};

/**
 * 미리보기(저장하지 않은 읽기 결과). CSV만이면 올리기 응답에서 바로 ready, 엑셀(.xlsx)이 있으면 reading → worker가 시트를 행 배열로 바꿔 domain dbcatParseRows(CSV와 같은 막음/경고)로 판정 → ready · failed. ok · counts · diff는 ready 전에는 null. fingerprint = 만든 때의 원천 id · 스키마 지문(domain dbcatFingerprint) — 판 저장 요청에 그대로 보낸다 · method = ddl이면 .sql · .ddl을 @neodb/rules dbcatDdlParse로 읽은 결과(kinds.ddl = 파일 이름, 데이터 모양은 CSV 판과 같고 행 수 · 통계 칸만 빔, 저장하면 판 fmt = ddl — C3 §2-3 · D-167)
 */
export type DbcatPreview = {
    blocks: Array<string>;
    counts: DbcatCounts | null;
    createdAt: string;
    createdBy: string;
    diff: DbcatDiff | null;
    expiresAt: string;
    files: Array<DbcatFileMeta>;
    fingerprint: string;
    id: string;
    kinds: DbcatKinds;
    /**
     * 읽은 방식 — file = CSV · 엑셀(domain dbcatParse), ddl = .sql · .ddl(@neodb/rules dbcatDdlParse — T-P5-101 파서). 판의 method로 그대로 저장된다
     */
    method: 'file' | 'ddl';
    ok: boolean | null;
    prevSnapshotId: string | null;
    sourceId: string;
    status: 'reading' | 'ready' | 'failed';
    warns: Array<DbcatWarn>;
};

export type DbcatPreviewUpload = {
    /**
     * CSV(UTF-8 · CP949, 첫 줄 = 열 이름) · 엑셀(.xlsx — 첫 시트 첫 행 = 열 이름). 종류(테이블 · 컬럼 · 제약)는 열 구성으로 판별(파일 이름 무관)
     */
    files: Array<Blob | File>;
};

/**
 * 비교에 실제로 쓴 영역 하나(domain DbcatRunRef) — 재사용 키 dbcatMatchRunKey의 입력. label = 실제 기준 글
 */
export type DbcatRunRef = {
    area: string;
    /**
     * 실제 비교본 — areaView 판정 결과(요청이 작업본이어도 결재 중 열람 제한이면 conf, C2X-01)
     */
    basis: 'conf' | 'work';
    label: string;
    name: string;
    /**
     * 작업본 변경 시퀀스(model 작업본 (ver, seq)의 seq) — basis = work면 값, conf면 null
     */
    seq: number | null;
    ver: number | null;
};

export type DbcatSnapRef = {
    collectedAt: string;
    id: string;
    seq: number;
};

/**
 * 판(불변 — 고치기 · 지우기 없음). warns = 저장 때 경고 글(domain dbcatWarnText)
 */
export type DbcatSnapshot = {
    collectedAt: string;
    collectedBy: string | null;
    collectedByName: string | null;
    counts: DbcatCounts;
    files: Array<DbcatFileMeta>;
    /**
     * 판 형식(domain DBCAT_SNAPSHOT_FMTS · dbcatSnapshotFmt) — 파일 · 접속 판 v1, DDL 판(method ddl) ddl(C3 §2-3). DB snapshots_fmt_ck가 method ddl ⇔ fmt ddl을 지킨다
     */
    fmt: 'v1' | 'ddl';
    id: string;
    method: 'file' | 'ddl' | 'conn';
    seq: number;
    sourceId: string;
    warns: Array<string>;
};

export type DbcatSnapshotPage = {
    items: Array<DbcatSnapshot>;
    nextCursor: string | null;
};

export type DbcatSnapshotSave = {
    fingerprint: string;
    previewId: string;
};

export type DbcatSnapshotSaved = {
    diff: DbcatDiff | null;
    snapshot: DbcatSnapshot;
};

export type DbcatSource = {
    createdAt: string;
    createdBy: string | null;
    dbms: DbcatDbms;
    env: DbcatEnv;
    ex: DbcatExRules;
    exIsDefault: boolean;
    id: string;
    lastSnap: DbcatSnapRef | null;
    method: 'file';
    rev: number;
    schemas: Array<string>;
    snapCount: number;
    status: DbcatSourceStatus;
    systemCode: string;
    updatedAt: string;
    updatedBy: string | null;
};

/**
 * DBMS는 시스템 DBMS로 정해진다(요청에 없음). 스키마는 domain dbcatCheckSchemas로 다듬고 검사(앞뒤 공백 · Oracle/Tibero 대문자 · 시스템 스키마 막음)
 */
export type DbcatSourceCreate = {
    env: DbcatEnv;
    schemas: Array<string>;
};

/**
 * picked = 원천 고르기 공용 규칙(domain dbcatPickSource — 판이 있는 운영 사용 → … → 첫 원천)
 */
export type DbcatSourceList = {
    items: Array<DbcatSource>;
    perms: DbcatPerms;
    picked: string | null;
    sys: DbcatSysRef;
};

/**
 * 중지 = 수집(판 저장 · 추출 SQL · 파일 올리기) 막음. 저장한 판은 그대로 보임
 */
export type DbcatSourceStatus = '사용' | '중지';

export type DbcatSourceUpdate = {
    schemas: Array<string>;
};

export type DbcatSysRef = {
    code: string;
    dbms: DbcatDbms;
    deleted: boolean;
    name: string;
    off: boolean;
};

/**
 * 시스템 홈 ‘DB 카탈로그’ 칸(05-c2 §7) — dbcatPickSource 원천의 최신 판. 판 없음 = snapshot null(‘수집 없음’), stale = 14일 넘음(‘수집 n일 지남’). match = 확정본 기준 일치율, conform = 전체 사전 기준. dbcat.view가 없으면 화면은 칸을 숨긴다(이 요청은 403)
 */
export type DbcatSystemSummary = {
    conform: {
        judged: number;
        ok: number;
        rate: number | null;
    } | null;
    days: number | null;
    match: {
        rate: number | null;
        same: number;
        total: number;
    } | null;
    snapshot: DbcatSnapRef | null;
    source: {
        env: DbcatEnv;
        id: string;
        status: DbcatSourceStatus;
    } | null;
    stale: boolean;
};

export type DbcatTable = {
    an: string;
    cm: string;
    pt: 'Y' | 'N';
    rows: number | null;
    s: string;
    t: string;
    ty: 'TABLE' | 'VIEW' | 'MVIEW';
};

/**
 * 테이블 상세(BH-db-catalog-026) — 키 표는 다른 스키마 참조면 ‘스키마.테이블(컬럼)’(V1-10), 제약 이름이 무엇이든(__proto__ 등) 그대로
 */
export type DbcatTableDetail = {
    columns: Array<DbcatColumn>;
    cons: Array<DbcatCons>;
    snapshotId: string;
    table: DbcatTable;
};

export type DbcatTablePage = {
    chips: {
        all: number;
        noCm: number;
        noPk: number;
        views: number;
    };
    items: Array<DbcatTableRow>;
    nextCursor: string | null;
    total: number;
};

/**
 * 목록 행 — 테이블 칸 + 컬럼 수 · PK 유무
 */
export type DbcatTableRow = {
    an: string;
    cm: string;
    cols: number;
    pk: boolean;
    pt: 'Y' | 'N';
    rows: number | null;
    s: string;
    t: string;
    ty: 'TABLE' | 'VIEW' | 'MVIEW';
};

/**
 * 경고 한 종류(domain DbcatWarn) — n = 실제 건수(null = 건수 없는 경고), sample = 앞 5건 + ‘외 n’
 */
export type DbcatWarn = {
    k: string;
    n: number | null;
    sample: string;
};

/**
 * 등록 뒤 변경 불가(‘MySQL / MariaDB’는 MySQL)
 */
export type Dbms = 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL';

/**
 * DDL 기준(T-P2-G6F18 · BH-ddl-027). 스키마 이름: 사본 기준(review · ended · confirmed — ?snap=)이면 제출 당시 스키마 = 그 사본의 model.snapshots.schema_name(0019 — 목업 model.html 1524줄 sysAt.schema), null(0019 이전 사본)이면 지금 시스템 스키마(catalog.systems.schema_name). 작업본(work)은 늘 지금 시스템 스키마
 */
export type DdlBasis = {
    /**
     * 결재 문서 id — review = 그 제출 사본의 진행 중 문서, ended = 반려 · 회수 문서, confirmed = 이 사본을 가리키는 완료 문서 중 호출자가 열람할 수 있는 문서 중 가장 최근(at · id 내림차순, F-449). 호출자가 그 결재 문서를 열람할 수 있을 때만 채우고, 아니면 null(확정본은 문서를 못 봐도 그대로 허용). 결재 문서 없는 시드 확정본 · 작업본도 null
     */
    docId: string | null;
    kind: DdlBasisKind;
    /**
     * kind = confirmed일 때만 true(M-7)
     */
    official: boolean;
    /**
     * 사본 내용 sha256(601) — 작업본은 null
     */
    snapshotHash: string | null;
    /**
     * 선택 칸(F-439) — kind = ended일 때만: 반려됨(rejected) · 회수됨(withdrawn) 배지 · 띠(domain DDL_ENDED_STEPS · DDL_ENDED_STEP_NAME). 다른 kind는 생략
     */
    step?: 'rejected' | 'withdrawn';
    ver: number;
};

/**
 * confirmed 확정본(공식) · review 결재 중 제출 사본(검토용) · work 작업본(미리보기만) · ended 반려 · 회수 사본(미리보기만)
 */
export type DdlBasisKind = 'confirmed' | 'review' | 'work' | 'ended';

/**
 * domain DDL_DIALECTS(= DBMS_LIST). Tibero는 Oracle 호환 문법으로 읽는다
 */
export type DdlDialect = 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL';

export type DdlDownloadRequest = {
    /**
     * 기준 사본 종류 전체를 받는다 — 내려받을 수 있는 기준은 confirmed · review(DDL_DOWNLOADABLE_BASIS)뿐이고 work · ended는 업무 상태 검사에서 409 CONFLICT_STATE(TP2701-08)
     */
    basis?: 'confirmed' | 'review' | 'work' | 'ended';
    comments?: boolean;
    /**
     * 미리 본 사본의 snapshotHash — 다르면 409 CONFLICT_STALE_REVISION(BH-ddl-039)
     */
    expectedHash: string;
    fk?: boolean;
    preset: DdlPreset;
    /**
     * 개인정보 컬럼이 든 내려받기의 사유(29 R-14) — 필요한데 없으면 400 VALIDATION_REQUIRED_INPUT(field reason)
     */
    reason?: string;
    scope: DdlScope;
    snap?: string;
    tables?: Array<string>;
    ver?: number;
};

export type DdlGateView = {
    basis: DdlBasis;
    gate: GateB;
};

/**
 * 알림 줄(domain DdlNote) — 모르는 문장 · 읽지 않는 구문 = warn(건너뜀), 문법 오류 · 닫히지 않음 · 테이블 없음 = err. line = 1부터
 */
export type DdlNote = {
    /**
     * domain DDL_NOTE_CODES
     */
    code: 'DDL_UNKNOWN_STATEMENT' | 'DDL_UNSUPPORTED' | 'DDL_TARGET_MISSING' | 'DDL_COLUMN_MISSING' | 'DDL_FK_COLS_MISMATCH' | 'DDL_DUP_TABLE' | 'DDL_SYNTAX' | 'DDL_UNCLOSED' | 'DDL_NO_TABLE';
    /**
     * 문장 앞부분(공백 한 칸으로 접음, 60자 넘으면 ‘…’) — 닫히지 않음 · 테이블 없음은 빈 문자열
     */
    head: string;
    line: number;
    lv: 'warn' | 'err';
    /**
     * domain ddlNoteMsg(code, params)
     */
    msg: string;
    params: {
        [key: string]: string | number;
    };
};

export type DdlParseStats = {
    columns: number;
    errors: number;
    indexes: number;
    statements: number;
    tables: number;
    warnings: number;
};

export type DdlPreset = 'create' | 'alter';

/**
 * §13.7 — 같은 확정본 · 같은 판이면 같은 결과
 */
export type DdlProvenance = {
    namingTemplate: NamingTemplateRef;
    /**
     * domain DDL_RENDERER_VER
     */
    rendererVer: number;
    snapshotHash: string | null;
    typeRulesVer: number;
};

/**
 * DDL 읽기 결과 — 알림 줄(경고 · 오류 줄 번호) · 수 · 리버스 점검. 테이블별 미리보기(추가 · 건너뜀 · 되살림 · 제외)는 엑셀과 같은 modelImportsGetPlan
 */
export type DdlRead = {
    dialect: DdlDialect;
    notes: Array<DdlNote>;
    reverse: DdlReverseCheck;
    stats: DdlParseStats;
};

/**
 * RV-R03 리버스 결과 점검(domain ddlReverseCheck — 서버가 시스템 타입 매핑 · 사전 판정으로 계산). 가져온 뒤 표준 맞추기는 domain stdAlignHref(영역 id) — /standardize?area=…&f=todo
 */
export type DdlReverseCheck = {
    counts: {
        no_pk: number;
        no_type: number;
        std_unmapped: number;
        type_unmapped: number;
    };
    items: Array<DdlReverseItem>;
    stdAlign: {
        columns: number;
        tables: Array<string>;
    };
};

export type DdlReverseItem = {
    column: string | null;
    /**
     * domain DDL_REVERSE_KINDS — PK 없음 · 타입 없음 · 시스템 타입 매핑에 없음 · 표준용어 미매핑
     */
    kind: 'no_pk' | 'no_type' | 'type_unmapped' | 'std_unmapped';
    line: number;
    logical: string;
    /**
     * std_unmapped만 — comb = 표준 단어 조합 가능 · unreg = 미등록
     */
    std: 'comb' | 'unreg' | null;
    table: string;
    type: string | null;
};

export type DdlScope = 'area' | 'pick' | 'sys';

/**
 * 범위 고르기 상자의 테이블 한 줄(BH-ddl-007)
 */
export type DdlTable = {
    /**
     * 엔터티 id(model-doc 안정 id)
     */
    id: string;
    /**
     * 논리명
     */
    name: string;
    /**
     * 물리명(테이블 이름) — 없으면 null
     */
    phys: string | null;
};

export type DdlView = {
    basis: DdlBasis;
    /**
     * domain ddlFileName — 내려받을 때 이름
     */
    fileName: string;
    gate: GateB;
    lineCount: number;
    /**
     * 선택 칸(F-434) — 응답 sql의 물리 줄마다(sql을 \n으로 나눈 줄, F-413 — 길이 = lineCount) 그 줄이 속한 테이블의 엔터티 id(@neodb/rules DdlLine.entityId), 없으면 null. ?focus= 강조(BH-ddl-026)
     */
    lineEntity?: Array<string | null>;
    /**
     * 선택 칸(F-439) — 범위 안 개인정보 컬럼 수. 1 이상이면 화면이 내려받기 사유 칸을 미리 띄운다(R-14)
     */
    piiCount?: number;
    provenance: DdlProvenance;
    /**
     * @neodb/rules ddl().text(BOM 없음)
     */
    sql: string;
    /**
     * 선택 칸(F-434) — 물리에 반영하지 않은 논리 변경 건수(작업본, BH-ddl-042). model-doc에 물리 미반영 표시가 없어 702는 보내지 않는다(칸 생략 → 화면이 띠를 숨김). 406c 동기화 칸이 생기면 채운다
     */
    syncPending?: number;
    /**
     * 선택 칸(F-434) — 그 기준 사본의 범위 안 엔터티(참조 사본 제외), 물리명 순(물리명 없는 것은 뒤에 논리명 순). 선택한 테이블 고르기(BH-ddl-007)
     */
    tables?: Array<DdlTable>;
};

/**
 * 대리인 후보(rules delegCandidates — 같은 결재 역할 · 내부 · 활성 · 임시 비밀번호 아님 · 나 아님 · 조회 범위가 내 담당 시스템을 덮음(조회 범위 기관 전체면 통과, 담당뿐이면 담당 ⊇ 내 담당 — rules delegAgentFits, D-144 ② 수정)). 화면 ‘이름 · 역할’
 */
export type DelegCandidate = {
    id: string;
    name: string;
    roles: Array<Role>;
};

/**
 * 위임 저장 본문 — 검사 = domain parseDelegationBody(빈 칸 · 날짜 꼴 · 종료일 < 시작일 = 400, 문구 DELEG_DENY_TEXT.bad_period — BH-mypage-026)
 */
export type DelegationBody = {
    from: string;
    to: string;
    until: string;
};

/**
 * code 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['code'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).
 */
export type DictAfterCode = {
    /**
     * 변경: 바뀐 영문약어
     */
    abbr?: string;
    allowedRaw?: string;
    codeType?: string;
    description?: string;
    eng?: string;
    forbidden?: Array<string>;
    /**
     * 변경: 바뀐 이름
     */
    name?: string;
    orgName?: string;
    ownLength?: number | null;
    /**
     * 코드의 자체 규격(MD-30 · 0033) — 도메인(dom)을 고르지 않은 코드만. 타입 · 길이는 함께 있거나 함께 null. CHAR 길이 꼭 맞게 · VARCHAR 길이까지 · NUMERIC 숫자만. 변경 신청에서 도메인을 고르면 두 칸을 null로 함께 보낸다(빠뜨려도 서버가 비운다). 도메인도 자체 규격도 없는 신규 코드는 막는다
     */
    ownType?: 'CHAR' | 'VARCHAR' | 'NUMERIC' | null;
    /**
     * 적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)
     */
    scope?: string | null;
    structure?: 'flat' | 'tree';
    synonyms?: Array<string>;
    targetSystem?: string | null;
    /**
     * 코드값(참조 — 서버가 따로 푼다)
     */
    values?: Array<{
        meaning: string;
        /**
         * 상위 코드값 — 같은 목록 안, 순환 금지
         */
        parentValue?: string | null;
        /**
         * 없으면 목록 순서(1부터)
         */
        sort?: number;
        /**
         * retired = ‘(미사용)’. 없으면 active
         */
        status?: 'active' | 'retired';
        /**
         * 유효 시작일 — 칸이 없으면 지금 값 그대로
         */
        validFrom?: string | null;
        /**
         * 유효 종료일 — 칸이 없으면 지금 값 그대로
         */
        validTo?: string | null;
        /**
         * 코드값 — 글자(앞자리 0 보존)
         */
        value: string;
        [key: string]: unknown;
    }>;
    /**
     * 미사용 · 삭제 사유 메모(반영 칸 아님)
     */
    why?: string;
    [key: string]: unknown;
};

/**
 * domain 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['domain'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).
 */
export type DictAfterDomain = {
    /**
     * 변경: 바뀐 영문약어
     */
    abbr?: string;
    allowed?: string;
    classId?: string | null;
    dataType?: string;
    description?: string;
    encryptMethod?: string | null;
    encrypted?: boolean;
    eng?: string;
    forbidden?: Array<string>;
    groupId?: string | null;
    length?: number | null;
    /**
     * 변경: 바뀐 이름
     */
    name?: string;
    personal?: boolean;
    /**
     * 법정 근거 메모 — 구분이 없음이면 저장하지 않는다
     */
    privacyBasis?: string | null;
    /**
     * 개인정보 구분(T-P3-801 · D-111, @neodb/domain PRIVACY_KINDS). @neodb/rules securityAfter가 옛 칸과 같이 만든다 — personal과 뜻이 어긋나면 400(dictAfterProblems)
     */
    privacyKind?: 'none' | 'general' | 'unique' | 'sensitive';
    protectLevel?: string | null;
    scale?: number | null;
    /**
     * 적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)
     */
    scope?: string | null;
    showFmt?: string;
    storeFmt?: string;
    synonyms?: Array<string>;
    targetSystem?: string | null;
    unit?: string;
    /**
     * 미사용 · 삭제 사유 메모(반영 칸 아님)
     */
    why?: string;
    [key: string]: unknown;
};

/**
 * entity-term 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['entity-term'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).
 */
export type DictAfterEntityTerm = {
    /**
     * 변경: 바뀐 영문약어
     */
    abbr?: string;
    description?: string;
    eng?: string;
    forbidden?: Array<string>;
    /**
     * 변경: 바뀐 이름
     */
    name?: string;
    parts?: Array<string>;
    /**
     * 적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)
     */
    scope?: string | null;
    synonyms?: Array<string>;
    targetSystem?: string | null;
    /**
     * 미사용 · 삭제 사유 메모(반영 칸 아님)
     */
    why?: string;
    [key: string]: unknown;
};

/**
 * term 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['term'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).
 */
export type DictAfterTerm = {
    /**
     * 변경: 바뀐 영문약어
     */
    abbr?: string;
    allowed?: string;
    description?: string;
    /**
     * 도메인 이름(참조 — 서버가 따로 푼다)
     */
    dom?: string;
    eng?: string;
    forbidden?: Array<string>;
    /**
     * 변경: 바뀐 이름
     */
    name?: string;
    parts?: Array<string>;
    /**
     * 적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)
     */
    scope?: string | null;
    showFmt?: string;
    storeFmt?: string;
    synonyms?: Array<string>;
    targetSystem?: string | null;
    /**
     * 미사용 · 삭제 사유 메모(반영 칸 아님)
     */
    why?: string;
    [key: string]: unknown;
};

/**
 * word 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['word'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).
 */
export type DictAfterWord = {
    /**
     * 변경: 바뀐 영문약어
     */
    abbr?: string;
    description?: string;
    dupReason?: string | null;
    eng?: string;
    entitySuffix?: string | null;
    entityWord?: boolean;
    forbidden?: Array<string>;
    isFormat?: boolean;
    /**
     * 변경: 바뀐 이름
     */
    name?: string;
    /**
     * 적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)
     */
    scope?: string | null;
    synonyms?: Array<string>;
    targetSystem?: string | null;
    /**
     * 미사용 · 삭제 사유 메모(반영 칸 아님)
     */
    why?: string;
    [key: string]: unknown;
};

/**
 * 기준본 한 건(편집용 내려받기 기록 intake.dict_baselines — @neodb/domain DictBaseline). 2단계 기준본 배너 ‘기준본 {id} — {at} {byName}이 내려받은 편집용 파일 기준입니다({scopeLabel} · {itemsN}건)’(BH-excel-import-003)
 */
export type DictBaseline = {
    /**
     * 내려받은 시각
     */
    at: string;
    /**
     * 내려받은 사람 id
     */
    by: string;
    byName: string;
    id: string;
    /**
     * 내려받은 항목 수
     */
    itemsN: number;
    kind: DictBatchKind;
    /**
     * 다운로드에 **실제 적용된** 조건으로 좁혀 내려받음(@neodb/domain dictBaselineNarrowed · TP4001-03) — 적용된 검색어(scope org · filter 모두 — 편집용 내려받기는 scope와 상관없이 q를 건다)나 항목 ID 거르기(반영본)가 있을 때만 true. 일반 편집용 내려받기가 적용하지 않는 filters 키는 좁힌 범위가 아니다. 기준본 기록은 domain dictBaselineScopeRecord(applied — 실제 적용 조건)로 남기고, applied가 없는 예전 기록은 당시 다운로드 동작으로 해석한다(dictBaselineApplied — q는 적용 · filters는 ids만). true면 이 기준본으로 올린 묶음의 범위 밖 행을 비교 · 신청에서 뺀다(DictBatch.outOfScope)
     */
    narrowed: boolean;
    /**
     * 범위 이름(@neodb/domain dictBaselineScopeLabel — ‘용어 · 검색 결과(요구사항)’ · ‘용어 · 필터(조건 n개)’ · ‘용어 · 기관 사전 전체’)
     */
    scopeLabel: string;
};

export type DictBatch = {
    /**
     * 이 묶음이 고정한 기준본(baselineId의 기록 — 배너 ‘기준본 {id} — 이 묶음이 고정한 편집용 파일 기준입니다({scopeLabel})’). 초기 적재 · 기준본 없음은 null. 선택 칸(T-P4-001 · F-1271)
     */
    baseline?: DictBaseline | null;
    baselineId: string | null;
    basketN: number | null;
    by: string;
    byName: string;
    checkVer: number;
    counts: DictBatchCounts | null;
    createdAt: string;
    dictRev: number;
    docs: Array<DictBatchDoc>;
    encoding: 'utf8' | 'utf8bom' | 'cp949' | null;
    /**
     * failed 이유 — IMPORT_ISSUE_CODES(FILE_* · HEADER_MISSING · CSV_ENCODING_BROKEN · FILE_TOO_MANY_ROWS)
     */
    errorCode: string | null;
    errorMsg: string | null;
    expiresAt: string | null;
    fileBytes: number;
    fileName: string;
    fileSha256: string;
    fileType: 'xlsx' | 'xls' | 'csv';
    fixRev: number;
    /**
     * domain dictBatchHoldLeft — ‘보류 n 남음’
     */
    holdLeft: number;
    holdNext: string | null;
    /**
     * 선택 칸(T-P3-045 · BH-uploads-027) — 보류 행 다시 검증(dictBatchesRevalidate holds = true)의 202에만 싣는다. ready = 지금 신청할 수 있는 보류 행 수, waiting = 아직 앞선 신청을 기다리는 행 수
     */
    holdResult?: {
        ready: number;
        waiting: number;
    };
    id: string;
    kind: DictBatchKind;
    lastStep: number;
    mode: DictBatchMode;
    no: string;
    /**
     * 기준본 범위 밖 행 수(applyScope — BH-excel-import-052 · 목업 excel-import 498줄): 좁힌 기준본(baseline.narrowed)에서 항목 ID가 기준본 항목(dict_baseline_items)에 없는 파일 행(@neodb/domain isOutsideBaseline — 항목 ID 없는 새 행은 늘 범위 안). 이 행들은 비교 · 신청에서 뺀다 — 행 목록(dictBatchesListRows) · 집계(counts) · 신청(plan · submit)에 없고, 보정본 파일(files/fixed)에만 상태 ‘기준본 범위 밖 — 비교·신청 안 함’으로 남는다. ‘파일에서 빠짐’(missing) 판정은 기준본 항목 안에서만. 화면 안내 ‘기준본 {id} 범위({scopeLabel}) 밖 n행은 비교·신청에서 뺐습니다’(@neodb/domain dictBaselineOutNote) — 0이면 안내 없음. 선택 칸(T-P4-001 · F-1271)
     */
    outOfScope?: number;
    /**
     * 보류 행 다시 검증으로 만든 묶음이면 원래 묶음
     */
    parentId: string | null;
    /**
     * domain dictBatchProgress(rowsDone, rowsTotal)
     */
    progress: number;
    rev: number;
    roundTripAt: string | null;
    rowsDone: number;
    rowsTotal: number;
    /**
     * 선택 칸(T-P3-045 · BH-uploads-011) — 목록(dictBatchesList) 항목에만 싣는다. 재검증 필요(검증 뒤 검수 기준 · 사전이 바뀜), 상세 stale과 같은 판정 · 아니면 null
     */
    stale?: DictBatchStale | null;
    state: DictBatchState;
    status: DictBatchStatus;
    submittedAt: string | null;
    updatedAt: string;
};

export type DictBatchBasket = {
    /**
     * 바구니에 담은 항목 수
     */
    n: number;
};

export type DictBatchChangedDetail = {
    from?: number;
    overlap?: Array<{
        n: number;
        name: string;
    }>;
    /**
     * 다시 확인할 행 순번(달라진 행만)
     */
    rows: Array<number>;
    to?: number;
    what: 'policy' | 'dict' | 'fix';
};

/**
 * 409 DICT_BATCH_CHANGED — 검증 뒤 기준 · 사전 · 보정이 바뀌었거나 판정이 달라진 행이 있다(다시 확인할 행 rows · 겹친 신청 행 overlap)
 */
export type DictBatchChangedError = {
    code: 'DICT_BATCH_CHANGED';
    detail: DictBatchChangedDetail;
    field?: string;
    /**
     * 디자인 가이드 §11.2 형식 문구
     */
    message: string;
};

export type DictBatchCounts = {
    chg: number;
    conflict: number;
    err: number;
    missing: number;
    new: number;
    pick: number;
    pre: number;
    same: number;
    waitDiff: number;
    waitSame: number;
};

export type DictBatchDetail = {
    batch: DictBatch;
    headerMap: HeaderMap | null;
    stale: DictBatchStale | null;
};

/**
 * 이 묶음에서 만든 결재 문서(appr.documents.batch_id) — 오래된 것부터
 */
export type DictBatchDoc = {
    id: string;
    /**
     * 신청 행 수(제목의 n건) — 결재 항목 수는 doc_items(코드값은 코드 그룹 수)
     */
    n: number;
    part: number;
    step: 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';
    sub: DictBatchDocSub;
    title: string;
};

/**
 * domain DictBatchDocSub · rules dictBatchDocSub — 결과 화면 · 결재 문서 · 알림이 같은 값
 */
export type DictBatchDocSub = {
    chg: number;
    conflict: number;
    ex: number;
    hold: number;
    new: number;
    pick: number;
    unuse: number;
};

export type DictBatchEdit = {
    choice?: DictRowChoice | null;
    /**
     * 짝지을 사전 항목 ID(T-P4-101 · F-1324). null = ID 지우고 새 항목으로(BH-excel-import-087 — X-DUPID 행, 다시 판정), 문자열 = 기존 항목 변경으로(BH-excel-import-088 — X-NAMEDUP 행의 dupOf만 받는다 · 다른 ID는 400 VALIDATION_FORMAT field itemId). 서버는 그 항목의 지금 값 · 버전을 cur로 짝지어 rules classifyDictRow로 다시 판정한다(사전과 같으면 same — 신청에서 제외). 없으면 ID를 바꾸지 않는다
     */
    itemId?: string | null;
    n: number;
    pick?: number | null;
    unuseWhy?: string;
    values?: DictRowValues;
};

export type DictBatchFixResult = {
    counts: DictBatchCounts;
    fixRev: number;
    rev: number;
    rows: Array<DictBatchRow>;
    skipped: Array<DictBatchSkip>;
};

export type DictBatchFixes = {
    edits: Array<DictBatchEdit>;
    /**
     * true = 저장하지 않고 판정만(자동 수정 · 찾아 바꾸기 미리보기의 서버 검증)
     */
    preview?: boolean;
    /**
     * 칸 입력 · 수정 제안 · 자동 수정 · 찾아 바꾸기 · 후보 선택 · 충돌/빠짐 선택 · 되돌리기 — 모두 같은 재판정(rules classifyDictRow)
     */
    source: 'cell' | 'suggest' | 'auto' | 'replace' | 'pick' | 'choice' | 'undo';
};

/**
 * rules dictBatchItems — 결재 항목(바구니로 보내기 · 신청이 같은 항목). 한 문서 안에서 단어 · 도메인 · 용어는 행 하나 = 항목 하나(key r<행>), 코드값은 코드 그룹 하나 = 항목 하나(key code:<코드 이름> · vals · rows = 그 그룹의 파일 행들).
 */
export type DictBatchItem = {
    abbr?: string;
    desc?: string;
    dom?: string;
    eng?: string;
    id?: string;
    key: string;
    kind: DictBatchKind;
    name: string;
    op: 'add' | 'change' | 'retire';
    /**
     * 용어: 판정에 쓴 분해(단어 이름 순서 — 고른 분해 후보 MD-09 또는 기본 분해). 결재 항목 parts로 실어 결재 재검사(rules checkItem)가 같은 분해로 판정한다(TP3101-02)
     */
    parts?: Array<string>;
    rows: Array<number>;
    vals?: Array<{
        nm: string;
        ord: number;
        v: string;
    }>;
    /**
     * 변경 · 미사용의 기대 버전 = 판정 때 현재 사전 버전(rules 판정 curVer — 파일 숨김 열의 기준본 버전이 아님, TP3101-03). 코드 그룹은 그 코드의 현재 버전
     */
    ver?: number;
    why?: string;
};

/**
 * domain DICT_BATCH_KINDS — 단어 · 도메인 · 용어 · 코드값(엔터티 용어는 대상 아님)
 */
export type DictBatchKind = 'word' | 'domain' | 'term' | 'code';

export type DictBatchMapping = {
    /**
     * 열 번호(0부터) → 키 | null(가져오지 않음) | "@desc+"(설명에 덧붙이기 — domain DICT_BATCH_DESC_APPEND · rules DESC_APPEND_KEY, BH-excel-import-033 · F-1315 · T-P4-101). @desc+ 열은 값이 있으면 설명(desc) 끝에 ‘머리글: 값’ 한 줄로 열 순서대로 덧붙인다(빈 칸은 건너뜀 · 설명이 비었으면 덧붙인 줄만 — rules pickRow). 설명 칸이 없는 코드값 묶음에 쓰면 400 VALIDATION_FORMAT(field overrides). 매핑을 바꾸면 행을 다시 읽어 판정한다(덧붙인 설명도 검수 기준 설명 규칙을 받는다)
     */
    overrides: {
        [key: string]: string | null;
    };
};

/**
 * roundtrip = 편집용 파일 → 차이 비교(기본) · init = 초기 적재(기관 사전이 빈 상태 — 신규만)
 */
export type DictBatchMode = 'roundtrip' | 'init';

/**
 * 신청 409 DICT_BATCH_CHANGED detail에 더하는 칸(BH-excel-import-124 · F-1273 · D-159 ⑮) — 검증 뒤 다른 신청이 같은 항목을 예약해 신청 때 재판정이 결재 대기(waitSame · waitDiff)로 바꾼 행(@neodb/domain dictBatchOverlapRows — 앞 DICT_BATCH_OVERLAP_MAX건 · 행 번호 · 항목 이름, 볼 수 없는 문서 번호는 싣지 않음). 비어 있지 않으면 화면은 domain dictBatchOverlapToast를 띄우고 결과 검토에서 그 행을 연다. 재현: 두 계정이 같은 항목을 고친 묶음 · 바구니 신청을 차례로(시드 불필요 — 시험은 API로)
 */
export type DictBatchOverlap = {
    overlap: Array<{
        n: number;
        name: string;
    }>;
};

export type DictBatchPage = {
    items: Array<DictBatch>;
    nextCursor: string | null;
};

/**
 * 신청 계획(rules dictBatchPlan) — 6단계 · 바구니로 보내기. 신청하면 이 items가 결재 문서 하나의 항목이 된다(코드값은 코드 그룹 하나 = 항목 하나 — 화면 ‘결재 항목 n건’ = items 길이, 목업 957). sub의 숫자는 행 단위
 */
export type DictBatchPlan = {
    /**
     * 신청을 막는 이유(목업 blk — 비면 신청 가능, 사유 · 경고 확인은 화면)
     */
    blocks: Array<string>;
    items: Array<DictBatchItem>;
    sub: DictBatchDocSub;
    token: string;
};

/**
 * 409 CONFLICT_STATE detail — 결재 재검사에서 막힐 항목(BH-excel-import-123 · domain DictBatchRecheckBlocked)
 */
export type DictBatchRecheckBlocked = {
    count: number;
    /**
     * 앞 200건(전체 수는 count)
     */
    items: Array<{
        name: string;
        problems: Array<string>;
    }>;
    reason: 'recheck_blocked';
    /**
     * 오류로 돌린 행 수(전체) — 토스트는 rows 길이가 아니라 이 값으로 센다(TP4101-07)
     */
    rowCount: number;
    /**
     * 앞 200건(전체 수는 rowCount)
     */
    rows: Array<number>;
};

export type DictBatchRevalidate = {
    /**
     * true = 보류 행만 새 묶음으로(이어서 — parentId)
     */
    holds?: boolean;
};

export type DictBatchRow = {
    bad: string | null;
    cands: Array<string> | null;
    choice: DictRowChoice | null;
    doc: string | null;
    /**
     * X-NAMEDUP이 사전의 같은 이름 항목 때문이면 그 항목 ID — 행 상세 [기존 항목({dupOf}) 변경으로](BH-excel-import-088 · F-1324 · rules DictRowJudgement.dupOf). 파일 안 겹침 · 그 밖은 null. 선택 칸(옛 응답에 없음)
     */
    dupOf?: string | null;
    fixed: DictRowValues | null;
    itemId: string | null;
    itemVer: number | null;
    n: number;
    old: DictRowValues | null;
    pick: number | null;
    probs: Array<string> | null;
    r: number | null;
    /**
     * 규칙 ID(domain DICT_BATCH_RULES — 라벨 · 고치는 법)
     */
    rule: string | null;
    st: DictRowState;
    three: Array<DictBatchThree> | null;
    unuseWhy: string | null;
    values: DictRowValues;
    warn: string | null;
    why: string;
    word: string | null;
};

export type DictBatchRowPage = {
    items: Array<DictBatchRow>;
    nextCursor: string | null;
    total: number;
};

export type DictBatchSkip = {
    n: number;
    why: string;
};

/**
 * domain dictBatchStale — 검증 뒤 검수 기준 · 사전이 바뀜(다시 검증 배너)
 */
export type DictBatchStale = {
    msg: string;
    what: 'policy' | 'dict';
};

/**
 * 화면 상태 — domain dictBatchState(마지막 연결 문서가 이긴다, 목업 batchState). 보완 = 반려·회수 — 보완 필요
 */
export type DictBatchState = '검증 중' | '임시 저장' | '취소' | '신청됨' | '반영됨' | '보완';

/**
 * 저장 상태(domain DICT_BATCH_STATUSES)
 */
export type DictBatchStatus = 'reading' | 'ready' | 'failed' | 'submitted' | 'discarded';

export type DictBatchSubmit = {
    /**
     * 경고 행을 확인함(경고 행이 있으면 true여야)
     */
    ackWarn: boolean;
    cc?: Array<string>;
    /**
     * GET …/plan의 token — 다르면 409 DICT_BATCH_CHANGED
     */
    token: string;
    why: string;
};

export type DictBatchSubmitConflict = DictBatchChangedError | SessionActorMismatchError | DictBatchSubmitOtherConflict;

/**
 * 409 CONFLICT_STATE · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE — ApiError와 같은 꼴
 */
export type DictBatchSubmitOtherConflict = {
    code: 'CONFLICT_STATE' | 'CONFLICT_STALE_REVISION' | 'CONFLICT_DUPLICATE';
    /**
     * 화면이 쓰는 추가 값
     */
    detail?: unknown;
    field?: string;
    /**
     * 디자인 가이드 §11.2 형식 문구
     */
    message: string;
};

export type DictBatchSubmitResult = {
    batch: DictBatch;
    docs: Array<DictBatchDoc>;
};

export type DictBatchThree = {
    base: string;
    cur: string;
    field: 'name' | 'abbr' | 'eng' | 'dom' | 'dg' | 'type' | 'len' | 'scale' | 'desc' | 'grp' | 'v' | 'nm' | 'ord';
    file: string;
};

export type DictBatchUpload = {
    /**
     * 편집용 파일의 기준본 ID(숨김 열 _bl과 같음 — 비우면 파일 안 값을 서명 확인 뒤 쓴다)
     */
    baselineId?: string;
    /**
     * .xlsx · .xls · .csv(UTF-8 · CP949 자동 판별), 20971520바이트(20MB) 이하
     */
    file: Blob | File;
    kind: DictBatchKind;
    mode?: DictBatchMode;
};

export type DictBatchVerifyResult = {
    batch: DictBatch;
    /**
     * 지금 사전과 다른 행 수 — 0이면 왕복 완료
     */
    diff: number;
    /**
     * 선택 칸(T-P3-052 · F-1218) — 볼 수 없어 뺀 행이 있을 때만 true(몇 행인지는 싣지 않는다). total · diff는 볼 수 있는 행만 센 수이고, 모두 같아도 왕복 완료로 기록하지 않는다. 볼 수 있는 행이 없으면 409 CONFLICT_STATE detail { reason: noRows, partial: true }
     */
    partial?: true;
    /**
     * 다른 행(파일 순서). 200건까지 — 수는 diff가 전부 센다
     */
    rows: Array<DictBatchVerifyRow>;
    /**
     * 견준 행 수(반영된 행)
     */
    total: number;
};

export type DictBatchVerifyRow = {
    /**
     * 다른 칸 — 사전에 없거나 사용상태만 다르면 빈 배열(why에 적는다)
     */
    fields: Array<{
        /**
         * 지금 사전 값(빈 값은 빈 글)
         */
        cur: string;
        field: 'name' | 'abbr' | 'eng' | 'dom' | 'dg' | 'type' | 'len' | 'scale' | 'desc' | 'grp' | 'v' | 'nm' | 'ord';
        /**
         * 반영본(올린 값)
         */
        file: string;
        label: string;
    }>;
    /**
     * 사전 항목 id(코드값 행은 코드 id)
     */
    itemId: string | null;
    n: number;
    /**
     * 이름 — 코드값 행은 ‘코드 값’
     */
    name: string;
    /**
     * 파일 행 번호
     */
    r: number | null;
    /**
     * 화면 글 ‘반영본과 다름 — …’
     */
    why: string;
};

export type DictChange = {
    act: 'add' | 'change' | 'retire' | 'delete';
    /**
     * 반영 시각(문서 done_at)
     */
    at: string;
    /**
     * 처리자 ID(마지막 승인)
     */
    by: string | null;
    byName: string | null;
    /**
     * 신청번호
     */
    docId: string;
    /**
     * (선택 · T-P3-004 · F-437) 호출자가 그 결재 문서(docId)를 열람할 수 있는가(@neodb/rules canUserSeeDoc). false면 신청번호만 보이고 링크하지 않는다(번호는 사전 변경 내역 공개 범위 — F-437 판정 ‘번호만 허용’)
     */
    docVisible?: boolean;
    fields: Array<DictChangeField>;
    /**
     * 항목 이름(반영 뒤)
     */
    item: string;
    /**
     * 항목 ID(추가는 반영 때 정해진 ID — after.id)
     */
    itemId: string | null;
    kind: ApprovalItemKind;
    /**
     * 반영 구분 — 사용자 변경 승인 · 데이터 보완
     */
    origin: 'approved' | 'direct';
    /**
     * 실린 공표 차수 — 공표 기록(P3) 전까지 null(미공표)
     */
    pub: number | null;
    /**
     * 신청자 ID
     */
    req: string;
    reqName: string | null;
    /**
     * 반영 순번(appr.doc_items.applied_seq) — 같은 반영 시각이면 작은 것이 먼저. 공표 행은 null
     */
    seq?: number | null;
    /**
     * 모델 사용처 수 — 호출자가 볼 수 있는 시스템만(DictSearchItem.use와 같은 규칙)
     */
    use?: number;
    /**
     * 반영 뒤 항목 버전(after.ver, 없으면 추가 1 · 그 밖 기대 버전 + 1)
     */
    ver: number | null;
};

export type DictChangeField = {
    after: string;
    /**
     * 빈 값은 빈 문자열(화면 ‘(빈 값)’)
     */
    before: string;
    field: string;
    label: string;
};

export type DictChangePage = {
    /**
     * 기간만 적용한 건수
     */
    base: number;
    /**
     * 쿼리 pub(정수 1 이상 — 새 매개변수, BH-dict-history-021)의 차수. 그런 차수가 없거나 pub이 없으면 null
     */
    focus?: {
        at: string;
        by: Person;
        changes: number;
        /**
         * 공표 행이 지금 조건의 목록에 있는가
         */
        inList: boolean;
        round: number;
    } | null;
    items: Array<DictChange>;
    /**
     * 이 응답의 쪽 — 쿼리 pub을 주면 그 공표 행이 있는 쪽(@neodb/db dictChangePublishOffset)
     */
    page?: number;
    /**
     * 이 쪽의 공표 행 — items(변경)와 합쳐 시각 순으로 그린다. total · base · 쪽 나누기는 공표 행도 한 줄로 센다(@neodb/db listDictChanges). act=publish면 items는 비고 이것만 온다
     */
    publishRows?: Array<DictChangePublishRow>;
    /**
     * 기간 시작(null = 제한 없음)
     */
    since: string | null;
    /**
     * 필터(검색어 · 종류)까지 적용한 건수
     */
    total: number;
};

export type DictChangePublishRow = {
    at: string;
    by: Person;
    changes: number;
    items: number;
    /**
     * 이 쪽에서 몇 번째 줄인가(0부터 — items와 합친 순서)
     */
    pos: number;
    round: number;
    why: string;
};

/**
 * @neodb/domain CheckClass
 */
export type DictCheckClass = {
    active: boolean;
    /**
     * 연결 형식단어
     */
    fw: string;
    /**
     * 도메인 그룹 id
     */
    group: string;
    id: string;
    name: string;
};

/**
 * @neodb/rules CheckCtxInput에서 batch · self를 뺀 모양 — 화면이 batch(같이 작성 중인 다른 행) · self(변경 대상 항목 ID)를 채워 checkItem(it, ctx)에 넣는다
 */
export type DictCheckContext = {
    /**
     * 도메인분류 전부(사용 중지 포함 — active로 구별)
     */
    classes: Array<DictCheckClass>;
    /**
     * 사전 항목 — 단어 전부 · 도메인 전부, 반영된(ver > 0) 항목만(사용 · 미사용 · 삭제 보관 모두 — status로 구별). 용어 · 엔터티 용어 · 코드는 넣지 않는다(같은 이름 판정은 POST /dictionary/check · 서버 재검사)
     */
    dict: Array<DictCheckDictEntry>;
    /**
     * 도메인 그룹 전부
     */
    groups: Array<DictCheckGroup>;
    linePreview?: DictLinePreview;
    /**
     * 결재 진행 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목 — 모든 종류(단어만으로 줄이지 않는다). 볼 수 없는 문서는 doc null + 항목은 kind · name · abbr만. 화면은 항목마다 openForKind(open, kind)로 같은 종류만 골라 checkItem에 넘긴다
     */
    open: Array<DictCheckOpenItem>;
    policy: DictCheckPolicy;
    /**
     * 시스템 코드 → 이름(전용 타입 · 코드 적용 범위 문구). system 쿼리가 있으면 그 시스템만, 없으면 빈 객체
     */
    sysName: {
        [key: string]: string;
    };
    /**
     * 데이터 타입(축약명) — 공통 + system 쿼리로 준 시스템의 전용 타입. system이 없으면 공통만
     */
    types: Array<DictCheckType>;
};

/**
 * @neodb/domain CheckItem(결재 중 항목의 신청 값) — 서버 내부 칸(scopeRaw · chg)은 싣지 않는다
 */
export type DictCheckCtxItem = {
    abbr?: string;
    cls?: string;
    codeScope?: 'common' | 'system';
    desc?: string;
    /**
     * 도메인: 도메인 그룹 이름
     */
    dg?: string;
    /**
     * 용어 · 코드: 도메인 이름
     */
    dom?: string;
    eng?: string;
    forbid?: Array<string>;
    /**
     * 도메인분류: 연결 형식단어
     */
    fw?: string;
    /**
     * 도메인분류: 도메인 그룹 id
     */
    group?: string;
    id?: string;
    isFormat?: boolean;
    /**
     * 문서 안 항목 키
     */
    key?: string;
    kind: DictCheckKind;
    name: string;
    op?: 'add' | 'change' | 'retire' | 'delete';
    /**
     * 코드: 자체 규격 길이
     */
    ownLength?: number | null;
    /**
     * 코드: 도메인이 없을 때의 자체 규격 타입(@neodb/domain CODE_OWN_TYPES — CheckItem과 같이 글자)
     */
    ownType?: string | null;
    /**
     * 도메인: 적용 시스템 코드(비우면 공통)
     */
    scope?: string;
    syn?: Array<string>;
    /**
     * 코드: 대상 시스템
     */
    sys?: string;
    vals?: Array<{
        nm: string;
        /**
         * 상위 코드값
         */
        parent?: string | null;
        v: string;
    }>;
};

/**
 * @neodb/domain CheckDictEntry
 */
export type DictCheckDictEntry = {
    abbr: string;
    /**
     * 도메인: 허용값 원문
     */
    allowed?: string;
    /**
     * 단어: 연결 도메인분류 이름
     */
    cls?: string;
    /**
     * 도메인: 데이터 타입 — 코드값의 길이 · 허용값 검사(@neodb/domain CheckDictEntry). 없으면 도메인 이름 끝 숫자를 길이로만 본다
     */
    dataType?: string;
    /**
     * 도메인: 암호화(@neodb/domain ENCRYPT_KINDS) — 없음 · 양방향 · 단방향. privacyKind와 함께 싣는다
     */
    enc?: 'none' | 'two' | 'one';
    /**
     * 단어: 금칙어
     */
    forbid?: Array<string>;
    id: string;
    /**
     * 단어: 형식단어
     */
    isFormat?: boolean;
    kind: DictKind;
    /**
     * 도메인: 길이
     */
    length?: number | null;
    name: string;
    /**
     * 도메인: 개인정보 구분(T-P3-804 · D-111) — 화면 모델 검증(@neodb/rules modelCheck opts.privacy)의 입력. 기관 공통 + system 전용 도메인 중 구분이나 암호화가 있는 것만 싣는다 — 남의 시스템 전용은 서버 검증이 보지 않으므로(R-28) 칸이 없다
     */
    privacyKind?: 'none' | 'general' | 'unique' | 'sensitive';
    /**
     * archived = 삭제 보관(같은 이름 · 약어 판정에서 빠진다)
     */
    status: 'active' | 'retired' | 'archived';
    /**
     * 단어: 이음동의어
     */
    syn?: Array<string>;
    /**
     * 항목 버전 — 반영된 항목만 내려주므로 1 이상
     */
    ver: number;
};

/**
 * @neodb/domain CheckGroup
 */
export type DictCheckGroup = {
    active: boolean;
    id: string;
    name: string;
};

/**
 * 볼 수 없는 문서의 항목 — 판정에 필요한 칸만(허용 목록), 종류별 두 모양: 신규 단어 = kind · name · abbr, 단어가 아닌 종류 = kind · name만(abbr 금지 — 열람할 수 없는 신청의 영문 코드명 · 약어를 드러내지 않는다). 설계 §13.2: 결재 중 문서의 내용은 신청자 · 결재선만 본다. 근거 — packages/rules/src/dict-check.ts 이름 충돌(checkItem: 같은 이름 · 같은 종류 — kind · name) · 분해(decomposeName: 결재 중 신규 단어 — kind · name · abbr). 그 밖의 칸(항목 키 · 신청 설명 · 영문명 · 도메인 · 코드값과 의미 · 적용 범위 · 대상 시스템 · 서버 내부 칸 scopeRaw · chg)은 싣지 않는다. open은 추가 항목뿐이라 op도 싣지 않는다(없으면 추가로 본다)
 */
export type DictCheckHiddenItem = DictCheckHiddenWord | DictCheckHiddenOther;

/**
 * 볼 수 없는 문서의 단어가 아닌 항목(도메인 · 용어 · 엔터티 용어 · 코드 · 도메인분류) — kind · name만(이름 충돌 판정). abbr를 포함해 다른 칸은 싣지 않는다
 */
export type DictCheckHiddenOther = {
    kind: 'domain' | 'term' | 'entity-term' | 'code' | 'class';
    name: string;
};

/**
 * 볼 수 없는 문서의 신규 단어 — kind · name · abbr만(분해: decomposeName이 결재 중 신규 단어의 이름 · 약어를 쓴다)
 */
export type DictCheckHiddenWord = {
    /**
     * 신규 단어의 약어 — 분해 결과의 약어 조합에 쓴다
     */
    abbr?: string;
    kind: 'word';
    name: string;
};

/**
 * @neodb/domain CheckItem — 변경 항목은 바뀐 뒤 값을 싣는다
 */
export type DictCheckItem = {
    abbr?: string;
    /**
     * 도메인: 허용값(dataType과 같은 쓰임)
     */
    allowed?: string;
    /**
     * 바뀐 칸(F-409 — 변경 항목만, 신청 값 키: name · abbr · eng · description · synonyms · forbidden · dom · parts · scope · targetSystem · isFormat · group · fw 등). 주면 원본 대비 새 위반만 막음으로 본다(신청 검사와 같은 기준 — 분류(class) 변경도). 비우면 전체 검사. 선택 칸(T-P3-007)
     */
    chg?: Array<string>;
    /**
     * 단어: 연결 도메인분류 이름
     */
    cls?: string;
    /**
     * 적용 범위 — 다섯 종류 모두(단어 · 도메인 · 용어 · 엔터티 용어 · 코드, F-693 · F-801). 신규는 비우면 기관 공통. 판정 = @neodb/rules finalDictScope → dictScopeProblems(신청 · 반영 같은 함수): 공통인데 sys가 있거나(F-414) 시스템인데 sys가 없으면 막음
     */
    codeScope?: 'common' | 'system';
    /**
     * 도메인: 데이터 타입 — 변경은 바뀐 뒤 값(생략하면 지금 값). 같이 낸 코드의 코드값을 이 규격으로 검사한다
     */
    dataType?: string;
    desc?: string;
    /**
     * 도메인: 도메인 그룹 이름
     */
    dg?: string;
    /**
     * 용어 · 코드: 도메인 이름
     */
    dom?: string;
    /**
     * 도메인: 암호화 여부
     */
    encrypted?: boolean;
    eng?: string;
    forbid?: Array<string>;
    /**
     * 도메인분류: 연결 형식단어
     */
    fw?: string;
    /**
     * 도메인분류: 도메인 그룹 id
     */
    group?: string;
    /**
     * 변경 · 미사용 · 삭제 대상 항목 ID
     */
    id?: string;
    /**
     * 단어: 형식단어
     */
    isFormat?: boolean;
    /**
     * 요청 안 항목 키(결과 짝짓기 — 겹치면 400)
     */
    key: string;
    kind: DictCheckKind;
    /**
     * 도메인: 길이(dataType과 같은 쓰임)
     */
    length?: number | null;
    /**
     * 비어 있으면 결과에 ‘이름이 비어 있음’(막음) — 400이 아니다
     */
    name: string;
    /**
     * 비우면 id가 없을 때 추가
     */
    op?: 'add' | 'change' | 'retire' | 'delete';
    /**
     * 코드: 자체 규격 길이
     */
    ownLength?: number | null;
    /**
     * 코드: 도메인이 없을 때의 자체 규격 타입 — 변경은 바뀐 뒤 값
     */
    ownType?: 'CHAR' | 'VARCHAR' | 'NUMERIC' | null;
    /**
     * 도메인: 개인정보 구분(T-P3-801 · D-111) — 변경은 바뀐 뒤 값. 고유식별 · 민감인데 encrypted가 참이 아니면 검수 기준의 등급으로 알린다(f = security, rule = privacy.enc). 없으면 검사하지 않는다
     */
    privacyKind?: 'none' | 'general' | 'unique' | 'sensitive';
    /**
     * 도메인: 적용 시스템 코드(비우면 공통)
     */
    scope?: string;
    syn?: Array<string>;
    /**
     * 대상 시스템 코드 — 다섯 종류 모두(codeScope system이면 필수, common이면 비움 — 어기면 결과에 막음)
     */
    sys?: string;
    vals?: Array<{
        nm: string;
        /**
         * 상위 코드값
         */
        parent?: string | null;
        v: string;
    }>;
};

/**
 * 사전 종류 + 도메인분류(class — 분류 신청 API는 P3, 판정은 같이)
 */
export type DictCheckKind = 'word' | 'domain' | 'term' | 'entity-term' | 'code' | 'class';

/**
 * 볼 수 없는 문서의 결재 중 항목 — doc null(겹침 판정은 그대로, 문구는 번호 없이 ‘같은 이름으로 다른 신청이 진행 중입니다’), item은 허용 목록 칸만
 */
export type DictCheckOpenHidden = {
    /**
     * 볼 수 없는 문서 — 신청번호를 싣지 않는다
     */
    doc: null;
    item: DictCheckHiddenItem;
};

/**
 * @neodb/domain CheckOpenItem — 검사하는 사람이 그 문서를 볼 수 있는지(@neodb/rules canUserSeeDoc)에 따라 두 모양. 신청자 · 단계 등 문서의 다른 정보는 어느 쪽에도 넣지 않는다
 */
export type DictCheckOpenItem = DictCheckOpenVisible | DictCheckOpenHidden;

/**
 * 볼 수 있는 문서의 결재 중 항목 — doc = 신청번호, item = 신청 값
 */
export type DictCheckOpenVisible = {
    /**
     * 신청번호
     */
    doc: string;
    item: DictCheckCtxItem;
};

/**
 * @neodb/domain CheckPolicy — 검수 기준 저장 표(P4) 전까지 defaultCheckPolicy()
 */
export type DictCheckPolicy = {
    dbms: 'oracle' | 'postgresql';
    fields: {
        code: {
            abbr: DictFieldRule;
            name: DictFieldRule;
            value: DictFieldRule;
            valueName: DictFieldRule;
        };
        domain: {
            desc: DictFieldRule;
            name: DictFieldRule;
        };
        term: {
            abbr: DictFieldRule;
            desc: DictFieldRule;
            name: DictFieldRule;
        };
        word: {
            abbr: DictFieldRule;
            desc: DictFieldRule;
            eng: DictFieldRule;
            name: DictFieldRule;
        };
    };
    model: {
        attr?: {
            name: DictFieldRule;
            phys: DictFieldRule;
        };
        entity?: {
            name: DictFieldRule;
            phys: DictFieldRule;
        };
        entitySuffix: Array<{
            a: string;
            w: string;
        }>;
        entitySuffixLvl: DictRuleLevel;
    };
    modelInput?: {
        /**
         * 컬럼의 용어와 코드 그룹의 도메인이 다름 — 막음 · 경고 · 끔, 없으면 경고
         */
        codeGroup?: 'block' | 'warn' | 'off';
        defEmpty: 'block' | 'warn';
        defShort: 'block' | 'warn' | 'off';
        minLen: number;
        /**
         * 고유식별 · 민감정보인데 암호화 없음 — 막음 · 경고 · 끔, 없으면 경고
         */
        privacyEnc?: 'block' | 'warn' | 'off';
    };
    naming: {
        composeLvl: DictRuleLevel;
        endsWithFormatWordLvl: DictRuleLevel;
        /**
         * 도메인 이름을 만들 때 쓰는 소수점 기호(@neodb/rules domainNameFrom · domainNameOf) — 없으면 쉼표
         */
        scaleSep?: ',' | '_';
        sep: string;
        splitSuspectLvl: DictRuleLevel;
    };
    /**
     * 검수 기준 판(문구 ‘(검수 기준 vN)’)
     */
    ver: number;
};

/**
 * @neodb/domain CheckProblem — 목업 checkItem 출력과 같은 모양
 */
export type DictCheckProblem = {
    /**
     * 칸 — name · abbr · dom · syn · fmt · vals · scope · dg · fw · group
     */
    f: string;
    field?: string;
    k?: string;
    /**
     * 막음(제출 불가) · 경고(사유와 함께 제출)
     */
    lvl: 'block' | 'warn';
    /**
     * 목업과 같은 문구(필드 규칙은 끝에 ‘(검수 기준 vN)’). 결재 중 문서의 신청번호는 검사하는 사람이 볼 수 있는 문서(canUserSeeDoc)일 때만 — 볼 수 없으면 ‘같은 이름으로 다른 신청이 진행 중입니다’(번호 · 신청자 · 단계 없음)
     */
    msg: string;
    /**
     * 규칙 id — 예 word.abbr.max · naming.compose
     */
    rule?: string;
    /**
     * 검수 기준 판
     */
    ver?: number;
};

export type DictCheckRequest = {
    /**
     * 이 신청 문서의 항목은 결재 중 항목에서 뺀다(내 신청을 고쳐 다시 검사할 때). 볼 수 없는 문서면 무시(정보 노출 없음)
     */
    docId?: string;
    items: Array<DictCheckItem>;
};

export type DictCheckResult = {
    /**
     * 막는 문제가 하나라도 있는가(@neodb/rules hasBlocking)
     */
    blocking: boolean;
    /**
     * 판정에 쓴 검수 기준 판
     */
    policyVer: number;
    results: Array<{
        /**
         * 분해 결과(F-373 — 용어 · 엔터티 약어 자동 채움 MD-06 · 07 · ST-R05). 용어 · 엔터티 용어만, 그 밖은 null(@neodb/rules decompSummary — 같은 묶음 단어 포함, naming.compose와 같은 결합 약어). 선택 칸(T-P3-007)
         */
        decomp?: DictDecomp | null;
        key: string;
        problems: Array<DictCheckProblem>;
    }>;
};

/**
 * @neodb/domain CheckType
 */
export type DictCheckType = {
    /**
     * 축약명(대문자 1 ~ 3자)
     */
    ab: string;
    /**
     * false = 사용 중지
     */
    active: boolean;
    /**
     * 길이 인자 — n 길이 · p,s 정밀도 · 소수점 · f 초 아래 자릿수 · '' 없음
     */
    arg: '' | 'n' | 'p,s' | 'f';
    /**
     * 타입 이름
     */
    n: string;
    /**
     * '공통' 또는 전용 시스템 코드
     */
    scope: string;
};

export type DictCodeFields = {
    codeType: string;
    /**
     * 관리 기관
     */
    orgName: string;
    ownLength?: number | null;
    /**
     * 코드의 자체 규격(MD-30 · 0033) — 도메인을 고르지 않은 코드만. 타입 · 길이는 함께 있거나 함께 null. CHAR 길이 꼭 맞게 · VARCHAR 길이까지 · NUMERIC 숫자만
     */
    ownType?: 'CHAR' | 'VARCHAR' | 'NUMERIC' | null;
    /**
     * 원본이 코드값 일부만 실음
     */
    partial: boolean;
    /**
     * 적용 범위(BH-dictionary-105 코드 ‘적용 범위’) — common = 기관 공통 · system = 시스템 전용(dict.codes.scope)
     */
    scope: 'common' | 'system';
    structure: 'flat' | 'tree';
    /**
     * 대상 시스템 코드(BH-dictionary-105 코드 ‘대상 시스템’ — scope = system이면 값, common이면 null — dict.codes.target_system)
     */
    targetSystem: string | null;
    values: Array<DictCodeValue>;
};

export type DictCodeValue = {
    meaning: string;
    parentValue: string | null;
    sort: number;
    status: DictStatus;
    validFrom: string | null;
    validTo: string | null;
    /**
     * 코드값(앞자리 0 보존)
     */
    value: string;
};

export type DictCompareDownload = {
    a: string;
    b: string;
};

export type DictComparePoint = {
    at: string;
    label: string;
    v: string;
};

export type DictCompareResult = {
    a: DictComparePoint;
    b: DictComparePoint;
    /**
     * 고를 수 있는 시점(시각 순)
     */
    points: Array<DictComparePoint>;
    rows: Array<DictCompareRow>;
    sum: DictCompareSum;
    /**
     * dictCompareSummary — ‘<n>개 항목 · 추가 <a> · …’
     */
    summary: string;
    total: number;
    truncated: boolean;
    /**
     * a ≥ b면 DICT_COMPARE_TEXT.order, 그 밖 빈 문자열
     */
    why: string;
};

/**
 * @neodb/domain DictCompareRow
 */
export type DictCompareRow = {
    /**
     * A → B — 필드마다 첫 변경의 이전 값 → 마지막 변경의 새 값(‘ / ’로)
     */
    det: string;
    /**
     * 신청(결재 문서 id)
     */
    docs: Array<string>;
    item: string;
    itemId: string | null;
    /**
     * ApprovalItemKind(dict-changes 조각)
     */
    kind: string;
    last: string;
    /**
     * 변경 수
     */
    n: number;
    res: 'added' | 'added_retired' | 'changed' | 'retired' | 'archived';
};

export type DictCompareSum = {
    added: number;
    added_retired: number;
    archived: number;
    changed: number;
    retired: number;
};

/**
 * 이름 분해 요약(@neodb/rules DecompSummary)
 */
export type DictDecomp = {
    /**
     * 결합 약어(구분자 = 검수 기준 naming.sep, 엔터티 용어는 분류어 접미 포함 — 모르는 조각은 ?)
     */
    abbr: string;
    parts: Array<{
        /**
         * 단어 약어
         */
        abbr: string;
        /**
         * 승인된 단어인가(false = 신청 · 같은 묶음의 단어)
         */
        ok: boolean;
        /**
         * 단어
         */
        w: string;
    }>;
    /**
     * 1음절 분해 의심
     */
    sus: boolean;
    /**
     * 사전 · 신청 · 묶음 어디에도 없는 글자 묶음
     */
    unknown: Array<string>;
};

export type DictDomainFields = {
    /**
     * 허용값
     */
    allowed: string;
    dataType: string;
    domainClass: string | null;
    group: string | null;
    length: number | null;
    scale: number | null;
    security: DictSecurity;
    /**
     * 표현형식
     */
    showFmt: string;
    /**
     * 저장형식
     */
    storeFmt: string;
    unit: string;
};

export type DictExportRequest = {
    filters?: {
        [key: string]: unknown;
    };
    kind: DictBatchKind;
    q?: string;
    /**
     * filter = 사전 목록 필터 그대로 · org = 기관 사전 전체 · blank = 빈 양식(기준본 없음)
     */
    scope: 'filter' | 'org' | 'blank';
};

/**
 * @neodb/domain FieldRule
 */
export type DictFieldRule = {
    /**
     * 허용 글자 종류 — null = 제한 없음
     */
    chars: Array<'hangul' | 'upper' | 'lower' | 'digit' | 'space'> | null;
    lvl: DictRuleLevel;
    max: number | null;
    min: number | null;
    noDoubleSep: boolean;
    noLeadDigit: boolean;
    noReserved: boolean;
    /**
     * 허용 특수문자 — 'all' = 전체
     */
    special: Array<string> | 'all';
};

/**
 * 사전 상세 이력 한 줄(F-823 · F-401 — 원천 appr.doc_items status applied · appr.documents.done_at). 끝난 변경만이라 열람 필터가 없다(결재 중 내용은 pending)
 */
export type DictHistoryEntry = {
    /**
     * 반영 뒤 값(신청 값 — before와 같은 규칙: 빈 문자열 ≠ null ≠ 칸 없음). 내부 표시 칸은 뺀다
     */
    after: {
        [key: string]: unknown;
    } | null;
    /**
     * 반영 시각(문서 done_at)
     */
    at: string;
    /**
     * 반영 전 값(사전 상세와 같은 camelCase 칸). 칸 값의 빈 문자열("")과 null은 다르다 — 빈 문자열 = 값을 비운 칸, null = 값 없음(NULL 열), 칸이 없음 = 그 칸은 바뀌지 않음. 추가는 null
     */
    before: {
        [key: string]: unknown;
    } | null;
    /**
     * 처리자 ID(마지막 승인)
     */
    by: string | null;
    byName: string | null;
    /**
     * 신청번호
     */
    docId: string;
    /**
     * (선택 · T-P3-004 · F-437) 호출자가 그 결재 문서(docId)를 열람할 수 있는가(@neodb/rules canUserSeeDoc). false면 신청번호만 보이고 링크하지 않는다
     */
    docVisible?: boolean;
    /**
     * 반영 동작
     */
    op: 'add' | 'change' | 'retire' | 'delete';
    /**
     * 반영 구분 — 사용자 변경 승인 · 데이터 보완(변경 내역 DictChange.origin과 같음). 선택 칸
     */
    origin?: 'approved' | 'direct';
    /**
     * 실린 공표 차수 — 공표 기록(P3) 전까지 null. 선택 칸
     */
    pub?: number | null;
    /**
     * 문서 제목
     */
    title: string;
    /**
     * 반영 때 항목 버전(신청 기대 버전 — 없으면 after.ver)
     */
    ver: number | null;
    /**
     * 처리 사유 — 처리자(마지막 승인) 행의 사유, 비었으면 null(목업 dictionary.html 377 ‘· 사유: …’, D-091 덧붙임 24)
     */
    why: string | null;
};

export type DictItemDetail = {
    abbr: string;
    /**
     * kind = code일 때만
     */
    code: DictCodeFields | null;
    /**
     * 삭제 보관이면 삭제가 반영된 문서
     */
    deleteDoc?: {
        id: string;
        visible: boolean;
    } | null;
    description: string;
    /**
     * kind = domain일 때만
     */
    domain: DictDomainFields | null;
    /**
     * 공통 항목의 판(기관 항목은 null)
     */
    editionVer: string | null;
    /**
     * 제정차수 원문
     */
    enactRound: string;
    /**
     * 영문명
     */
    eng: string;
    /**
     * 금칙어
     */
    forbidden: Array<string>;
    /**
     * 변경 이력 — 이 항목에 반영된 사전 문서 항목(최신 먼저 50건, F-823 · F-401). 처리 사유 why(D-091 덧붙임 24)
     */
    history: Array<DictHistoryEntry>;
    id: string;
    kind: DictKind;
    life?: DictLife;
    name: string;
    /**
     * 진행 중 신청 · 예약 — 지금 빈 배열. T-P2-201(item_reservations · 결재 문서)이 채운다
     */
    pending: Array<{
        [key: string]: unknown;
    }>;
    /**
     * 연관 탭 건수
     */
    relatedTotal?: number;
    relations: DictRelations;
    /**
     * 적용 범위(다섯 종류 모두 — BH-dictionary-069 · 105 · 118, D-073 · F-693). common = 기관 공통 · system = 시스템 전용. 코드는 code.scope와 같은 값. 변경 신청 after.scope · targetSystem의 원본(@neodb/rules finalDictScope). 선택 칸(T-P3-007)
     */
    scope?: 'common' | 'system';
    src: DictSrc;
    status: DictStatus;
    /**
     * 이음동의어
     */
    synonyms: Array<string>;
    /**
     * 대상 시스템 코드 — scope = system이면 값, common이면 null(코드는 code.targetSystem과 같은 값). 선택 칸(T-P3-007)
     */
    targetSystem?: string | null;
    /**
     * kind = term일 때만(엔터티 용어는 null — 도메인 · 허용값이 없다)
     */
    term: DictTermFields | null;
    updatedAt: string;
    /**
     * 삭제 담기 영향 나눔(목업 dictionary.html 502 · app.js 689 termImpact — ‘작업본 n곳 · 결재 중 n건 · 확정본 n버전’, F-802). usageTotal과 같은 조회 범위(model.view 밖 시스템은 세지 않는다). 선택 칸(T-P3-007)
     */
    usageSplit?: {
        /**
         * 이 항목을 쓰는 확정본 모델 버전 수(영역 · 버전마다 하나)
         */
        confirmed: number;
        /**
         * 이 항목을 쓰는 모델을 담은 결재 중 모델 문서 수
         */
        review: number;
        /**
         * 작업본(편집 중 버전)에서 이 항목을 쓰는 사용 컬럼 수 — 컬럼(속성)마다 한 곳, 같은 영역의 두 컬럼 = 2(영역 수가 아님, 목업 app.js 686 ~ 689 termImpact · F-802). 엔터티 용어는 엔터티마다 한 곳. 계산 = @neodb/rules dictUsageSplit
         */
        work: number;
    };
    /**
     * 호출자가 볼 수 있는 사용처 전체 수(usages는 50건까지 — 넘으면 이 수로 ‘외 n건’). 조회 범위 밖 시스템은 세지 않는다. 검색 항목의 use와 같은 규칙. 선택 칸(T-P2-G6F15 수정 1)
     */
    usageTotal?: number;
    /**
     * 사용처 — 이 항목을 쓰는 모델 속성 · 엔터티(위치 순: 시스템 · 영역 · 엔터티 · 이름). 영역마다 가장 새 버전만(작업본이 있으면 작업본) · 지운 영역 제외 · 조회 범위(model.view) 밖 시스템의 행은 목록 · 건수에서 뺀다(존재가 드러나지 않게 — 설계 §13.2). 상세에는 50건까지 싣고 볼 수 있는 전체 수는 usageTotal. 쓰는 곳이 없으면 빈 배열(‘저장된 작업 모델에서 쓰지 않습니다(안 씀)’ — 목업 dictionary.html 350줄, BH-dictionary-058 · FB-5). 채움 = T-P2-G6F11
     */
    usages: Array<DictUsage>;
    /**
     * 항목 버전 — 수정 신청 · 예약의 기대 버전(§13.4)
     */
    ver: number;
    /**
     * kind = word일 때만
     */
    word: DictWordFields | null;
};

/**
 * 추가 · 변경 · 미사용 · 삭제
 */
export type DictItemOp = 'add' | 'change' | 'retire' | 'delete';

export type DictItemRef = {
    /**
     * 영문약어(도메인은 빈 문자열)
     */
    abbr: string;
    id: string;
    kind: DictKind;
    name: string;
};

/**
 * 사전 항목 종류 — 엔터티 용어(entity-term)는 도메인이 없다(ST-R06)
 */
export type DictKind = 'word' | 'domain' | 'term' | 'entity-term' | 'code';

/**
 * 유효 · 사용 중지 · 삭제 보관(V0)
 */
export type DictLife = 'active' | 'retired' | 'archived';

/**
 * 결재선 미리보기(신청 패널 — 목업 dictionary.html 481줄, BH-dictionary-191 · MD-20 · MD-41) — 수 · 여부만, 사람 이름 · 계정은 싣지 않는다. 화면 문구: ‘DA 승인 · 필수 · 템플릿 · DA 역할 {da}명 중 먼저 처리’, final이 true일 때만 ‘최종 승인 (기관 담당자) · 기관 설정 사용 중 · 기관 담당자 역할 {finalN}명’. 읽는 때의 값이다 — 실제 결재선은 신청할 때 서버가 @neodb/rules lineFor로 다시 정한다(자기 승인이면 최종 단계가 붙을 수 있다). 선택 칸(T-P2-G6F15)
 */
export type DictLinePreview = {
    /**
     * 사전 신청 DA 단계를 처리할 수 있는 사람 수(appr.da — 쓸 수 있는 계정만)
     */
    da: number;
    /**
     * 사전 신청 최종 승인 단계 사용(기관 결재 정책 finalDict)
     */
    final: boolean;
    /**
     * 최종 승인을 처리할 수 있는 사람 수(appr.final — 쓸 수 있는 계정만). final이 false면 0
     */
    finalN: number;
};

/**
 * 사전 준비도(BH-import-excel-089 · domain DictReadiness)
 */
export type DictReadiness = {
    /**
     * 결재 진행 중(da · biz · final) 사전 문서 중 단어 · 용어 추가 항목이 있는 문서 수 — 부른 사람이 볼 수 있는 문서만(rules canUserSeeDoc)
     */
    pendAdds: number;
    /**
     * 사용 중 용어(공통표준 + 기관)
     */
    terms: number;
    termsOrg: number;
    /**
     * 사용 중 단어(공통표준 + 기관)
     */
    words: number;
    /**
     * 그중 기관
     */
    wordsOrg: number;
};

export type DictRelated = {
    /**
     * 계산한 때
     */
    at: string;
    /**
     * 재검토 수
     */
    bad: number;
    /**
     * 용어의 도메인이 사전에 없을 때 같은 이름의 도메인 후보
     */
    domainCandidates: Array<{
        id: string;
        name: string;
    }>;
    items: Array<DictRelatedRow>;
    total: number;
};

export type DictRelatedRow = {
    abbr: string;
    /**
     * 사전에 없는 항목이면 null
     */
    id: string | null;
    kind: DictKind;
    name: string;
    /**
     * 관계(‘이 단어를 쓰는 용어’ · ‘구성 단어’ · ‘도메인’ …)
     */
    relation: string;
    /**
     * 재검토 사유 — null이면 정상
     */
    why: string | null;
};

export type DictRelationList = {
    /**
     * 한 쪽(limit건) — 빈 검색은 이름순, 검색어가 있으면 순위순(D-032)
     */
    items: Array<DictItemRef>;
    total: number;
};

/**
 * 연관 — 단어: 그 단어를 쓰는 용어 · 형식단어면 같은 분류 도메인 / 용어 · 엔터티 용어: 구성 단어(순서) · 도메인 · 연결 코드 / 도메인: 그 도메인의 용어 · 코드 / 코드: 연결 용어 · 도메인 · domains(선택 칸 — F-306): 형식단어의 같은 분류 도메인 전부(여럿일 수 있어 domain 하나로는 못 싣는다 — 단어 상세는 domain = null, 이 목록에 싣는다)
 */
export type DictRelations = {
    codes: DictRelationList;
    domain: DictItemRef | null;
    domains?: DictRelationList;
    terms: DictRelationList;
    words: DictRelationList;
};

export type DictRequestItem = unknown & {
    abbr?: string;
    /**
     * 신청 값(영문명 · 설명 · 이음동의어 · 금칙어 · 타입 등 — 신청 검사가 본다, 키 = 사전 상세와 같은 camelCase). 반영 칸 표 = @neodb/rules DICT_AFTER_FIELDS(신청 검사 · 반영이 같은 표 — 표에 없는 키는 반영하지 않는다), 칸 형식 = dictAfterProblems(정수 칸은 0 ~ 2147483647 — F-402). 적용 범위(BH-dictionary-069 · 105 · 118, D-073 · F-693 · F-801): 다섯 종류 모두(단어 · 용어 · 엔터티 용어 · 도메인 · 코드) scope(common | system) · targetSystem(시스템 코드 — system이면 필수, common이면 null)을 싣는다 — 각 표의 scope · target_system(0022)에 반영된다. 최종 값 = @neodb/rules finalDictScope(빈 값 → 신규 common · 변경은 원본), 판정 = dictScopeProblems(신청 · 반영 같은 함수 — F-414). 도메인은 groupId · classId(도메인 그룹 · 분류 id — F-398)도 반영 칸이다. 종류별 칸 · 형식(F-387 · T-P3-004): kind에 맞는 DictAfter* 스키마(allOf if/then — 다른 종류의 칸은 그 종류에서 보지 않는다).
     */
    after?: DictAfterWord | DictAfterDomain | DictAfterTerm | DictAfterEntityTerm | DictAfterCode;
    /**
     * 용어: 도메인 이름
     */
    dom?: string;
    /**
     * 이름 · 약어 한쪽만 중복일 때 허용 사유(MD-01 📝)
     */
    dupReason?: string;
    /**
     * 변경 · 미사용 · 삭제: 대상 항목 ID(필수)
     */
    itemId?: string;
    /**
     * 변경 · 미사용 · 삭제: 읽을 때 항목 버전(기대 버전, 필수)
     */
    itemVer?: number;
    /**
     * 문서 안 항목 키
     */
    key: string;
    kind: DictKind;
    name: string;
    op: DictItemOp;
    /**
     * 용어 · 엔터티 용어: 분해한 단어 이름(의존 판정)
     */
    parts?: Array<string>;
};

/**
 * conflict: keep(현재 값 유지, 기본) · file(파일 값으로 변경 신청) / missing: unuse(미사용 신청 — unuseWhy 필요)
 */
export type DictRowChoice = 'keep' | 'file' | 'unuse';

/**
 * 행 분류(domain DICT_ROW_STATES · 라벨 · 색은 DICT_ROW_STATE_META)
 */
export type DictRowState = 'new' | 'chg' | 'same' | 'waitSame' | 'waitDiff' | 'conflict' | 'pick' | 'pre' | 'err' | 'missing';

/**
 * domain DICT_ROW_FIELDS — 종류마다 쓰는 칸만(용어 abbr · 도메인 name은 계산 값)
 */
export type DictRowValues = {
    abbr?: string;
    desc?: string;
    dg?: string;
    dom?: string;
    eng?: string;
    grp?: string;
    len?: string;
    name?: string;
    nm?: string;
    ord?: string;
    scale?: string;
    type?: string;
    v?: string;
};

/**
 * 규칙 등급 — off는 아무 말도 하지 않는다
 */
export type DictRuleLevel = 'block' | 'warn' | 'off';

export type DictSearchItem = {
    abbr: string;
    /**
     * 코드값 수(목업 std-common.html 230줄 vals.length — 사용 중지 코드값 포함 전체) — 공통 행정표준코드 행(kind=code · src=common)에만. 선택 칸(T-P4-001 · F-1262, BH-std-common-004)
     */
    codeValueCount?: number;
    description: string;
    /**
     * 도메인 행의 형식 — ‘{그룹} · 타입(길이)’(목록 ‘도메인 / 형식’ 열, BH-dictionary-043). 도메인 행에만 있다. 선택 칸(T-P3-048)
     */
    domainFormat?: string;
    /**
     * 용어 · 코드의 도메인 이름(그 밖은 null)
     */
    domainName: string | null;
    /**
     * 제정차수 원문(목업 cha — 기관 제정 차수 배지 · 필터 fcha, BH-dictionary-001 · 219 · F-819). 원문 그대로(숫자는 @neodb/rules enactRoundNo). 선택 칸(T-P3-007)
     */
    enactRound?: string;
    /**
     * 영문명(목록 ‘영문명·설명’ 열 — 목업 dictionary.html 95 · 318줄 it.eng, BH-dictionary-213 · F-814). 선택 칸(T-P3-007)
     */
    eng?: string;
    /**
     * 검색어가 이 항목의 금칙어와 일치하면 그 금칙어, 아니면 null(검색어 없음 포함) — 화면 문구 ‘‘{금칙어}’ 대신 이 표준을 쓰세요’(빨간 글씨), 일치한 표준은 목록 맨 위(목업 318줄 m.t === 금칙어, BH-dictionary-025 · MD-01). 선택 칸(T-P2-G6F15)
     */
    forbidHit?: string | null;
    /**
     * 사전 항목 ID. 승인 전 새 이름(내 신청 중 st=mine의 추가 신청 — ver 0)은 사전 항목이 아니라 ‘add:{문서번호}:{항목 key}’(F-1043)
     */
    id: string;
    kind: DictKind;
    /**
     * 생애 — archived(삭제 보관)는 검색어가 있을 때만 목록에 나온다(BH-dictionary-033)
     */
    life?: DictLife;
    /**
     * 연결 용어 수 — 이 코드를 쓰는 용어(사용 중지 제외) 수(목업 c.terms.length) · 공통 행정표준코드 행에만. 선택 칸(T-P4-001)
     */
    linkedTermCount?: number;
    name: string;
    /**
     * 소관기관(dict.codes.org_name) — 표기 없으면 null(화면 ‘—’) · 공통 행정표준코드 행에만. 선택 칸(T-P4-001)
     */
    orgName?: string | null;
    /**
     * 원문이 코드값 일부만 실음(‘원문 일부’ 배지 — dict.codes.partial) — 공통 행정표준코드 행에만. 선택 칸(T-P4-001)
     */
    partial?: boolean;
    /**
     * 진행 중 신청(결재 중 문서 · 예약)이 이 항목에 걸려 있는지(‘신청 중’ 보조 글씨 · 체크 칸 흐림 — 목업 276 · 318줄, BH-dictionary-058 · 061). 문서를 볼 수 없어도 여부는 싣는다(같은 항목을 또 신청할 수 없다는 사실은 알려야 하므로 — BE 결정 TP2201b-01과 같음). 선택 칸(T-P2-G6F15)
     */
    pending?: boolean;
    /**
     * 그 진행 중 신청의 신청번호 — 호출자가 그 문서를 볼 수 있을 때만(@neodb/rules canUserSeeDoc), 볼 수 없거나 진행 중 신청이 없으면 null(신청번호 · 신청자를 드러내지 않는다 — 설계 §13.2). 체크 칸 흐림 이유: 번호가 있으면 ‘{신청번호} 진행 중’, null이면 ‘다른 신청이 진행 중’. 선택 칸(T-P2-G6F15)
     */
    pendingDoc?: string | null;
    /**
     * 내가 올린 진행 중 신청이 이 항목에 걸려 있는지(‘내 신청’ 배지 — 목업 274 · 318줄 myPend, BH-dictionary-058). 선택 칸(T-P2-G6F15)
     */
    pendingMine?: boolean;
    /**
     * 적용 범위 — 다섯 종류 모두(단어 · 용어 · 엔터티 용어 · 도메인 — 0022, 코드 — dict.codes.scope · D-073 · F-693). common = 기관 공통 · system = 시스템 전용(‘{시스템} 전용’ 배지 — 목업 318줄, BH-dictionary-058 · 069). 선택 칸(T-P2-G6F15 · T-P3-007)
     */
    scope?: 'common' | 'system';
    /**
     * 참조 서명(T-P6-302b · D-188 · F-696, model-doc TermSig 모양) — 용어 · 단어(wordIds 순서) · 도메인 · 분류 · 그룹 id + 판 해시 h(@neodb/rules termSigHash). 화면이 용어를 연결할 때(사전 끌어 놓기 · 자동완성 확정) 속성 sig로 그대로 기록한다. 선택 칸 — kind=term 행에만(채우는 구현은 T-P6-302c)
     */
    sig?: {
        cls?: string;
        dom?: string;
        grp?: string;
        h: string;
        term: string;
        words?: Array<string>;
    };
    src: DictSrc;
    status: DictStatus;
    /**
     * 보완 담음 — 호출자가 고르는 중인(제출 · 버림 전) 공통표준 묶음에 이 코드의 코드값 보완(commonBatchesSetSupplement)이 있음(목업 supp[c.id] ‘보완 담음’ 배지). 다른 사람의 묶음은 보지 않는다 · 공통 행정표준코드 행에만. ‘신청 중’ 표시는 기존 pending 칸. 선택 칸(T-P4-001)
     */
    supplemented?: boolean;
    /**
     * 적용 범위가 system일 때 대상 시스템 코드, common이면 null(다섯 종류 모두 — target_system). 선택 칸(T-P2-G6F15 · T-P3-007)
     */
    targetSystem?: string | null;
    /**
     * 변경일(목록 ‘변경일’ 열 — 목업 dictionary.html 95 · 318줄 it.dt, BH-dictionary-058). 상세 updatedAt과 같은 값. 선택 칸(T-P2-G6F15)
     */
    updatedAt?: string;
    /**
     * 사용 여부(목록 ‘사용 여부’ 열 — 1 이상이면 ‘사용 중 {n}’ 배지, 0이면 ‘안 씀’ — 목업 318줄 usageOf, FB-5). 이 항목을 쓰는 모델 컬럼 수 — 저장된 작업 모델 기준 계산값이고, 호출자가 볼 수 있는 영역(시스템)의 컬럼만 센다(설계 §13.2 — 조회 범위 밖은 세지 않는다). 상태 칸 status(active = 유효 · retired = 사용 중지 — FB-5 이름)와는 다른 값이다. 선택 칸(T-P2-G6F15)
     */
    use?: number;
    /**
     * 항목 버전. 0 = 승인 전(내 신청 중 st=mine의 추가 신청 — F-1043)
     */
    ver: number;
};

export type DictSearchPage = {
    /**
     * 목록 머리 집계(T-P4-001 · F-1262, BH-std-common-006 ~ 008) — kind=code · src=common 응답에만(다른 검색에는 없음). 모집단 = **호출자가 열람할 수 있는** 공통 행정표준코드 전체(TP4001-02 — 열람할 수 없는 시스템의 시스템 전용 코드는 사전 목록 · 상세와 같은 기준으로 빼고 센다. 숨긴 코드는 codes · partial · full · linkedTerms · orgs 어디에도 들어가지 않는다 — @neodb/rules commonCodeSummary(codes, { hideSystems })). 그 결과를 검색어 · 소관기관 · 원문 조건과 상관없이 집계하므로 같은 열람 범위면 늘 같은 값(소관기관 고르기 건수 · 원문 칩 건수 · ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’ · 조건이 있으면 ‘{codes}종 중 {total}종’). 선택 칸
     */
    commonCodeSummary?: CommonCodeSummary;
    items: Array<DictSearchItem>;
    /**
     * 적용한 검색 모드(planSearch) — 화면 안내용
     */
    mode: 'all' | 'prefix' | 'contains';
    /**
     * 다음 쪽 cursor(빈 검색만 — 이름 · 종류 · id 키셋) — 마지막 쪽이거나 검색어가 있으면 null(D-032)
     */
    nextCursor: string | null;
    /**
     * 총건수 — 검색어가 있으면 1,000까지만 센다
     */
    total: number;
    /**
     * true = 1,000건을 넘음(‘1,000건 이상 — 더 입력하세요’)
     */
    totalCapped: boolean;
};

/**
 * 도메인 보안 속성(ST-R10)
 */
export type DictSecurity = {
    encryptMethod: string | null;
    encrypted: boolean;
    personal: boolean;
    /**
     * 법정 근거 메모
     */
    privacyBasis?: string | null;
    /**
     * 개인정보 구분(T-P3-801 · D-111, @neodb/domain PRIVACY_KINDS) — 없음 · 일반 개인정보 · 고유식별정보 · 민감정보. 칸이 없으면 옛 칸으로 읽는다(domainSecurityOf)
     */
    privacyKind?: 'none' | 'general' | 'unique' | 'sensitive';
    protectLevel: string | null;
};

/**
 * 출처 — 공통(공통표준 판) · 기관
 */
export type DictSrc = 'common' | 'org';

/**
 * 상태 — 사용 · 폐기
 */
export type DictStatus = 'active' | 'retired';

export type DictTermFields = {
    /**
     * 허용값
     */
    allowed: string;
    showFmt: string;
    storeFmt: string;
};

/**
 * 사전 항목 사용처 한 줄(목업 app.js usageOf · dictionary.html usageHtml ‘위치 › 엔터티 · 컬럼’ — T-P2-G6F11 dict-usage.ts와 같은 모양). 판정 투영(설계 §13.3)에서 읽는 조회용 값
 */
export type DictUsage = {
    /**
     * 업무 영역 id
     */
    areaId: string;
    /**
     * 업무 영역 이름
     */
    areaName: string;
    /**
     * 결재 문서 번호 — state = review일 때 그 버전을 올린 진행 중 모델 결재 문서 번호(호출자가 볼 수 있는 문서 중 가장 최근, model-versions 사본 docId와 같은 규칙). 작업본 · 확정본 행은 null. 결재 중 사본을 볼 수 없는 사람(신청자 · 결재선 밖)에게는 그 행 자체가 없어 번호도 나오지 않는다(설계 §13.2). 삭제 영향 창 ‘결재 중’ 줄(목업 app.js 688 · BH-dictionary-216). 선택 칸(T-P3-040 · F-1069)
     */
    docId?: string | null;
    /**
     * 엔터티 id
     */
    entityId: string;
    /**
     * 엔터티 이름(없으면 빈 문자열)
     */
    entityName: string;
    /**
     * 속성 id(kind = entity면 엔터티 id)
     */
    itemId: string;
    /**
     * attr = 모델 속성(컬럼) · entity = 엔터티(테이블)
     */
    kind: 'attr' | 'entity';
    /**
     * 속성 이름(kind = entity면 엔터티 이름)
     */
    name: string;
    /**
     * 물리명(컬럼명 · 테이블명 — 없으면 빈 문자열)
     */
    phys: string;
    /**
     * 그 버전의 상태 — edit = 작업본 · review = 결재 중 · confirmed = 확정본(목업 ‘담기 전에 영향(작업본 · 결재 중 · 확정본)’)
     */
    state: 'edit' | 'review' | 'confirmed';
    /**
     * 시스템 코드
     */
    systemCode: string;
    /**
     * 모델 버전 — 영역마다 가장 새 버전
     */
    ver: number;
};

export type DictWordFields = {
    /**
     * 도메인 분류 이름
     */
    domainClass: string | null;
    entitySuffix: string | null;
    entityWord: boolean;
    /**
     * 형식단어
     */
    isFormat: boolean;
};

export type DomainClass = {
    description: string;
    domainCount: number;
    /**
     * 연결 형식단어(없으면 빈 글자) — domain_classes.format_word, 비어 있으면 이 분류를 가리키는 형식단어
     */
    fw: string;
    groupId: string;
    id: string;
    name: string;
    request: DomainClassRequestMark | null;
    src: 'common' | 'org';
    /**
     * active 유효 · retired 사용 중지
     */
    status: 'active' | 'retired';
    termCount: number;
    ver: number;
};

export type DomainClassDetail = {
    class: DomainClass;
    domains: Array<DomainRef>;
    group: {
        id: string;
        name: string;
        src: 'common' | 'org';
    };
    history: Array<DomainClassHistoryRow>;
    /**
     * 이 분류의 도메인을 쓰는 용어 — 전체 수는 class.termCount
     */
    terms: Array<DomainRef>;
};

/**
 * 반영된 신청 — 원천은 결재 문서 항목(appr.doc_items kind class)
 */
export type DomainClassHistoryRow = {
    at: string;
    by: Person;
    diff: Array<{
        after: string;
        before: string;
        field: 'name' | 'fw' | 'group' | 'description';
    }>;
    doc: string;
    op: 'add' | 'change' | 'retire';
    ver: number | null;
    /**
     * 사용 중지 사유 — 그 밖은 null
     */
    why: string | null;
};

/**
 * 결재 중인 새 분류 — 볼 수 없는 문서면 doc null · fw · description 빈 글자. 내 바구니의 새 분류는 화면이 더한다
 */
export type DomainClassPending = {
    description: string;
    doc: string | null;
    fw: string;
    groupId: string;
    name: string;
};

/**
 * 이 분류를 바꾸는 진행 중 신청
 */
export type DomainClassRequestMark = {
    /**
     * 신청번호 — 볼 수 없는 문서면 null
     */
    doc: string | null;
    op: 'change' | 'retire';
};

export type DomainGroup = {
    blocks: DomainGroupBlocks;
    classes: Array<DomainClass>;
    description: string;
    domainCount: number;
    id: string;
    name: string;
    rev: number;
    src: 'common' | 'org';
    /**
     * active 유효 · retired 사용 중지
     */
    status: 'active' | 'retired';
    termCount: number;
};

/**
 * 못 하는 이유(@neodb/rules domainGroupBlocks) — null이면 할 수 있다. 권한과 내 바구니는 화면이 더 본다
 */
export type DomainGroupBlocks = {
    edit: string | null;
    name: string | null;
    status: string | null;
};

export type DomainGroupConflict = DomainGroupStaleConflict | DomainGroupStateConflict | DomainGroupNameConflict | SessionActorMismatchError;

export type DomainGroupCreateConflict = IdempotencyKeyConflict | DomainGroupNameConflict | SessionActorMismatchError;

export type DomainGroupDetail = {
    /**
     * 이름 순 200개까지 — 전체 수는 group.domainCount
     */
    domains: Array<DomainRef>;
    group: DomainGroup;
    /**
     * 최근 순
     */
    log: Array<DomainGroupLogRow>;
};

export type DomainGroupList = {
    items: Array<DomainGroup>;
    pending: Array<DomainClassPending>;
};

export type DomainGroupLogRow = {
    act: 'add' | 'edit' | 'retire' | 'reuse';
    at: string;
    by: Person;
    /**
     * 바뀐 칸 [전, 후]
     */
    detail: {
        [key: string]: [
            string,
            string
        ];
    };
    target: string;
    why: string;
};

/**
 * 같은 이름의 그룹(대소문자 무시) — field name
 */
export type DomainGroupNameConflict = {
    code: 'CONFLICT_DUPLICATE';
    detail: {
        reason: 'name';
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * @neodb/domain checkDomainGroupBody — 셋 다 필수
 */
export type DomainGroupRequest = {
    description: string;
    name: string;
    why: string;
};

/**
 * 지금 rev
 */
export type DomainGroupStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        rev: number;
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * common 공통 그룹 · name_locked 묶인 분류 · 도메인이 있어 이름 잠김 · in_use 사용 중인 분류 · pending 신청 중인 분류 · same 바뀐 것 없음
 */
export type DomainGroupStateConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        reason: 'common' | 'name_locked' | 'in_use' | 'pending' | 'same';
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * @neodb/domain checkDomainGroupStatusBody
 */
export type DomainGroupStatusRequest = {
    /**
     * active 유효 · retired 사용 중지
     */
    status: 'active' | 'retired';
    why: string;
};

export type DomainRef = {
    id: string;
    name: string;
};

/**
 * 쓰지 않은 값과 출처 행(26 §3-1 · A-5)
 */
export type DraftAlt = {
    at: SourceAt;
    value: string;
};

export type DraftColumn = {
    at: SourceAt;
    defaultValue: string | null;
    desc: string | null;
    fkCand: {
        column: string | null;
        table: string;
    } | null;
    len: string | null;
    logical: string;
    phys: string;
    pk: boolean;
    required: boolean;
    scale: string | null;
    t: string;
};

export type DraftTable = {
    at: SourceAt;
    columns: Array<DraftColumn>;
    desc: string | null;
    /**
     * 다른 행의 다른 설명(목업 xDiff.d)
     */
    descAlts: Array<DraftAlt>;
    /**
     * 채택한 첫 행 값
     */
    logical: string;
    /**
     * 다른 행의 다른 논리명(목업 xDiff.n)
     */
    logicalAlts: Array<DraftAlt>;
    phys: string;
};

export type EditionCompare = {
    counts: {
        add: number;
        change: number;
        retire: number;
    };
    items: Array<{
        change: CommonChange;
        fields: CommonFields;
        id: string;
        kind: CommonKind;
        name: string;
    }>;
    nextCursor: string | null;
};

export type EditionItem = {
    abbr: string;
    id: string;
    kind: CommonKind;
    name: string;
    retired: boolean;
    values: {
        [key: string]: unknown;
    };
};

export type EditionItemPage = {
    items: Array<EditionItem>;
    nextCursor: string | null;
};

/**
 * 판 표기(domain COMMON_VER_RE)
 */
export type EditionVer = string;

export type EntityLibrary = {
    items: Array<LibraryEntry>;
    refCopy: 'full';
    rule: 'source-latest-confirmed-lib-flag';
    systemCode: string;
};

/**
 * 옮기기 거절 오류의 detail — side = 이유가 원본(source) · 대상(target) 영역 중 어디 것인지, msg = 목업 문구(domain entityMoveGate)
 */
export type EntityMoveDeny = {
    areaId: string;
    msg: string;
    reason: EntityMoveDenyReason;
    side: 'source' | 'target';
};

/**
 * @neodb/domain ENTITY_MOVE_DENY_REASONS — 오류 코드 · 문구는 ENTITY_MOVE_DENY
 */
export type EntityMoveDenyReason = 'not_found' | 'ref_entity' | 'same_area' | 'other_system' | 'no_edit' | 'archived' | 'review' | 'confirmed' | 'work_done' | 'source_unsaved';

export type EntityMoveImpact = {
    /**
     * 함께 옮겨지는 속성 수
     */
    attrs: number;
    /**
     * 끊기는 관계 — 이 영역에 남는 엔터티와의 관계
     */
    cutRelations: Array<{
        from: {
            id: string;
            name: string;
        };
        relId: string;
        to: {
            id: string;
            name: string;
        };
    }>;
    /**
     * 끊기는 관계의 FK 속성 — 일반 속성으로 남는다(X-02)
     */
    fkToPlain: Array<{
        attrId: string;
        attrName: string;
        entityId: string;
        entityName: string;
    }>;
    /**
     * 이 엔터티를 참조하는 다른 작업 중 영역 — 참조가 새 원본을 따라간다
     */
    refsFollow: Array<AreaRef>;
    /**
     * 잠긴(결재 중 · 확정본) · 작업 완료 영역 — 다음 버전에서 갱신
     */
    refsLater: Array<AreaRef>;
    /**
     * 함께 옮겨지는 자기 참조 관계 수(FK 묶음 이름이 대상과 겹치면 바꿈)
     */
    selfRelations: number;
    /**
     * 대상 영역에 이 엔터티의 참조 사본이 있으면 그 id — 실체로 바뀌고 관계가 그대로 이어진다(X-03)
     */
    targetRef: {
        entityId: string;
    } | null;
    to: string;
};

export type EntityMovePlan = {
    /**
     * 원본 작업본 서버 순번 — 옮기기 요청에 그대로
     */
    baseSeq: number;
    entity: {
        attrs: number;
        id: string;
        name: string;
        phys: string;
    };
    impact: EntityMoveImpact | null;
    targets: Array<EntityMoveTarget>;
};

export type EntityMoveRequest = {
    /**
     * 화면이 저장 확인한 원본 서버 순번(move-plan의 baseSeq) — 다르면 409 CONFLICT_STALE_REVISION
     */
    baseSeq: number;
    /**
     * 대상 업무 영역 id
     */
    to: string;
};

export type EntityMoveResult = {
    /**
     * change_batches(kind move) id — 두 영역에 한 행씩
     */
    batches: {
        source: string;
        target: string;
    };
    cut: number;
    /**
     * 원본에서의 id
     */
    entityId: string;
    fkToPlain: number;
    fromAreaId: string;
    /**
     * 대상에서의 id — 같은 id(대상에 같은 id가 있으면 새 id, 참조 사본이 있었으면 그 id — X-03)
     */
    newEntityId: string;
    refsFollowed: Array<AreaRef>;
    refsLater: Array<AreaRef>;
    toAreaId: string;
};

export type EntityMoveTarget = {
    areaId: string;
    msg: string | null;
    name: string;
    ok: boolean;
    reason: EntityMoveDenyReason | null;
};

/**
 * 공식 ERD 렌더 입력(@neodb/domain ErdRenderInput) — web 인쇄 전용 화면(/print/erd/:exportId)이 그린다. 인쇄 화면은 세션이 없어 사본 API를 부를 수 없으므로 그 사본 본문(model)을 함께 싣는다(D-096)
 */
export type ErdRenderInput = {
    areaId: string;
    basis: 'confirmed' | 'review';
    /**
     * 결재 문서 id — 없으면 null
     */
    docId: string | null;
    /**
     * 선택한 테이블 — null = 업무 영역 전체
     */
    entityIds: Array<string> | null;
    exportId: string;
    format: 'pdf' | 'png' | 'svg';
    /**
     * 그릴 모델(D-096 · @neodb/domain ErdRenderModel) — snapshotHash 사본 본문의 엔터티 · 관계 · 보기 배치 · extra를 그대로(선택 범위로 거르지 않은 원본 — 화면이 entityIds로 거른다). 칸 모양은 @neodb/model-doc 스냅샷과 같다
     */
    model: {
        /**
         * 엔터티(속성 포함 — 참조 사본 ref · 지운 항목 del도 원본 그대로)
         */
        entities: Array<{
            [key: string]: unknown;
        }>;
        /**
         * 표준 표시 등 extra — 없으면 null
         */
        extra: {
            [key: string]: unknown;
        } | null;
        relations: Array<{
            [key: string]: unknown;
        }>;
        /**
         * 보기 — 엔터티 위치 · 크기 배치
         */
        views: Array<{
            [key: string]: unknown;
        }>;
    };
    options: ErdRenderOptions;
    snapshotHash: string;
    /**
     * 표제란 [이름, 값] 줄(목업 erdTitle — 시스템 › 영역 · 버전 · 승인)
     */
    titleBlock: Array<[
        string,
        string
    ]>;
    ver: number;
};

/**
 * 공식 ERD 렌더 결과(@neodb/domain ErdRenderMeta · outputs.exports.render_meta) — worker가 done으로 바꿀 때 채운다
 */
export type ErdRenderMeta = {
    heightMm: number;
    /**
     * PNG · SVG 픽셀 높이 — PDF는 null
     */
    heightPx: number | null;
    orient: 'landscape' | 'portrait';
    /**
     * 쪽 수(PDF) — PNG · SVG는 1
     */
    pages: number;
    paper: 'A4' | 'A3' | 'A2' | 'A1';
    /**
     * ERD 렌더러 판(@neodb/domain ERD_RENDERER_VER)
     */
    rendererVer: number;
    widthMm: number;
    /**
     * PNG · SVG 픽셀 너비 — PDF는 null
     */
    widthPx: number | null;
};

/**
 * 공식 ERD 옵션(@neodb/domain ErdRenderOptions) — 빠진 칸은 기본값 A3 · landscape · logical(목업 미리보기 ‘논리 ERD · A3 가로 1쪽’)
 */
export type ErdRenderOptions = {
    /**
     * 표기 — logical 논리 ERD · physical 물리 ERD(물리명 · 타입)
     */
    notation?: 'logical' | 'physical';
    /**
     * 방향 — landscape 가로 · portrait 세로
     */
    orient?: 'landscape' | 'portrait';
    /**
     * 용지(ISO 216)
     */
    paper?: 'A4' | 'A3' | 'A2' | 'A1';
};

export type Export = {
    appendix?: {
        dropped: {
            rate?: ExportAppendixWhy;
            unmap?: ExportAppendixWhy;
        };
        rate: boolean;
        unmap: boolean;
    };
    areaId: string;
    at: string;
    basisKind: 'confirmed' | 'review';
    by: string;
    /**
     * 선택 칸(F-439) — 만든 사람 이름(by = 사용자 id). 계정이 지워졌으면 생략
     */
    byName?: string;
    bytes: number | null;
    dbms: 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL';
    docId: string | null;
    /**
     * 선택한 테이블(scope = pick) — null = 업무 영역 전체
     */
    entityIds: Array<string> | null;
    fileName: string;
    fileSha256: string | null;
    /**
     * 파일 형식 — T-P3-501 전 행(format 칸 비어 있음)은 그 종류의 첫 형식(ddl = sql, table_def = xlsx)
     */
    format: ExportFormat;
    id: string;
    kind: ExportKind;
    lineCount: number | null;
    namingTemplate: NamingTemplateRef;
    /**
     * scope · tables · comments · fk 등 만든 옵션. 만들기(exportsCreate)로 만든 행은 template · cover를 늘 싣는다(요청에 없으면 기본값 org · true — 만들기 결과 토스트 ‘{양식 이름}{ · 표지 포함}’, BH-outputs-019 · T-P4-001). DDL 내려받기 행에는 없다
     */
    options: {
        /**
         * 표지 포함
         */
        cover?: boolean;
        /**
         * 양식 — org 기관 양식 · basic 기본 양식(@neodb/domain EXPORT_TEMPLATE_NAME)
         */
        template?: 'org' | 'basic';
    };
    /**
     * 개인정보 컬럼 수(사유 필수 판단)
     */
    piiCols: number;
    preset: 'create' | 'alter' | null;
    reason: string | null;
    /**
     * ERD 렌더 결과 — erd가 done일 때만, 그 밖 null
     */
    renderMeta: ErdRenderMeta | null;
    rendererVer: number;
    snapshotHash: string;
    status: ExportStatus;
    systemCode: string;
    typeRulesVer: number;
    ver: number;
};

/**
 * 부록(OUT-R05) — rate 표준 준수율 요약(complianceOf — 모델 화면과 같은 계산) · unmap 미매핑 목록(rules complianceUnmapped · 열 UNMAPPED_HEADERS). 처음엔 꺼짐
 */
export type ExportAppendix = {
    /**
     * 표준 준수율 요약
     */
    rate?: boolean;
    /**
     * 미매핑 목록
     */
    unmap?: boolean;
};

/**
 * image 이미지 형식 · dupRate · dupUnmap 본문과 같은 결과(같은 결과 옵션 중복 제거 — OUT-R03)
 */
export type ExportAppendixWhy = 'image' | 'dupRate' | 'dupUnmap';

export type ExportCreate = {
    appendix?: ExportAppendix;
    /**
     * work · ended는 409 CONFLICT_STATE(내려받기와 같은 규칙)
     */
    basis?: 'confirmed' | 'review' | 'work' | 'ended';
    /**
     * 표지에 버전 · 확정일 · 승인자 넣기(목업 73줄 o-cover — 기본 켬, @neodb/domain EXPORT_COVER_DEFAULT). 만든 행의 options.cover에 남는다. 표지가 없는 형식(png · svg)은 값을 남기되 그리지 않는다
     */
    cover?: boolean;
    /**
     * 선택한 테이블의 엔터티 id(model-doc 안정 id — model-doc은 id 길이를 묶지 않으므로 여기서도 길이 상한 없음, 빈 문자열만 거절. 요청 크기는 API 본문 상한이 묶는다) — scope = pick일 때만, 1 ~ 2,000개(@neodb/domain EXPORT_PICK_MAX). 빠지면 400 VALIDATION_REQUIRED_SELECT(field entityIds) · 상한 넘음 · 중복 · 빈 문자열 id는 400 VALIDATION_FORMAT(detail.reason tooMany · duplicate · blank) · 고른 사본에 없거나 참조(ref) 엔터티면 400 VALIDATION_FORMAT detail { field: 'entityIds', reason: 'unknownEntities', ids: [없는 id] }
     */
    entityIds?: Array<string>;
    /**
     * ERD(erd)만 — 다른 종류에 보내면 400 VALIDATION_FORMAT(field erd)
     */
    erd?: ErdRenderOptions;
    /**
     * 파일 형식 — 없으면 그 종류의 첫 형식. 종류마다 만들 수 있는 형식(@neodb/domain EXPORT_KIND_SPECS — 목업 FMT): table_def = xlsx · pdf, compliance = xlsx, term_usage = xlsx, pii_cols = xlsx · pdf, erd = pdf · png · svg, model_review = xlsx, change_log = xlsx · html. 짝 밖이면 400 VALIDATION_FORMAT(detail { field: 'format', reason: 'format', allowed })
     */
    format?: ExportFormat;
    /**
     * 변경 이력(change_log)만 — 비교 기준 확정본 버전(없으면 직전 확정본). 다른 종류에 보내면 400 VALIDATION_FORMAT(field fromVer)
     */
    fromVer?: number;
    /**
     * 만들 산출물(worker 작업 — DDL은 POST …/ddl/download)
     */
    kind: 'table_def' | 'compliance' | 'term_usage' | 'pii_cols' | 'erd' | 'model_review' | 'change_log';
    /**
     * 내려받기 사유(R-14) — pii_cols는 늘, 그 밖은 산출물에 개인정보 컬럼이 들어가면 필수: table_def · 물리 ERD(erd.notation = physical — 물리명 · 타입 열 표시)(400 VALIDATION_REQUIRED_INPUT field reason, @neodb/domain exportNeedsReason). 논리 ERD는 사유를 받지 않아도 된다(열을 싣지 않음 — pii_cols 비움). 감사 기록에 남는다
     */
    reason?: string;
    /**
     * 범위 — area 업무 영역 전체(기본, entityIds를 보내면 400 VALIDATION_FORMAT detail { field: 'entityIds', reason: 'scopeArea' }) · pick 선택한 테이블(F-808 — 목업 outputs.html 118 ~ 127 트리 선택)
     */
    scope?: 'area' | 'pick';
    snap?: string;
    /**
     * 양식(T-P4-001 · F-1266, BH-outputs-019 — 목업 outputs.html 72줄 o-tpl) — org = 기관 양식(설정의 기관 산출물 양식) · basic = 기본 양식. 없으면 org(@neodb/domain EXPORT_TEMPLATE_DEFAULT). 만든 행의 options.template에 남는다
     */
    template?: 'org' | 'basic';
    ver?: number;
};

/**
 * 파일 형식(@neodb/domain EXPORT_FORMATS — 확장자와 같다)
 */
export type ExportFormat = 'sql' | 'xlsx' | 'pdf' | 'png' | 'svg' | 'html';

/**
 * 산출물 종류(@neodb/domain EXPORT_KINDS — DDL + 목업 outputs.html 카드 순서): ddl DDL · table_def 테이블 정의서 · compliance 표준 준수검사 결과 · term_usage 용어 사용 현황 · pii_cols 개인정보 컬럼 목록 · erd ERD(공식, 서버 렌더) · model_review 모델 검토 결과 · change_log 변경 이력. 개인정보 열(T-P3-801 — @neodb/domain EXPORT_PRIVACY_HEADERS · 값 @neodb/rules privacyCells): 개인정보 구분 · 암호화 · 출처 — pii_cols는 ‘테이블.컬럼’ 뒤에, table_def는 컬럼마다 더한다. 출처 = 도메인 상속(도메인명) · 직접 지정 · 직접 지정 · 사유 있음 · —
 */
export type ExportKind = 'ddl' | 'table_def' | 'compliance' | 'term_usage' | 'pii_cols' | 'erd' | 'model_review' | 'change_log';

export type ExportPage = {
    items: Array<Export>;
    nextCursor: string | null;
};

export type ExportStatus = 'queued' | 'running' | 'done' | 'failed';

export type GateB = {
    block: Array<GateBFinding>;
    counts: {
        block: number;
        relations: number;
        tables: number;
        warn: number;
    };
    warn: Array<GateBFinding>;
};

export type GateBFinding = {
    attrId?: string;
    entityId?: string;
    /**
     * 고칠 곳(BH-ddl-020) — model 모델에서 열기 · std 표준 맞추기(작업본만)
     */
    fix: 'model' | 'std' | null;
    /**
     * domain GATE_B_RULES
     */
    id: 'GB-SCOPE-SYS' | 'GB-EMPTY' | 'GB-TBL-PHYS' | 'GB-COL-PHYS' | 'GB-COL-TYPE' | 'GB-INVARIANT' | 'GB-NAME-LEN' | 'GB-RESERVED' | 'GB-RENAME-ORDER' | 'GB-RENAME-TMP' | 'GB-RENAME-DROPPED' | 'GB-IDENT' | 'GB-FK-SETNULL' | 'GB-POLICY' | 'GB-STD-EXC' | 'GB-STD-NONCOMP' | 'GB-FK-MISSING' | 'GB-READD';
    lvl: 'block' | 'warn';
    msg: string;
    relId?: string;
};

export type GlobalSearchDocHit = {
    id: string;
    step: 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';
    title: string;
    type: 'dict' | 'model';
};

export type GlobalSearchDocPage = {
    items: Array<GlobalSearchDocHit>;
    nextCursor: string | null;
};

export type GlobalSearchModelHit = {
    areaId: string;
    areaName: string;
    /**
     * null = 엔터티 줄
     */
    attrId: string | null;
    attrName: string | null;
    attrPhys: string | null;
    entityId: string;
    entityName: string;
    entityPhys: string;
    systemCode: string;
    ver: number;
};

export type GlobalSearchModelPage = {
    items: Array<GlobalSearchModelHit>;
    nextCursor: string | null;
};

export type GlobalSearchResult = {
    docs: GlobalSearchDocPage | null;
    models: GlobalSearchModelPage | null;
};

/**
 * @neodb/rules mapHeaders 열 하나(T-P2-301 공용)
 */
export type HeaderColumn = {
    header: string;
    index: number;
    key: string | null;
    /**
     * append = 설명에 덧붙이기(overrides 값 @desc+ — T-P4-101 · F-1315)
     */
    status: 'auto' | 'override' | 'ignored' | 'duplicate' | 'append';
};

export type HeaderMap = {
    columns: Array<HeaderColumn>;
    legacy: boolean;
    missing: Array<string>;
    req: string;
};

export type HomeAccount = {
    daysLeft: number;
    /**
     * 진행 중 내 신청 수(‘남은 일: 진행 중 신청’)
     */
    openRequests: number;
    until: string;
} | null;

export type HomeAreaRow = {
    id: string;
    name: string;
    /**
     * domain homeAreaNext + 검토 중이면 단계 · 머문 일 · 기한 넘김
     */
    next: {
        days: number | null;
        docId: string | null;
        /**
         * linkWait만 — 진행 중인 연결 신청 중 부른 사람이 볼 수 있는 문서 번호 전부(domain homeAreaNext · 목업 home.html 146줄 a.open). 볼 수 없는 신청만 있으면 빈 목록이고 docId는 null — 그래도 kind는 linkWait(submit으로 떨어지지 않는다, TP5001-05). 문구는 domain homeLinkWaitText
         */
        docIds?: Array<string>;
        kind: 'review' | 'next' | 'start' | 'empty' | 'align' | 'linkWait' | 'submit';
        late: boolean;
        step: 'da' | 'biz' | 'final' | null;
    };
    system: string;
};

export type HomeBlock = {
    /**
     * 유형(반려 사유 · 재검사 실패 규칙 · 사전 신청 검사 문제)
     */
    kind: string;
    /**
     * 문서 수
     */
    n: number;
    texts: Array<{
        docs: Array<string>;
        more: number;
        text: string;
    }>;
};

export type HomeDocRow = {
    days: number;
    id: string;
    /**
     * 기한(slaDays) 넘김 — 진행 중 문서만
     */
    late: boolean;
    step: 'da' | 'biz' | 'final' | 'rejected' | 'withdrawn';
    title: string;
    type: 'dict' | 'model';
};

export type HomeFlow = {
    /**
     * domain homeBottleneck
     */
    bottleneck: {
        avgDays: number;
        step: 'da' | 'biz' | 'final';
    } | null;
    done: number;
    /**
     * 반려 · 회수
     */
    ended: number;
    stages: Array<HomeFlowStage>;
} | null;

export type HomeFlowStage = {
    /**
     * 소수 첫째 자리
     */
    avgDays: number | null;
    n: number;
    step: 'da' | 'biz' | 'final';
};

export type HomeMyFix = {
    first: string | null;
    n: number;
};

export type HomeOrgLate = {
    n: number;
    top: Array<HomeDocRow>;
} | null;

export type HomeQueue = {
    /**
     * 그중 기한 넘김
     */
    late: number;
    /**
     * ‘나머지 N건 결재함에서 보기’
     */
    more: number;
    n: number;
    oldestDays: number | null;
    /**
     * 기한 넘김 먼저, 그 안에서 오래된 순
     */
    top: Array<HomeDocRow>;
} | null;

export type HomeSummary = {
    account: HomeAccount;
    areas: Array<HomeAreaRow>;
    asOf: string;
    /**
     * 막힘 사유 유형 상위 5(문서 수 순)
     */
    blocks: Array<HomeBlock> | null;
    flow: HomeFlow;
    /**
     * 모델러만 — 작업 중 영역의 끝나지 않은 연결 신청
     */
    linkPending: {
        /**
         * 첫 문서 번호(볼 수 있는 것)
         */
        first: string | null;
        n: number;
    } | null;
    myFix: HomeMyFix;
    /**
     * 진행 중 + 보완 필요(rejected · withdrawn) 내 신청 — 보완 필요 먼저
     */
    myLive: Array<HomeDocRow>;
    orgLate: HomeOrgLate;
    queue: HomeQueue;
    /**
     * DA만 — 재검사 실패 이력이 있는 진행 중 문서
     */
    recheckFail: {
        /**
         * 첫 문서 번호(볼 수 있는 것)
         */
        first: string | null;
        n: number;
    } | null;
    slaDays: number;
    /**
     * 진행 중 결재 상위 5건(오래된 순) — DA · 기관 담당자 · Admin
     */
    stale: Array<HomeDocRow> | null;
    viewOnly: HomeViewOnly;
};

export type HomeViewOnly = {
    /**
     * 감리만이면 true(‘감리 — 끝난 결재 문서’ · ‘감리 — 감사 로그 · 산출물’)
     */
    auditor: boolean;
    dictItems: number;
} | null;

/**
 * 멱등 키 충돌(apps/api 공용 IdempotencyInterceptor) — idempotency_key_reused = 같은 키로 다른 요청(본문 · 경로가 다름), idempotency_in_progress = 같은 키의 첫 요청이 아직 처리 중(끝난 뒤 같은 키로 다시 보내면 첫 응답을 그대로 받는다)
 */
export type IdempotencyKeyConflict = {
    code: 'CONFLICT_DUPLICATE';
    detail: {
        reason: 'idempotency_key_reused' | 'idempotency_in_progress';
    };
    field: 'Idempotency-Key';
    message: string;
    requestId?: string;
};

/**
 * domain ImportBasis — 판정 근거(§13.7). namingTemplateId · namingTemplateVer = catalog.systems의 명명 템플릿(naming_templates (id, ver)), typeMapRev = types.type_maps.rev(시스템 매핑이 없으면 null). editionVer · rulesVer · dictRev는 P3 사전 세대 전까지 null. 적용 직전 재판정에서 domain basisChanges로 비교한다
 */
export type ImportBasis = {
    dictRev: number | null;
    editionVer: number | null;
    namingTemplateId: string | null;
    namingTemplateVer: number | null;
    rulesVer: string | null;
    typeMapRev: number | null;
};

/**
 * domain ImportChoices
 */
export type ImportChoices = {
    asReference: Array<string>;
    revive: {
        [key: string]: 'revive' | 'new';
    };
    skipBlocked: boolean;
};

export type ImportIssue = {
    /**
     * domain IMPORT_ISSUE_CODES
     */
    code: string;
    col: string;
    lv: ImportIssueLevel;
    msg: string;
    n: number;
    params: {
        [key: string]: unknown;
    } | null;
    row: number;
    sheet: string;
    tablePhys: string | null;
    whole: boolean;
};

/**
 * domain IMPORT_ISSUE_LEVELS — 오류(막음) · 오류 · 제외 · 건너뜀 · 경고
 */
export type ImportIssueLevel = 'err' | 'excluded' | 'skip' | 'warn';

export type ImportIssuePage = {
    items: Array<ImportIssue>;
    nextCursor: string | null;
};

/**
 * domain INTAKE_STATUSES — reading → ready | failed → applying → applied → undone, 적용 전 버리기 = discarded
 */
export type ImportStatus = 'reading' | 'ready' | 'failed' | 'applying' | 'applied' | 'discarded' | 'undone';

/**
 * domain ImportStdEst — 사전 기준 표준 예상(T-P2-G6F18 · F-436 · BH-import-excel-090, 목업 import-excel.html 486 ~ 493줄 drawStd). 띠 ‘사전 기준 표준 예상 {round(term × 100 / cols)}%(가져올 컬럼 {cols}개 중 {term}개가 사전 용어) · 사전에 없는 용어(단어는 있음) {comb}개 · 미등록 단어 {unreg}개({unregWords} …) — 가져온 뒤 표준 맞추기 → 용어 자동분석’ + pend > 0이면 ‘결재 중인 단어 · 용어 추가 신청 {pend}건 — 승인 뒤 표준이 늘어납니다’. 표준률이 domain IMPORT_STD_EST_LOW(50) 미만이면 경고 띠 + [사전 엑셀 일괄]. 대상 = 반영 가능한 테이블(오류 · 중복 · 이미 있음 제외)의 컬럼. cols 0이면 띠 숨김 · summary.blocking > 0(파일 전체 막힘)이면 화면은 이 값 대신 ‘막힘(가져올 컬럼 0개)’. 사전 값은 기관 전체(dict.view 전체 공개)라 숨길 것이 없다. 단 pend는 호출자가 볼 수 있는 문서만 센다(설계 §13.2 — 집계에도 문서 열람 필터. 결재 열람 판정 canUserSeeDoc · docMatchesVisibility와 같은 규칙이라 신청자 · 결재선 등 열람 가능한 사람에게만 그 신청이 수에 든다) — 수만 내보낸다(제목 · 신청자 없음)
 */
export type ImportStdEst = {
    /**
     * 가져올 컬럼 수(반영 가능한 테이블의 컬럼)
     */
    cols: number;
    /**
     * 사전에 없는 용어(단어는 있음) — 용어는 없지만 단어로 모두 나뉘는 컬럼 수(rules decompose ok)
     */
    comb: number;
    /**
     * 호출자가 볼 수 있는(결재 열람 판정 canUserSeeDoc · docMatchesVisibility와 같은 규칙 — 설계 §13.2 집계에도 열람 필터) 결재 중인(LIVE_STEPS) 사전 신청 중 단어 · 용어 추가 항목이 있는 문서 수(U-23). 볼 수 없는 신청은 세지 않는다
     */
    pend: number;
    /**
     * 컬럼 이름이 사전 ‘사용’ 상태 용어와 같은 수(F-11 — 다른 상태 용어는 세지 않음)
     */
    term: number;
    /**
     * 미등록 단어 수 — 나뉘지 않은 컬럼들의 모르는 단어, 서로 다른 것만
     */
    unreg: number;
    /**
     * 미등록 단어 앞 5개(domain IMPORT_STD_EST_WORDS_MAX — 처음 나온 순). unreg > 5면 화면이 뒤에 ‘ …’
     */
    unregWords: Array<string>;
};

/**
 * 미리보기 요약 — 등록 가능 n · 등록 불가 n(중복 n) · 컬럼 n · 만들 관계 n · 막는 오류 n · 경고 n(26 §2 ④)
 */
export type ImportSummary = {
    blocking: number;
    columns: number;
    dup: number;
    errors: number;
    excluded: number;
    ok: number;
    relations: number;
    revived: number;
    skipped: number;
    tables: number;
    warns: number;
};

/**
 * domain IMPORT_TARGETS — 기본 new_area
 */
export type ImportTarget = 'new_area' | 'existing_area';

/**
 * 판정 기준(@neodb/domain JudgeBasis) — 작업본 순번(확정본이면 null) · 사전 · 타입 · 정책 세대(model.judge_gens) · 판정 규칙 판(JUDGE_RULES_VER)
 */
export type JudgeBasis = {
    dictGen: number;
    policyGen: number;
    rulesVer: number;
    srcSeq: number | null;
    typeGen: number;
};

/**
 * @neodb/domain JUDGE_HEAD_STATES — building 처음 만드는 중 · fresh 최신 · stale 세대가 올라 다시 판정 대기 · failed 계산 실패
 */
export type JudgeHeadState = 'building' | 'fresh' | 'stale' | 'failed';

export type JudgeRebuildAccepted = {
    /**
     * stale로 표시한 투영 머리 수(없는 머리는 502가 만들며 building)
     */
    heads: number;
    requestedAt: string;
    scope: 'all' | 'area' | 'version';
};

/**
 * 비우면 전체(모든 영역 · 버전), areaId만 주면 그 영역의 모든 버전, ver까지 주면 그 버전만
 */
export type JudgeRebuildRequest = {
    areaId?: string;
    ver?: number;
};

/**
 * @neodb/domain LibraryEntry
 */
export type LibraryEntry = {
    /**
     * 원본 영역 id — 공통 묶음이면 COMMON_GROUP_AREA(_common). 서버는 공통 묶음 행을 싣지 않는다(D-173 — 호환을 위해 남긴 값)
     */
    areaId: string;
    areaName: string;
    /**
     * 원본 최신 확정본 ver(없거나 공통 묶음 0)
     */
    base: number;
    common?: true;
    entityId: string;
    name: string;
    /**
     * 작업본에서만 등록(‘확정 대기’)
     */
    pending?: true;
    phys: string;
    /**
     * 원본 최신 확정본에 지금 등록 — 새로 가져올 수 있는 조건
     */
    reg: boolean;
    /**
     * ‘알림 <n>곳’
     */
    stale: number;
    /**
     * 작업본에서 해제(‘해제 대기’ — 확정까지 reg 유지)
     */
    unreg?: true;
    uses: Array<LibraryUse>;
};

export type LibraryRegisterResult = {
    areaId: string;
    entityId: string;
    lib: boolean;
    /**
     * registered 확정본에도 등록 · pending 확정 대기 · unreg_pending 해제 대기 · unregistered 해제
     */
    state: 'registered' | 'pending' | 'unreg_pending' | 'unregistered';
};

export type LibraryUse = {
    areaId: string;
    areaName: string;
    common?: true;
    /**
     * ‘갱신 필요’ — 원본 최신 확정본보다 옛 판
     */
    stale: boolean;
    /**
     * 참조한 원본 판(공통 묶음 0)
     */
    ver: number;
};

export type LogicalType = {
    ab: string;
    arg: 'n' | 'p,s' | 'f' | '';
    dbms: string | null;
    kind: 'std' | 'add' | 'dbms';
    name: string;
    /**
     * '공통' 또는 시스템 코드
     */
    scope: string;
    status: '사용' | '중지';
};

/**
 * T-P4-301 — 로그인 응답에 더하는 칸(302). 기한이 지났으면 pwChangeRequired true · 변경 전용 세션(다른 요청은 403 SESSION_PASSWORD_EXPIRED), 화면은 domain pwExpiredText(pwDays)
 */
export type LoginAuthFields = {
    /**
     * 새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님
     */
    pwChangeReason: 'temp' | 'expired' | null;
    pwDays: number;
};

export type LoginRequest = {
    id: string;
    password: string;
};

export type LoginResult = {
    ok: true;
    /**
     * 새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님
     */
    pwChangeReason: 'temp' | 'expired' | null;
    /**
     * 임시 비밀번호 · 비밀번호 기한 지남 — 바꾸기 전에는 비밀번호 변경만 된다
     */
    pwChangeRequired: boolean;
    pwDays: number;
};

/**
 * 이메일 중복 검사 결과 — taken = 다른 사용자가 쓰는 이메일(대소문자 무시)
 */
export type MailCheck = {
    /**
     * 검사한 값(앞뒤 공백 지움 · 소문자)
     */
    mail: string;
    taken: boolean;
};

export type MailTestResult = {
    /**
     * notify.mails id
     */
    mailId: string;
    to: string;
};

export type Me = {
    /**
     * 계정 인증(마이페이지 보안 — SSO 계정은 비밀번호를 기관 통합 인증에서 바꾼다)
     */
    auth: 'local' | 'sso';
    /**
     * 할 수 있는 권한 id(packages/rules PERMS)
     */
    can: Array<string>;
    id: string;
    kind: 'in' | 'out' | 'aud' | null;
    /**
     * 선택 칸(T-P3-045 · BH-_shell-039) — 내 메일
     */
    mail?: string;
    name: string;
    /**
     * 선택 칸(T-P3-045 · BH-_shell-039) — 내 소속(부서). 적지 않았으면 빈 글자
     */
    org?: string;
    /**
     * 비밀번호를 바꾼 지 며칠(rules passwordAge — 모르거나 SSO 계정이면 null)
     */
    pwAgeDays: number | null;
    /**
     * 새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님
     */
    pwChangeReason: 'temp' | 'expired' | null;
    pwChangeRequired: boolean;
    /**
     * 비밀번호 기한 일수(설정값 — 마이페이지 ‘N일마다 바꿉니다’)
     */
    pwDays: number;
    roleNames: Array<string>;
    roles: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
    session: SessionTiming;
    /**
     * 시스템 코드 목록 또는 ["전체"]
     */
    systems: Array<string>;
    /**
     * 사용 기한(YYYY-MM-DD)
     */
    until: string | null;
};

/**
 * T-P4-301 — /auth/me에 더하는 칸(302가 앱 문서에 싣는다). pwChangeRequired는 그대로 두고 이유를 더한다
 */
export type MeAuthFields = {
    /**
     * 계정 인증(마이페이지 보안 — SSO 계정은 비밀번호를 기관 통합 인증에서 바꾼다)
     */
    auth: 'local' | 'sso';
    /**
     * 비밀번호를 바꾼 지 며칠(rules passwordAge — 모르거나 SSO 계정이면 null)
     */
    pwAgeDays: number | null;
    /**
     * 새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님
     */
    pwChangeReason: 'temp' | 'expired' | null;
    /**
     * 비밀번호 기한 일수(설정값 — 마이페이지 ‘N일마다 바꿉니다’)
     */
    pwDays: number;
    session: SessionTiming;
};

/**
 * 422 VALIDATION_MODEL_CHECK detail(@neodb/domain ModelCheckBlockedDetail). stdJudged = 표준 판정을 했는가(false면 std 항목 0건), syncBasis = 동기화 기준(phys 마지막 물리 반영본 · none 기준 없음 — sync 0건)
 */
export type ModelCheckBlockedDetail = {
    block: number;
    items: Array<ModelCheckItem>;
    stdJudged?: boolean;
    syncBasis?: 'phys' | 'none';
    warn: number;
};

/**
 * 422 VALIDATION_MODEL_CHECK 응답 — ApiError와 같은 꼴이되 detail = ModelCheckBlockedDetail(F-485). 생성기가 allOf를 풀지 않아 칸을 그대로 적는다
 */
export type ModelCheckBlockedError = {
    code: 'VALIDATION_MODEL_CHECK';
    detail: ModelCheckBlockedDetail;
    field?: string;
    /**
     * 디자인 가이드 §11.2 형식 문구
     */
    message: string;
};

/**
 * 모델 검증 항목(@neodb/domain ModelCheckItem — 목업 modelCheck item). code 예: std entPhys · entRule · attrStd · attrGone · attrRule · xtype · privEnc(고유식별 · 민감인데 암호화 없음 — 등급 = 검수 기준 modelInput.privacyEnc) · privDirect(속성 직접 지정의 사유 없음 또는 고유식별 ↔ 민감 — 막음, 예전 꼴의 지정은 경고) · codeDom(용어 — 없으면 컬럼 — 와 연결한 코드 그룹의 도메인이 다름) · codeGone(연결한 코드 그룹이 사전에 없거나 사용 중지 — 두 코드의 등급 = 검수 기준 modelInput.codeGroup) / name entDef · entDefShort · attrDef · attrDefShort · nameDup / struct noPk · noRel · phys · pkNn · fkMiss · fkType · mn · dupCol · dupTable · dupEnt / sync syncPend
 */
export type ModelCheckItem = {
    /**
     * 속성 이름
     */
    a: string | null;
    /**
     * 속성 id
     */
    ai: string | null;
    code: string;
    /**
     * 엔터티 id
     */
    e: string | null;
    /**
     * 엔터티 이름
     */
    en: string | null;
    grp: 'std' | 'name' | 'struct' | 'sync';
    lvl: 'block' | 'warn';
    msg: string;
    /**
     * 관계 항목(fkMiss · fkType · mn)의 관계 id
     */
    rel?: string;
    /**
     * sync 항목의 미동기화 키(E:엔터티 · A:엔터티:속성 · R:관계)
     */
    sync?: string;
};

export type ModelCheckpointChanges = {
    /**
     * 조회 시작 순번(이 값보다 큰 seq) — 시점 = 그 seq, confirmed = 0(확정본 사본 seq는 이전 버전 순번이라 쓰지 않는다 — @neodb/domain checkpointChangesFromSeq)
     */
    fromSeq: number;
    items: Array<CheckpointItemChange>;
    /**
     * 지금 작업본 순번
     */
    toSeq: number;
};

export type ModelCheckpointConfirmed = {
    /**
     * 확정본 사본을 만든 때(model.snapshots.at)
     */
    at: string;
    baseVer: number;
    id: 'confirmed';
    stats: NullableCheckpointStats;
};

export type ModelCheckpointDetail = {
    at: string;
    by: string | null;
    byName: string | null;
    /**
     * `<seq>-<kind>` 또는 confirmed
     */
    id: string;
    kind: CheckpointListedKind | 'confirmed';
    label: string | null;
    /**
     * 시점 상태를 만든 문서 스키마 버전(ydoc_checkpoints.schema_ver · 확정본은 body.schemaVer)
     */
    schemaVer: number;
    /**
     * confirmed = null
     */
    seq: number | null;
    /**
     * model-doc Snapshot(toSnapshot 결과 — schemaVer · meta · entities · relations · views · memos, 지운 항목 없음). model-versions 조각 ModelSnapshot.body와 같은 형식
     */
    snapshot: {
        [key: string]: unknown;
    };
    stats: NullableCheckpointStats;
};

export type ModelCheckpointItem = {
    at: string;
    /**
     * 시점을 만든 사람 id(null = 서버)
     */
    by: string | null;
    /**
     * 그 사람 이름(지운 사용자 · 서버 = null)
     */
    byName: string | null;
    id: CheckpointId;
    kind: CheckpointListedKind;
    /**
     * ydoc_checkpoints.label(가져오기 파일명 · 되돌린 시점 이름 등). null이면 화면이 종류 이름을 쓴다
     */
    label: string | null;
    seq: number;
    stats: NullableCheckpointStats;
};

export type ModelCheckpointList = {
    /**
     * 마지막 확정본(목록 끝 ‘v<n> 확정본 — 마지막 확정본으로’). base_ver가 없으면 null. 첫 페이지에만 채우고 다음 페이지는 null
     */
    confirmed: ModelCheckpointConfirmed | null;
    /**
     * 새 것부터(seq · kind 내림차순)
     */
    items: Array<ModelCheckpointItem>;
    nextCursor: string | null;
    versionState: ModelVersionState;
};

/**
 * domain ModelDefDraft — 파일 중립 모양
 */
export type ModelDefDraft = {
    tables: Array<DraftTable>;
    ver: number;
};

/**
 * domain ModelDefPlanView — 저장 계획(ModelDefPlan)을 viewPlan으로 거른 응답 모양. 저장 모양: matches = 범위 밖 포함 전체 + 대상마다 fileDiff, relations = 전체, hiddenMatches · hiddenRelations · 테이블 fileDiff 없음
 */
export type ModelDefPlanView = {
    areaId: string | null;
    /**
     * 부모가 열람 범위 밖인 관계 수
     */
    hiddenRelations: number;
    relations: Array<PlanRelation>;
    summary: {
        blocking: number;
        columns: number;
        dup: number;
        errors: number;
        excluded: number;
        ok: number;
        relations: number;
        revived: number;
        skipped: number;
        /**
         * 선택 칸(T-P2-G6F18) — 옛 계획 · 아직 계산하지 않은 계획은 칸 없음(화면은 띠를 숨김)
         */
        stdEst?: ImportStdEst;
        warns: number;
    };
    tables: Array<PlanTable>;
    target: ImportTarget;
};

export type ModelDictLinks = {
    /**
     * 읽은 때의 사전 세대(model.judge_gens dict)
     */
    dictGen: number;
    entityTerms: Array<{
        /**
         * 준수율 · 표준 판정이 쓰는 용어인가 — 공표된 판(ver > 0) · 사용 중(rules entityTermActive, stdJudge entityTerms와 같은 판정, T-P5-407). 사용 중지(retired)는 목록에 남고 false — 모델 화면 · 산출물 부록은 false를 ‘연결 끊김’으로 센다
         */
        active: boolean;
        id: string;
        phys: string;
    }>;
    goneTerms: Array<string>;
};

/**
 * 비교 수(@neodb/domain ModelDiffCount · rules modelDiffCount — 목업 docDiffCount). total = 아홉 칸의 합. 문구는 rules modelDiffText
 */
export type ModelDiffCount = {
    addA: number;
    addE: number;
    addR: number;
    chgA: number;
    chgE: number;
    chgR: number;
    delA: number;
    delE: number;
    delR: number;
    total: number;
};

export type ModelEditConflict = {
    code: 'CONFLICT_STATE' | 'CONFLICT_FROZEN' | 'CONFLICT_DUPLICATE' | 'LOCK_HELD';
    detail?: unknown;
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * 고정 중 정보(D-040 ① ③) — 화면은 ‘확정 신청 처리 중’ 표시에 쓴다. 해시는 내보내지 않는다(커밋 전 값)
 */
export type ModelFreeze = {
    at: string;
    by: string;
    expiresAt: string;
    seq: number;
    state: ModelFreezeState;
};

/**
 * @neodb/domain MODEL_FREEZE_STATES — 저장하지 않는 파생 값(freezeStateOf)
 */
export type ModelFreezeState = 'open' | 'frozen' | 'expired';

/**
 * intake.batches 한 행(저장 키 file_key는 내보내지 않는다)
 */
export type ModelImport = {
    appliedAt: string | null;
    areaId: string | null;
    areaName: string | null;
    baseSeq: number | null;
    baseVer: number | null;
    basis: ImportBasis;
    by: string;
    byName: string;
    changeBatchId: string | null;
    choices: ImportChoices;
    createdAt: string;
    errorCode: string | null;
    fileBytes: number;
    /**
     * model_def = 올린 파일 이름, ddl = 화면이 고른 .sql 파일 이름(붙여넣기는 화면 기본값)
     */
    fileName: string;
    fileSha256: string;
    id: string;
    /**
     * domain INTAKE_BATCH_KINDS — model_def = 엑셀 정의서(.xlsx 올리기), ddl = DDL(T-P5-101 — 붙여넣기 · .sql 파일 본문) · dbcat = DB 카탈로그 판의 DB에만 있는 테이블 가져오기(T-P5-208 C3-5 — dbcat 조각 dbcatImportSnapshot이 만든다, file_name ‘DB 카탈로그 <판>’)
     */
    kind: 'model_def' | 'ddl' | 'dbcat';
    progress: number;
    rev: number;
    status: ImportStatus;
    systemCode: string;
    target: ImportTarget;
    updatedAt: string;
};

export type ModelImportChoicesUpdate = {
    areaId?: string;
    areaName?: string;
    choices: ImportChoices;
    target?: ImportTarget;
};

export type ModelImportCommit = {
    planSeq: number;
};

export type ModelImportCommitResult = {
    areaId: string;
    changeBatchId: string;
    created: {
        area: boolean;
        columns: number;
        relations: number;
        revived: number;
        tables: number;
    };
    ver: number;
};

export type ModelImportDdlCreated = {
    batch: ModelImport;
    ddl: DdlRead;
};

export type ModelImportDdlUpload = {
    /**
     * target = existing_area일 때 필수
     */
    areaId?: string;
    /**
     * target = new_area(기본)일 때 필수 — 새 업무 영역 이름
     */
    areaName?: string;
    dialect?: DdlDialect;
    /**
     * .sql 파일 이름(붙여넣기면 생략 — 서버 기본값 ‘DDL 붙여넣기.sql’)
     */
    fileName?: string;
    /**
     * DDL 본문(붙여넣기 또는 화면이 읽은 .sql 파일 내용, UTF-8). 5242880바이트(domain DDL_LIMITS.maxBytes)를 넘으면 413
     */
    sql: string;
    target?: ImportTarget;
};

export type ModelImportDetail = {
    batch: ModelImport;
    /**
     * kind = ddl 묶음만(model_def는 없음 또는 null) — 올릴 때 만든 읽기 결과
     */
    ddl?: DdlRead | null;
    sheets: Array<SheetMapping>;
    summary: ImportSummary | null;
};

export type ModelImportHistoryEntry = {
    appliedAt: string;
    by: string;
    byName: string;
    changeBatchId: string;
    excluded: number;
    fileName: string;
    id: string;
    /**
     * 가져오기 종류(목업 import.html 이력 ‘종류’ 열 — 엑셀 정의서 · DDL) · dbcat = DB 카탈로그 판의 DB에만 있는 테이블 가져오기(T-P5-208 C3-5 — dbcat 조각 dbcatImportSnapshot이 만든다, file_name ‘DB 카탈로그 <판>’)
     */
    kind: 'model_def' | 'ddl' | 'dbcat';
    status: 'applied' | 'undone';
    tables: number;
    undoable: boolean;
    /**
     * 지금 작업 버전에서 이 가져오기를 취소할 수 있음 — 상태 applied · ver = 영역의 지금 버전(확정 아닌 최신, 없으면 최신 확정본) · 그 버전이 편집 중(결재 중 · 확정본이면 false) · 이미 취소 안 됨(26 §8-1 · F-590). 범위 · 권한은 취소 요청 때 다시 본다
     */
    undoableHere: boolean;
    /**
     * 그 가져오기가 반영된 모델 버전(변경 묶음 change_batches.ver). 변경 묶음을 찾지 못하면 null
     */
    ver: number | null;
};

export type ModelImportHistoryPage = {
    items: Array<ModelImportHistoryEntry>;
    nextCursor: string | null;
};

export type ModelImportPlan = {
    batchId: string;
    /**
     * domain importCommitGate
     */
    commitGate: 'ok' | 'blocked' | 'empty' | 'needChoice';
    draft: ModelDefDraft;
    draftVer: number;
    plan: ModelDefPlanView;
    planSeq: number;
    plannedAt: string;
};

export type ModelImportUndo = {
    /**
     * 가져온 뒤 고친 항목 중 함께 지울 항목 id(기본 남김)
     */
    alsoRemove?: Array<string>;
    dryRun: boolean;
    /**
     * dryRun 응답의 seq — 실행 때 필수
     */
    seq?: number;
};

export type ModelImportUndoResult = {
    areaDeleted: boolean;
    changeBatchId: string | null;
    dryRun: boolean;
    edited: Array<{
        at: string;
        by: string;
        byName: string;
        /**
         * (선택 · T-P2-G6F20 · F-742) 이 항목이 속한 엔터티 id — 속성 행이면 그 속성의 엔터티, 엔터티 행이면 자기(itemId와 같음). 화면이 고친 항목을 엔터티 단위로 묶는 열쇠(목업 import-excel.html 734 ~ 735줄 — 엔터티 한 줄마다 상태 · 근거 · 고친 사람). 옛 응답(칸 없음)은 지금처럼 항목 하나 = 한 줄
         */
        entityId?: string;
        /**
         * (선택 · T-P2-G6F25 · D-088) 이 항목이 속한 엔터티의 지금 이름 — 엔터티 행이면 자기 이름, 속성 행이면 그 속성의 엔터티 이름. 화면은 취소 창 엔터티 행 이름(목업 import-excel.html 734 — ‘${r.name} 지우기’)으로 쓴다. 엔터티명에 마침표가 있을 수 있어 화면은 name을 잘라 추측하지 않는다. 옛 응답(칸 없음)은 화면이 원래 이름으로 물러남
         */
        entityName?: string;
        itemId: string;
        name: string;
        removed: boolean;
    }>;
    relations: number;
    remove: number;
    seq: number;
};

export type ModelImportUpload = {
    /**
     * target = existing_area일 때 필수
     */
    areaId?: string;
    /**
     * target = new_area(기본)일 때 필수 — 새 업무 영역 이름
     */
    areaName?: string;
    /**
     * .xlsx 파일(10MiB 이하)
     */
    file: Blob | File;
    target?: ImportTarget;
};

/**
 * 409 응답 — 상태 충돌과 키 충돌을 따로 검증한다(TP2602a2-04). CONFLICT_STATE = ModelNextVersionStateConflict(detail { reason: stale | not_confirmed, ver, state } 모두 필수 — stale이면 화면이 detail.ver를 연다), CONFLICT_DUPLICATE = IdempotencyKeyConflict(공용 멱등 인터셉터 — field Idempotency-Key, detail.reason = idempotency_key_reused(같은 키 다른 요청) | idempotency_in_progress(같은 키 첫 요청이 아직 처리 중)) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)
 */
export type ModelNextVersionConflict = ModelNextVersionStateConflict | IdempotencyKeyConflict | SessionActorMismatchError;

/**
 * 다음 작업 버전(@neodb/domain ModelNextVersionResult) — created = 이번 호출이 행을 만들었는가(false = 이미 열린 다음 버전을 돌려줌: 다른 탭 · 두 번 누름)
 */
export type ModelNextVersionResult = {
    /**
     * 시작한 확정 버전(= 경로 ver)
     */
    baseVer: number;
    created: boolean;
    /**
     * 버전 행 rev(낙관적 잠금 — 확정 신청 expectedRev)
     */
    rev: number;
    /**
     * 보통 edit. 이미 열린 버전이 결재 중이면 review(조회 전용으로 연다)
     */
    state: 'edit' | 'review';
    ver: number;
};

/**
 * 다음 작업 버전 시작 상태 충돌 — rules startNextModelVersion 거부(stale = 기대 버전이 낡음, not_confirmed = 영역 최신 버전이 아직 확정 전). ver · state = 지금 영역의 최신 버전 · 상태
 */
export type ModelNextVersionStateConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        reason: 'stale' | 'not_confirmed';
        state: ModelVersionState;
        /**
         * 지금 영역의 최신 버전
         */
        ver: number;
    };
    message: string;
    requestId?: string;
};

export type ModelPeople = {
    items: Array<{
        id: string;
        name: string;
    }>;
};

export type ModelSnapshot = {
    /**
     * 제출 사본 = model-doc Snapshot(schemaVer · meta · entities · relations · views · memos — 지운 항목 없음)
     */
    body: {
        [key: string]: unknown;
    };
    /**
     * 그 사본에 연결된 결재 문서 중 호출자가 열람할 수 있는 가장 최근 문서(at · id 내림차순) — 호출자가 그 결재 문서를 열람할 수 있을 때만 채우고, 열람할 수 있는 문서가 없으면 null(확정본만 이 경우에도 허용, F-449)
     */
    docId: string | null;
    kind: ModelSnapshotKind;
    meta: ModelSnapshotMeta;
};

/**
 * @neodb/domain MODEL_SNAPSHOT_KINDS — 확정본 · 결재 중 제출 사본 · 반려 · 회수된 사본
 */
export type ModelSnapshotKind = 'confirmed' | 'review' | 'ended';

export type ModelSnapshotMeta = {
    areaId: string;
    at: string;
    /**
     * 비교 기준 확정본의 해시(신청 때 기록)
     */
    baseHash: SnapHashLabel | null;
    /**
     * 비교 기준 — 제출 버전의 직전 확정 버전(model_versions.base_ver), 신청 때 기록(TP2601-04). 첫 버전 · 이전 판은 null
     */
    baseVer: number | null;
    by: string;
    /**
     * 재검사에 쓴 검수 기준 판(CheckPolicy.ver — 0011 model.snapshots.check_ver). submit이면 1 이상, legacy는 null. 승인 재검사(§13.3)가 이 판으로 다시 계산. 602 서버는 늘 채운다(선택 칸 — 0011 이전 응답과 호환)
     */
    checkVer?: number | null;
    hash: SnapHashLabel;
    id: string;
    namingTemplateId: string | null;
    namingTemplateVer: number | null;
    /**
     * @neodb/domain MODEL_SNAPSHOT_ORIGINS — legacy = 0009 이전 행을 채운 이전 판(본문은 빈 제출본, 화면은 그 자리에서 계산 — 02-flows 368)
     */
    origin: 'submit' | 'legacy';
    /**
     * 고정 순번 — 이 순번까지의 갱신으로 만든 사본
     */
    seq: number;
    typeRulesVer: number;
    ver: number;
};

/**
 * 결재선은 서버가 lineFor로 계산(approvals approvalsCreate와 같음 — DA → 업무 검토 → 최종, 시스템 설정 · 자기 승인 규칙). 사람이 넣는 것은 참조자 · 제목 · 사유(approvals ApprovalCreate의 cc · title · why와 같은 제약)
 */
export type ModelSubmitRequest = {
    /**
     * 참조자 사용자 id(최대 20 — @neodb/domain CC_MAX). 화면은 modelVersionsListCcCandidates(같은 영역)의 후보에서만 고른다. 서버(602)는 같은 규칙(rules ccCandidatesOf — 그 영역 시스템 담당이 아닌 사람 · 나 · 사용 중지 · 없는 사용자 제외)으로 다시 판정해 후보 밖 id가 하나라도 있으면 400 VALIDATION_FORMAT(field cc)로 거부한다(조용히 빼지 않음 — 신청자가 고른 사람이 알림을 못 받는 일이 없게). 중복 id는 하나로 합친다. 비우면 참조자 없음
     */
    cc?: Array<string>;
    /**
     * 버전 행 rev(낙관적 잠금)
     */
    expectedRev: number;
    /**
     * 화면이 본 작업본 마지막 저장 순번 — 고정 순번이 이보다 크면 그사이 남이 바꾼 것
     */
    expectedSeq: number;
    title: string;
    /**
     * 사유(앞뒤 공백 제외 1 ~ 1,000자)
     */
    why: string;
};

export type ModelSubmitResult = {
    /**
     * 결재 문서 신청번호(appr.documents.id, type = model)
     */
    docId: string;
    frozenSeq: number;
    snapshotHash: SnapHashLabel;
    snapshotId: string;
};

export type ModelVersion = {
    baseVer: number | null;
    rev: number;
    state: 'edit' | 'review' | 'confirmed';
    ver: number;
    /**
     * 작성 상태 기록 — 없으면 null(기록 없음)
     */
    work: WorkState | null;
};

export type ModelVersionList = {
    /**
     * ver 내림차순(영역마다 몇 개 — 쪽 나눔 없음)
     */
    items: Array<ModelVersionSummary>;
    /**
     * 마지막 확정 버전(없으면 null)
     */
    latestConfirmed: number | null;
};

/**
 * @neodb/domain MODEL_VERSION_STATES
 */
export type ModelVersionState = 'edit' | 'review' | 'confirmed';

export type ModelVersionSummary = {
    baseVer: number | null;
    /**
     * review의 결재 문서 · confirmed의 승인 문서(확정본을 만든 결재 문서) · 그 밖(반려 · 회수 · 이전 판) 사본의 연결 문서. 지금 반환 규칙(구현 visible-doc snapshotDocAccess · snapshotAccess): ① confirmed가 아닌 사본 — 호출자가 볼 수 있는 연결 문서(결재 상세와 같은 열람 판정 — §13.2 문서 열람 · @neodb/rules canUserSeeDoc, F-449) 가운데 가장 최근 것, 없으면 null. ② confirmed — D-063: 확정을 만든 완료 문서(confirmingDocOf — 그 사본의 done 문서가 하나이거나, 여럿이면 마지막 단계 승인 이력으로 하나로 정해질 때)의 id를 **호출자의 결재 문서 열람권과 상관없이** 싣는다(확정본은 model.view 범위로 공개 — id만 드러나고 문서 내용은 approvalsGet이 따로 판정해 못 보면 404). 하나로 정하지 못하면 null. confirmed에도 호출자 열람 필터를 거는 것은 F-741 BE 후속 작업이다 — 그 전까지 화면(DDL 문서 번호 · 링크 등)은 이 값을 그대로 믿지 않고 approvalsGet(200/404) 확인을 유지한다(T-P2-G6F20 R1-02)
     */
    docId: string | null;
    /**
     * (선택 · T-P3-004 · F-741) 호출자가 docId 결재 문서를 열람할 수 있는가(@neodb/rules canUserSeeDoc — 결재 상세와 같은 판정). docId는 D-063 규칙 그대로 두고 링크 여부만 이 칸으로 — 화면이 문서마다 approvalsGet(200/404)으로 판정하던 것을 대신한다. docId가 null이면 false
     */
    docVisible?: boolean;
    /**
     * edit에서 고정 중(또는 만료 해제 전)일 때만
     */
    freeze: ModelFreeze | null;
    rev: number;
    /**
     * review · confirmed의 제출 · 확정 사본. review인데 신청자 · 결재선이 아니면 null(§13.2 — 그 사람에게는 마지막 확정본만)
     */
    snapshot: ModelSnapshotMeta | null;
    state: ModelVersionState;
    ver: number;
    /**
     * 작성 상태 기록 — 없으면 null(기록 없음)
     */
    work: WorkState | null;
};

/**
 * 담당 모델러 후보 한 명(@neodb/domain ModelerCandidate) — 최소 칸만
 */
export type ModelerCandidate = {
    id: string;
    name: string;
    /**
     * 소속 — 없으면 빈 문자열(목업 `u.org || ''`)
     */
    org: string;
};

/**
 * areasListModelerCandidates 응답(@neodb/domain ModelerCandidateList)
 */
export type ModelerCandidateList = {
    items: Array<ModelerCandidate>;
    /**
     * 후보가 500명(MODELER_CANDIDATES_MAX)보다 많아 앞 500명만 실었다
     */
    truncated: boolean;
};

/**
 * 내 계정(R-09 · R-11 · 목업 mypage.html 290 ~ 292줄 — domain MyAccount). 조회 범위 문구 = domain myScopeLine, 기한 경고 = daysLeft ≤ UNTIL_WARN_DAYS(30)
 */
export type MyAccount = {
    areas: Array<string>;
    /**
     * rules canDelegate — 결재 위임 행을 보이는가(BH-mypage-023)
     */
    canDelegate: boolean;
    /**
     * 회사명(iam.users.company — 관리자가 바꾼다, 목업 mypage.html 39줄 기본 정보 · F-1441)
     */
    company: string;
    /**
     * 남은 날(domain daysLeftOf — 오늘 0)
     */
    daysLeft: number | null;
    id: string;
    kind: 'in' | 'out' | 'aud';
    name: string;
    /**
     * 부서
     */
    org: string;
    /**
     * 확인 대기 역할(관리 변경 요청 — rules pendingGrantOf, 결재 판정 밖)
     */
    pendingRoles: Array<{
        no: string;
        title: string;
    }>;
    project: {
        id: string;
        name: string;
    } | null;
    pwTemp: boolean;
    roles: Array<Role>;
    /**
     * 시스템 코드 또는 [‘전체’]
     */
    systems: Array<string>;
    /**
     * 사용 기한(쓸 수 있는 마지막 날, KST)
     */
    until: string | null;
    viewScope: 'org' | 'sys';
    /**
     * 소속 기본과 다른 예외 범위
     */
    viewScopeException: boolean;
    viewWhy: string | null;
};

/**
 * 내 열린 위임 하나(iam.delegations ended_at null — 사람마다 하나). state = domain delegState(기간 안 active ‘위임 중’ · 시작 전 scheduled ‘예약’)
 */
export type MyDelegation = {
    createdAt: string;
    from: string;
    id: string;
    rev: number;
    state: 'active' | 'scheduled';
    to: string;
    toName: string;
    until: string;
};

/**
 * 결재 위임 행(목업 mypage.html 297 ~ 311줄). canDelegate false면 행을 숨긴다(BH-mypage-023), candidates가 비면 domain DELEG_NO_CANDIDATE 경고(BH-mypage-025)
 */
export type MyDelegationState = {
    canDelegate: boolean;
    candidates: Array<DelegCandidate>;
    current: MyDelegation | null;
};

/**
 * 로그인 기록 한 줄(목업 mypage.html 92줄 ‘11/18 08:52 · 10.12.3.41 · 성공’)
 */
export type MyLogin = {
    at: string;
    ip: string | null;
    result: 'ok' | 'failed';
};

/**
 * 최근 로그인 — 최신 순 최대 5건
 */
export type MyLogins = {
    items: Array<MyLogin>;
};

/**
 * 권한표(읽기 전용 — BH-mypage-014 · rules myPermTable). 설정 › 권한표와 같은 PERMS. cells = cols 순서의 역할 허용, mine = 나(canUser, 대상 없음 — 범위는 설정 › 권한표)
 */
export type MyPermTable = {
    cols: Array<{
        label: string;
        role: Role;
    }>;
    /**
     * domain PERM_TABLE_NOTE
     */
    note: string;
    rows: Array<{
        cells: Array<boolean>;
        g: string;
        id: string;
        mine: boolean;
        n: string;
    }>;
};

/**
 * 내 연락처 · 표시 이름(목업 mypage.html 41 ~ 43줄). dispName = 저장한 표시 이름(없으면 계정 이름). rev = If-Match(ETag)
 */
export type MyProfile = {
    dispName: string;
    mail: string;
    /**
     * 빈 값이면 아직 없음
     */
    phone: string;
    rev: number;
};

/**
 * 저장 본문 — 세 칸 모두(목업은 프로필 탭의 칸을 한 번에 검사하고 저장한다). 앞뒤 공백은 서버가 지운다
 */
export type MyProfileBody = {
    dispName: string;
    mail: string;
    phone: string;
};

/**
 * 내 역할 · 시스템 변경 요청 상태 — pending = 대기 중인 것(사람마다 하나 — 0038 admin_requests_rolechg_open_uq, 없으면 null), options = 지금 고를 수 있는 값(사용 중 시스템 중 조회 범위 안 기준 — rules visibleSystems). 403 화면 · 모델 화면에서 온 주소의 미리 채우기는 rules roleChangePrefill(BH-mypage-021 · 022 — 조회 범위 밖 코드는 넣은 코드 그대로, D-144 ③)
 */
export type MyRoleRequest = {
    options: Array<RoleChangeOption>;
    pending: AdminRequest | null;
};

/**
 * 접속 중인 세션 한 줄(목업 mypage.html 88 ~ 90줄 — 기기 · 브라우저 · IP · 마지막 활동)
 */
export type MySession = {
    /**
     * 이 요청의 세션(‘이 기기’)
     */
    current: boolean;
    /**
     * ‘Windows · Chrome’ 꼴(모르면 ‘알 수 없는 기기’)
     */
    device: string;
    /**
     * 세션 식별자(토큰 · 토큰 해시가 아님)
     */
    id: string;
    ip: string | null;
    lastSeen: string;
};

/**
 * 내 세션 목록 — 최근 활동 순
 */
export type MySessions = {
    items: Array<MySession>;
};

export type NamingPreview = {
    after: NamingTemplate;
    before: NamingTemplate;
    dbms: Dbms;
    rows: Array<NamingPreviewRow>;
};

export type NamingPreviewRequest = {
    /**
     * 비우면 서버가 이 시스템 작업본에서 표본을 고른다
     */
    samples?: Array<NamingSample>;
    template: NamingTemplate;
};

export type NamingPreviewRow = {
    after: string;
    before: string;
    changed: boolean;
    kind: 'table' | 'pk' | 'fk' | 'index';
    sample: number;
    warn: string | null;
};

export type NamingSample = {
    areaAbbr?: string;
    classSuffix?: string;
    entityStdName: string;
    indexCount?: number;
    parents?: Array<string>;
};

/**
 * 자리표시 %(EntityStdName) %(ClassSuffix) %(AreaAbbr) %(TableName) %(ChildTable) %(ParentTable) %(Seq)
 */
export type NamingTemplate = {
    fk: string;
    index: string;
    pk: string;
    table: string;
};

/**
 * 산출물에 남길 템플릿 판(§13.7)
 */
export type NamingTemplateRef = {
    id: string;
    ver: number;
};

export type Notification = {
    at: string;
    /**
     * 글자 그대로(마크업 아님) — 화면은 이스케이프해 보인다
     */
    body: string;
    /**
     * 앱 안 경로
     */
    href: string;
    id: string;
    kind: NotifyKind;
    readAt: string | null;
    title: string;
};

export type NotificationPage = {
    items: Array<Notification>;
    nextCursor: string | null;
    unread: number;
};

/**
 * domain NOTIFY_KINDS
 */
export type NotifyKind = 'appr' | 'res' | 'cc' | 'cand' | 'job' | 'rev' | 'dict' | 'sys';

export type NotifyPrefs = {
    appOff: Array<'res' | 'cc' | 'cand' | 'job' | 'rev'>;
    mailOff: Array<'res'>;
    rev: number;
};

export type NotifyPrefsBody = {
    /**
     * 앱 알림을 끈 종류
     */
    appOff: Array<'res' | 'cc' | 'cand' | 'job' | 'rev'>;
    /**
     * 메일을 끈 종류
     */
    mailOff: Array<'res'>;
};

/**
 * domain NotifyReadBody
 */
export type NotifyReadBody = {
    ids: Array<string>;
} | {
    all: true;
    upTo: string;
};

export type NotifyReadResult = {
    unread: number;
};

/**
 * null = 0015 전에 쓴 시점(collab이 stats를 채우기 전)
 */
export type NullableCheckpointStats = CheckpointStats | null;

export type Ok = {
    ok: true;
};

/**
 * 알림 확인 — 계정을 지우면 byId null(이름 · 시각은 남음)
 */
export type OpsAck = {
    at: string;
    byId: string | null;
    byName: string;
};

/**
 * @neodb/rules OPS_ACK_DENY — 확인 막는 이유(403 · 404 · 409 · 409)
 */
export type OpsAckDenyReason = 'no_perm' | 'not_found' | 'resolved' | 'acked';

/**
 * 운영 알림 한 발생(ops.alerts 한 줄 — 같은 key 열린 행은 하나). what = domain opsAlertWhat 글(무엇이 · 무엇을 할지), since 처음 발생 · last 마지막 확인, to = 받는 사람 역할(rules opsRecipients — 화면은 ROLE_NAME을 ‘ · ’로: ‘Admin · 기관 담당자’)
 */
export type OpsAlert = {
    ack: OpsAck | null;
    count: number;
    id: string;
    key: string;
    last: string;
    level: OpsAlertLevel;
    resolvedAt: string | null;
    rev: number;
    since: string;
    state: OpsAlertState;
    to: Array<'admin' | 'owner'>;
    what: string;
};

/**
 * 알림 수준 — 주의 · 장애만(domain OPS_ALERT_LEVELS)
 */
export type OpsAlertLevel = 'warn' | 'fail';

export type OpsAlertPage = {
    items: Array<OpsAlert>;
    nextCursor: string | null;
};

/**
 * 열림 · 해결(ok 3회 연속 — rules opsAlertStep)
 */
export type OpsAlertState = 'open' | 'resolved';

/**
 * 백업(04 §8.4 — 넷을 따로): 마지막 성공(전체 · 차등) · 마지막 시도 수준(rules opsBackupLevel) · WAL 마지막 보관(pg_stat_archiver — 10분 넘으면 장애, rules opsWalLevel) · 검증된 복구점 · 마지막 복구 시험 · 백업 저장소 남은 공간. 복구 가능 시점(recoverPoint · recoverWhy)은 rules opsRecoverPoint로만 채운다(§8.10 T-06, 리뷰 TP6102-04): 복구 시험으로 확인된 시각이 있고 WAL 보관이 정상(walLevel ok)일 때만 시각 + verified. WAL 보관이 끊기면(walLevel fail) 과거 복구 시험이 성공했어도 recoverPoint null + wal-fail, WAL 상태를 모르면 null + wal-unk, 복구 시험 기록이 없으면 null + not-tested — 화면은 null이면 ‘확인 안 됨’ + domain OPS_RECOVER_WHY_TIP 툴팁(추정 시각 금지). 아래 allOf가 이 조합 밖의 값을 거절한다.
 */
export type OpsBackup = unknown & {
    lastOkAt: string | null;
    lastOkKind: 'full' | 'diff' | null;
    level: OpsLevel;
    recoverPoint: string | null;
    recoverWhy: OpsRecoverWhy;
    repoFreeBytes: number | null;
    repoFreePct: number | null;
    restoreTestAt: string | null;
    walLastAt: string | null;
    walLevel: OpsLevel;
};

/**
 * 최근 실행 한 줄(전체 · 차등만 — 시각 · 종류 · 결과 · 걸린 시간 · 크기, BH-ops-status-025)
 */
export type OpsBackupRun = {
    at: string;
    durationSec: number | null;
    id: string;
    kind: 'full' | 'diff';
    ok: boolean;
    sizeBytes: number | null;
};

/**
 * 설치 묶음 이름 · 서명 확인(모르면 null)
 */
export type OpsBundle = {
    name: string;
    signed: boolean;
} | null;

/**
 * 카드 하나의 측정 시각 · 신선도(BH-ops-status-022 — 카드 머리 ‘마지막 확인 {시각}’ + 오래됨 · 측정 안 됨 · 읽기 실패 배지). fresh · stale이면 at 필수, none이면 at null, error는 마지막으로 읽은 시각이 있으면 그 시각(없으면 null)
 */
export type OpsCard = unknown & {
    at: string | null;
    fresh: OpsFreshness;
};

/**
 * @neodb/domain OPS_CARD_KEYS — 화면 카드(서비스 · 백업 · 저장 공간 · 작업 대기열 · 정기 작업 · 인증서 · 시각 · 버전)
 */
export type OpsCardKey = 'svc' | 'backup' | 'disk' | 'queue' | 'jobs' | 'etc';

/**
 * 카드마다 측정 시각 · 신선도(값의 출처가 다르면 따로 — 저장 공간은 호스트 요약 60분 기준, 그 밖 15분). 상태 API가 요청 때 rules opsFreshness로 판단한다
 */
export type OpsCards = {
    backup: OpsCard;
    disk: OpsCard;
    etc: OpsCard;
    jobs: OpsCard;
    queue: OpsCard;
    svc: OpsCard;
};

/**
 * HTTPS 인증서 — 사용자가 실제로 받는 인증서 기준(worker가 https://neodb-web에 접속해 잰다, §8.5). 60일 전 주의 · 30일 전 장애
 */
export type OpsCert = {
    daysLeft: number | null;
    level: OpsLevel;
    until: string | null;
};

/**
 * 서버 시각 — 앱 시각과 DB clock_timestamp() 차(2초 주의 · 30초 장애) · 호스트 NTP 동기화(호스트 요약)
 */
export type OpsClock = {
    driftMs: number | null;
    level: OpsLevel;
    ntpSynced: boolean | null;
};

/**
 * DB 연결 · 크기(서비스 카드 머리 — ‘DB 연결 18 / 200’ · ‘DB 크기 42.6 GB’)
 */
export type OpsDb = {
    connMax: number | null;
    connUsed: number | null;
    sizeBytes: number | null;
};

/**
 * 저장 공간 한 칸(호스트 요약 — domain OPS_DISKS 순서, 70% 주의 · 80% 장애)
 */
export type OpsDisk = {
    key: 'data' | 'pgwal' | 'log';
    name: string;
    pct: number;
    totalBytes: number;
    usedBytes: number;
};

/**
 * @neodb/domain OPS_FRESHNESS — 15분 안 · 오래됨 · 측정 안 됨 · 읽기 실패(rules opsFreshness, 04 §8.6)
 */
export type OpsFreshness = 'fresh' | 'stale' | 'none' | 'error';

/**
 * 운영 목표(F-1357 · D-132 ① · 목업 settings.html 85 ~ 88줄) — ApprovalPolicy 응답에 더하는 칸. 저장 = appr.org_policies goal_pct · sla_days(0038, 판마다). 정책 판이 없으면(ver 0) domain OPS_GOAL_DEFAULT(90 · 3). 홈 현황 · 통계의 목표선 · ‘기한 넘김’ 기준(rules apprStats slaDays). 결재 기한은 지금 최신 판의 값 하나를 진행 중 문서 모두에 적용한다(문서별 정책 판을 쓰지 않음 — D-144 ⑥ · 목업 app.js 2708줄)
 */
export type OpsGoal = {
    /**
     * 목표 준수율(%)
     */
    goalPct: number;
    /**
     * 결재 기한(일, 달력 기준)
     */
    slaDays: number;
};

/**
 * 결재 정책 저장 400 VALIDATION_FORMAT detail에 더하는 칸(BH-settings-029) — 운영 목표 칸(goalPct · slaDays) 중 범위 밖 · 정수 아님인 칸 전부(@neodb/domain opsGoalBadFields와 같은 판정). 하나라도 있으면 아무것도 저장하지 않는다. field = 첫 칸(화면이 그 탭을 열고 포커스), 화면 문구 domain opsGoalSaveBlocked(fields 길이)
 */
export type OpsGoalFields = {
    fields: Array<'goalPct' | 'slaDays'>;
};

/**
 * 운영 목표 저장(approvalsUpdatePolicy 본문에 더하는 선택 칸 — 없으면 그대로). 세지는 · 느슨해지는 쪽이 없어 바로 적용(BH-settings-039). 결재 기한은 저장 즉시 진행 중 문서 모두에 적용한다 — 문서의 신청 시점 · policy_ver와 상관없이 현재 기관 설정 하나로 ‘기한 넘김’을 다시 센다(D-144 ⑥ · 목업 app.js 2708줄). 검사 = domain parseOpsGoal(정수 · 범위 밖 = 400 VALIDATION_FORMAT field goalPct · slaDays, 문구 = opsGoalError — BH-settings-025 ~ 029). 감사 ‘설정 변경 — 운영 목표’(opsGoalAuditWhy — 바뀐 칸만). 사유 why는 계약대로 필수(F-1359 — 바꾸지 않음)
 */
export type OpsGoalUpdate = {
    goalPct?: number;
    slaDays?: number;
};

/**
 * 정기 작업 한 줄(domain OPS_JOBS — 이름 · 주기 글은 목업 그대로). level = rules opsJobLevel, at = 마지막 실행 시각, note = ‘1건 다시 시도’ · ‘백업 저장소 연결 실패’ 같은 정해진 요약(없으면 null)
 */
export type OpsJob = {
    at: string | null;
    cycle: string;
    key: string;
    level: OpsLevel;
    name: string;
    note: string | null;
};

/**
 * @neodb/domain OPS_LEVELS — 정상 · 주의 · 장애 · 확인 안 됨
 */
export type OpsLevel = 'ok' | 'warn' | 'fail' | 'unk';

/**
 * 작업 대기열(pg-boss) — 대기 · 실행 중 · 24시간 실패(rules opsQueueLevel)
 */
export type OpsQueue = {
    fail24: number;
    run: number;
    wait: number;
};

/**
 * @neodb/domain OPS_RECOVER_WHYS — 복구 가능 시점을 보여 주는지 · 못 보여 주면 왜: verified 확인됨(시각 표시) · not-tested 복구 시험 기록 없음 · wal-fail WAL 보관 끊김 · wal-unk WAL 보관 상태 모름
 */
export type OpsRecoverWhy = 'verified' | 'not-tested' | 'wal-fail' | 'wal-unk';

/**
 * 서비스(컨테이너) 한 줄 — domain OPS_SERVICES 순서 · 이름. level: 응답함 ok · 응답 없음 fail · 확인 안 됨 unk(2초 안 답 없음). restarts1h = 1시간 안 재시작(호스트 요약 — 1 ~ 3 주의 · 3 초과 장애, rules opsRestartLevel)
 */
export type OpsService = {
    level: 'ok' | 'fail' | 'unk';
    name: string;
    restarts1h: number;
    role: string;
    uptimeSec: number | null;
    version: string | null;
};

/**
 * @neodb/domain OpsStatus — 시스템 상태 화면 한 장. at = 마지막 점검 시각(없으면 null), fresh = 점검 전체 신선도, cards = 카드마다 측정 시각 · 신선도(disk · queue는 값을 못 읽으면 null + 카드 none · error). 요약 칸 · 배너는 화면이 rules opsTiles · opsBanner로 만든다 — 신선하지 않은 카드의 마지막 값은 정상으로 보이지 않고(오래됨 = 확인 안 됨, 마지막 값이 장애면 장애), 배너는 오래됨 · 측정 안 됨 · 읽기 실패 · 일부 카드 확인 안 됨을 서로 다른 글로 보인다(리뷰 TP6102-02)
 */
export type OpsStatus = {
    alerts: Array<OpsAlert>;
    at: string | null;
    backup: OpsBackup;
    bundle: OpsBundle;
    cards: OpsCards;
    cert: OpsCert;
    clock: OpsClock;
    db: OpsDb;
    disk: Array<OpsDisk> | null;
    fresh: OpsFreshness;
    jobs: Array<OpsJob>;
    nextCheckAt: string | null;
    queue: OpsQueue | null;
    runs: Array<OpsBackupRun>;
    services: Array<OpsService>;
    version: OpsVersion;
};

/**
 * 버전 — 설치 묶음 매니페스트의 서비스별 기대 버전 · 스키마 호환과 대조(§8.5)
 */
export type OpsVersion = {
    level: OpsLevel;
    same: boolean | null;
    version: string | null;
};

export type OrgInfo = {
    dictName: string;
    name: string;
    /**
     * 저장 전 0
     */
    rev: number;
    updatedAt: string | null;
    updatedBy: string | null;
};

export type OrgInfoBody = {
    /**
     * 기관 사전 이름
     */
    dictName: string;
    /**
     * 기관명
     */
    name: string;
};

export type OrgMail = {
    from: string | null;
    host: string | null;
    passwordRef: string | null;
    port: number | null;
    rev: number;
    security: 'none' | 'starttls' | 'tls' | null;
    updatedAt: string | null;
    updatedBy: string | null;
    user: string | null;
};

/**
 * host null = 메일 끄기(다른 칸 무시). 켜면 port · security · from 필수
 */
export type OrgMailBody = {
    from?: string | null;
    host: string | null;
    /**
     * SMTP 비밀번호 — 참조만(F-779)
     */
    passwordRef?: string | null;
    port?: number | null;
    security?: 'none' | 'starttls' | 'tls' | null;
    user?: string | null;
};

/**
 * 저장 응답에 더하는 칸 adminRequest — 이번 저장에서 확인 대기로 간 부분의 요청(없으면 null). 대상: approvals ApprovalPolicy(approvalsUpdatePolicy) · catalog System(catalogUpdateSystem) · 앱 문서 UpdateUserResult(iamUpdateUser) · TempPasswordResult(iamCreateUser). 102(BE)가 각 응답에 선택 칸 adminRequest로 싣는다
 */
export type PendingAdminRequest = {
    id: string;
    kind: 'policy_loosen' | 'role_grant' | 'role_widen';
    no: string;
    until: string;
} | null;

/**
 * 사람 — 계정이 지워졌으면 name null
 */
export type Person = {
    id: string;
    name: string | null;
};

export type PersonRef = {
    id: string;
    kind: 'in' | 'out' | 'aud';
    name: string;
    roles: Array<Role>;
};

export type PhysBasis = {
    at: string;
    by: string;
    hash: string;
    /**
     * 반영 순번
     */
    n: number;
};

export type PhysBasisConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        reason: 'basis_changed';
    };
    message: string;
    requestId?: string;
};

export type PhysBasisResult = {
    basis: PhysBasis | null;
    model: {
        entities: Array<{
            [key: string]: unknown;
        }>;
        relations: Array<{
            [key: string]: unknown;
        }>;
    } | null;
};

export type PhysReflectConflict = PhysBasisConflict | ModelEditConflict | SessionActorMismatchError;

export type PhysReflectRequest = {
    expectHash: string | null;
    undoTo?: string | null;
};

export type PhysReflectResult = {
    basis: PhysBasis | null;
    /**
     * 이미 같아 아무것도 쓰지 않음
     */
    same: boolean;
    seq: number;
};

/**
 * IMPORT_PLAN_CHANGED detail.changes 한 줄
 */
export type PlanChange = {
    after: string;
    before: string;
    table: string;
    why: string;
};

/**
 * IMPORT_PLAN_CHANGED detail
 */
export type PlanChangedDetail = {
    basis: Array<'namingTemplateId' | 'namingTemplateVer' | 'typeMapRev' | 'editionVer' | 'rulesVer' | 'dictRev'>;
    changes: Array<PlanChange>;
};

/**
 * 볼 수 있는 일치 대상 하나와 파일의 차이(26 §8-2) — 같은 영역 · 같은 물리명 우선(목업 357줄)
 */
export type PlanFileDiff = {
    areaId: string;
    entityId: string;
    items: Array<string>;
};

/**
 * 일치 대상(열람 범위 안만 — 저장 모양은 범위 밖 포함 전체 + 대상별 fileDiff)
 */
export type PlanMatch = {
    areaId: string;
    entityId: string;
    samePhys: boolean;
    source: 'working' | 'confirmed';
    ver: number | null;
};

/**
 * domain PlanRelation — 파일 참조 열로 만들 관계(file = 같은 파일 · target = 기존 부모 연결 · other = 다른 영역 참조). 관계 키 = domain planRelationKey(연결 컬럼 포함)
 */
export type PlanRelation = {
    child: string;
    columns: Array<{
        col: string;
        parentCol: string;
    }>;
    parentAreaId: string | null;
    parentEntityId: string | null;
    parentKind: 'file' | 'target' | 'other';
    parentPhys: string;
    status: 'new' | 'skip';
    take: boolean;
};

/**
 * 되살리기 후보 — 지운 항목 · 기준 확정본
 */
export type PlanRevive = {
    entityId: string;
    source: 'deleted' | 'confirmed';
    ver: number | null;
};

export type PlanTable = {
    action: 'add' | 'skip' | 'revive' | 'exclude';
    fileDiff: PlanFileDiff | null;
    /**
     * 열람 범위 밖 일치 대상 수
     */
    hiddenMatches: number;
    issues: Array<number>;
    matches: Array<PlanMatch>;
    phys: string;
    revive: PlanRevive | null;
    /**
     * 되살리기 후보가 있을 때 선택(revive = 원래 엔터티로 · new = 새로 추가), 후보 없으면 null
     */
    reviveChoice: 'revive' | 'new' | null;
};

/**
 * @neodb/domain PolicyBody — 모든 칸이 있어야 하고 모르는 칸은 400(field = 칸 경로)
 */
export type PolicyBody = {
    dbms: 'oracle' | 'postgresql';
    fields: {
        code: {
            abbr: PolicyRule;
            name: PolicyRule;
            value: PolicyRule;
            valueName: PolicyRule;
        };
        domain: {
            desc: PolicyRule;
            name: PolicyRule;
        };
        term: {
            abbr: PolicyRule;
            desc: PolicyRule;
            name: PolicyRule;
        };
        word: {
            abbr: PolicyRule;
            desc: PolicyRule;
            eng: PolicyRule;
            name: PolicyRule;
        };
    };
    model: {
        attr: {
            name: PolicyRule;
            phys: PolicyRule;
        };
        entity: {
            name: PolicyRule;
            phys: PolicyRule;
        };
        /**
         * 분류어 → 테이블 접미어. 분류어는 겹치지 않는다(화면이 빈 줄을 빼고 보낸다)
         */
        entitySuffix: Array<{
            a: string;
            w: string;
        }>;
        entitySuffixLvl: PolicyLevel;
    };
    modelInput: {
        /**
         * 컬럼의 용어와 코드 그룹의 도메인이 다름 — 막음 · 경고 · 끔, 없으면 경고. 선택 칸이라 판 3의 본문 · 지문이 바뀌지 않는다(T-P3-901)
         */
        codeGroup?: 'block' | 'warn' | 'off';
        defEmpty: 'block' | 'warn';
        defShort: PolicyLevel;
        minLen: number;
        /**
         * 고유식별 · 민감정보인데 암호화 없음 — 막음 · 경고 · 끔, 없으면 경고. 선택 칸이라 판 3의 본문 · 지문이 바뀌지 않는다(T-P3-801)
         */
        privacyEnc?: 'block' | 'warn' | 'off';
    };
    naming: {
        composeLvl: PolicyLevel;
        endsWithFormatWordLvl: PolicyLevel;
        /**
         * 도메인 소수점 기호
         */
        scaleSep: ',' | '_';
        /**
         * 단어 사이 기호 — 빈 글자 = 없음
         */
        sep: '_' | '' | '-';
        splitSuspectLvl: PolicyLevel;
    };
    schemaVersion: 2;
};

/**
 * @neodb/rules PolicyChange — 규칙마다 한 줄
 */
export type PolicyChange = {
    f: string;
    from: string;
    k: 'word' | 'domain' | 'term' | 'code' | 'entity' | 'attr' | 'naming' | 'sfx' | 'input';
    label: string;
    to: string;
};

/**
 * 설정 충돌 — block이 하나라도 있으면 저장하지 않는다(@neodb/rules policyConflicts)
 */
export type PolicyConflict = {
    f: string | null;
    k: PolicyRuleKind | null;
    lvl: 'block' | 'warn';
    msg: string;
};

export type PolicyCreateConflict = IdempotencyKeyConflict | PolicyStateConflict | SessionActorMismatchError;

export type PolicyDecideConflict = PolicyProposalStaleConflict | PolicyStateConflict | SessionActorMismatchError;

export type PolicyDecideRequest = {
    state: 'applied' | 'rejected';
};

/**
 * 저장 전 영향 — changes · conflicts는 만들 때 바로, result는 state = done일 때
 */
export type PolicyImpact = {
    /**
     * 견준 지금 판
     */
    baseVer: number;
    changes: Array<PolicyChange>;
    conflicts: Array<PolicyConflict>;
    createdAt: string;
    doneAt: string | null;
    errorCode: string | null;
    id: string;
    /**
     * 저장할 때 ack가 필요한가(@neodb/rules policyNeedsAck) — 끝나기 전에는 null
     */
    needsAck: boolean | null;
    result: PolicyImpactResult | null;
    state: 'queued' | 'running' | 'done' | 'failed';
};

export type PolicyImpactRequest = {
    body: PolicyBody;
};

export type PolicyImpactResult = {
    /**
     * 모델 속성 새 미준수 — 예시는 요청한 사람이 볼 수 있는 업무 영역만(수는 전체)
     */
    attrs: {
        block: number;
        /**
         * 테이블.컬럼
         */
        examples: Array<string>;
    };
    /**
     * 다시 검증해야 하는 엑셀 묶음
     */
    batches: number;
    /**
     * 사전 항목 — 새로 막힘 · 경고 · 통과, exempt = 막히지만 공통표준이라 예외. 예시 = 새로 막히는 것
     */
    dict: {
        block: number;
        examples: Array<{
            abbr: string;
            id: string;
            kind: 'word' | 'domain' | 'term' | 'entity-term' | 'code';
            name: string;
        }>;
        exempt: number;
        pass: number;
        warn: number;
    };
    modelInput: PolicyInputImpact | null;
    /**
     * 진행 중 신청 항목 중 새로 막히는 수
     */
    openItems: number;
    separator: PolicySeparatorImpact | null;
};

/**
 * 모델 입력 규칙을 바꿀 때만 — 정의 · 설명의 새 막음 · 경고 · 완화
 */
export type PolicyInputImpact = {
    block: number;
    ease: number;
    examples: Array<string>;
    warn: number;
};

/**
 * block 차단 · warn 경고 · off 미적용(아무 말도 하지 않는다)
 */
export type PolicyLevel = 'block' | 'warn' | 'off';

/**
 * 정책 느슨해짐 칸(domain PolicyLoosenValues)
 */
export type PolicyLoosenValues = {
    finalDict?: boolean;
    /**
     * 시스템 코드 → 모델 확정 최종 승인
     */
    finalModel?: {
        [key: string]: boolean;
    };
    selfAppr?: boolean;
};

export type PolicyProposal = {
    at: string;
    baseVer: number;
    by: Person;
    doneAt: string | null;
    doneBy: Person | null;
    f: string;
    id: number;
    k: PolicyRuleKind;
    label: string;
    no: string;
    rev: number;
    /**
     * open 검토 대기 · applied 반영 · rejected 거절
     */
    state: 'open' | 'applied' | 'rejected';
    want: string;
    why: string;
};

export type PolicyProposalList = {
    items: Array<PolicyProposal>;
};

/**
 * @neodb/domain checkPolicyProposalBody
 */
export type PolicyProposalRequest = {
    /**
     * 그 종류의 칸(@neodb/domain POLICY_RULE_FIELDS) — 속성(attr)은 표준 제외 규칙 이름 패턴(naPattern, POLICY_NA_FIELD)도 받는다: want = 쉼표로 구분한 이름 패턴(* = 아무 글자, T-P3-056 · BH-standardize-035)
     */
    f: string;
    k: PolicyRuleKind;
    want: string;
    why: string;
};

/**
 * 지금 rev
 */
export type PolicyProposalStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        rev: number;
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * @neodb/domain FieldRule — null · [] · all은 서로 다른 뜻
 */
export type PolicyRule = {
    /**
     * null = 글자 종류 제한 없음, [] = 허용 없음
     */
    chars: Array<'hangul' | 'upper' | 'lower' | 'digit' | 'space'> | null;
    lvl: PolicyLevel;
    /**
     * null = 길이 제한 없음
     */
    max: number | null;
    min: number | null;
    noDoubleSep: boolean;
    noLeadDigit: boolean;
    noReserved: boolean;
    /**
     * 기호 한 글자씩(공백 · 글자는 안 됨), 'all' = 모든 기호
     */
    special: Array<string> | 'all';
};

/**
 * 규칙이 있는 종류 — 사전 4종 · 모델 이름 2종
 */
export type PolicyRuleKind = 'word' | 'domain' | 'term' | 'code' | 'entity' | 'attr';

export type PolicySaveConflict = PolicyStaleConflict | PolicyStateConflict | SessionActorMismatchError;

/**
 * @neodb/domain checkPolicySaveBody
 */
export type PolicySaveRequest = {
    ack?: boolean;
    body: PolicyBody;
    impactId: string;
    /**
     * 사유 — 목업 저장 창에는 칸이 없어 비울 수 있다
     */
    why?: string;
};

export type PolicySaved = {
    changes: Array<PolicyChange>;
    policy: RulePolicy;
    what: string;
};

/**
 * 단어 구분자를 바꿀 때만 — 다시 검사할 용어 · 약어가 같아지는 쌍(@neodb/rules separatorImpact)
 */
export type PolicySeparatorImpact = {
    clashes: number;
    examples: Array<{
        a: string;
        abbr: string;
        b: string;
    }>;
    terms: number;
};

/**
 * 그사이 다른 사람이 저장했다 — 지금 판. 화면은 고치던 값을 남기고 새 판과의 차이를 보여 준다
 */
export type PolicyStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        ver: number;
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * conflicts 설정 충돌(막음 목록을 싣는다) · same 바뀐 것 없음 · impact 미리보기가 없거나 안 끝났거나 다른 판 · 다른 본문 · ack 확인 표시 필요 · decided 이미 처리한 제안
 */
export type PolicyStateConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        conflicts?: Array<PolicyConflict>;
        reason: 'conflicts' | 'same' | 'impact' | 'ack' | 'decided';
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type ProfileRequestBody = {
    name: string;
    org: string;
    why: string;
};

export type ProfileRequestResult = {
    /**
     * 확인할 수 있는 Admin 수(나 빼고) — 0이면 화면 경고
     */
    confirmers: number;
    request: AdminRequest;
};

export type ProfileValues = {
    name: string;
    org: string;
};

export type Project = {
    /**
     * 중지되지 않은 연결 계정 수
     */
    accounts: number;
    endWhy: string | null;
    /**
     * 끝난 날 — null = 진행 중(끝난 사업은 계정 양식에서 고를 수 없다)
     */
    endedAt: string | null;
    from: string;
    id: string;
    kind: 'out' | 'aud';
    name: string;
    rev: number;
    systems: Array<string>;
    to: string;
    vendor: string;
};

export type ProjectClose = {
    /**
     * 인수자 — 인계할 일이 없으면 null 가능
     */
    heir: string | null;
    /**
     * 중지할 계정(close-plan stop 중에서)
     */
    pick: Array<string>;
    /**
     * 종료 사유(기본값 ‘{사업명} 종료’)
     */
    why: string;
};

export type ProjectClosePlan = {
    areas: Array<{
        id: string;
        name: string;
        owner: string;
    }>;
    batches: Array<{
        by: string;
        file: string;
        id: string;
    }>;
    docs: Array<{
        id: string;
        req: string;
        title: string;
    }>;
    /**
     * 인수자 후보(rules isProjectHeir) — 비면 화면 ‘넘겨받을 내부 모델러 · DA가 없습니다’
     */
    heirs: Array<PersonRef>;
    /**
     * 사업 연결만 풀 내부 계정 · 나
     */
    inner: Array<PersonRef>;
    project: Project;
    /**
     * 중지할 외부 계정(기본 모두 고름)
     */
    stop: Array<PersonRef>;
};

export type ProjectCloseResult = {
    areas: number;
    batches: number;
    docs: number;
    heir: string | null;
    project: Project;
    stopped: Array<string>;
    unlinked: Array<string>;
};

export type ProjectCreate = {
    from: string;
    kind: 'out' | 'aud';
    name: string;
    /**
     * 대상 시스템 코드(‘전체’ 아님)
     */
    systems: Array<string>;
    to: string;
    /**
     * 용역사(비우면 빈 값)
     */
    vendor?: string;
};

export type ProjectPage = {
    items: Array<Project>;
    nextCursor: string | null;
};

/**
 * 사업 기간 변경 미리보기(F-1365 · 목업 settings.html 778줄) — 종료일을 바꾸면 사용 기한이 함께 바뀔 계정 수. 대상 = rules projectPeriodFollowers(이 사업 · 외주 · 감리 · 사용 기한 = 지금 종료일, 중지 포함 — orgUpdateProject와 같은 조건). 확인 창 문구 = domain projectPeriodConfirmText
 */
export type ProjectPeriodPlan = {
    project: string;
    /**
     * 사업 rev — orgUpdateProject If-Match에 그대로
     */
    rev: number;
    /**
     * 지금 종료일
     */
    to: string;
    /**
     * 함께 바뀔 계정 수(새 종료일이 지금과 같으면 orgUpdateProject는 0명을 바꾼다)
     */
    usersFollow: number;
};

export type ProjectUpdate = {
    /**
     * 새 종료일(시작일 이후)
     */
    to: string;
};

export type ProjectUpdateResult = {
    project: Project;
    /**
     * 사용 기한을 함께 바꾼 계정 수
     */
    usersUpdated: number;
};

export type Publication = {
    adds: number;
    at: string;
    by: Person;
    /**
     * 변경 기록 수
     */
    changes: number;
    chgs: number;
    /**
     * 항목 수(같은 항목의 여러 변경은 하나)
     */
    items: number;
    /**
     * 사용 중지(삭제 포함)
     */
    rets: number;
    round: number;
    why: string;
};

export type PublicationDetail = {
    adds: number;
    at: string;
    by: Person;
    changeItems: Array<PublicationItem>;
    /**
     * 변경 기록 수
     */
    changes: number;
    chgs: number;
    /**
     * 항목 수(같은 항목의 여러 변경은 하나)
     */
    items: number;
    nextCursor: string | null;
    /**
     * 사용 중지(삭제 포함)
     */
    rets: number;
    round: number;
    why: string;
};

export type PublicationItem = {
    act: 'add' | 'change' | 'retire' | 'delete';
    docId: string;
    docVisible: boolean;
    itemId: string | null;
    itemKey: string;
    kind: DictKind;
    name: string;
};

export type PublicationPage = {
    items: Array<Publication>;
    nextCursor: string | null;
};

export type PublicationState = {
    at: string | null;
    by: Person | null;
    pending: {
        adds: number;
        /**
         * 변경 기록 수
         */
        changes: number;
        chgs: number;
        /**
         * 항목 수(같은 항목의 여러 변경은 하나)
         */
        items: number;
        /**
         * 사용 중지(삭제 포함)
         */
        rets: number;
        targetHash: string;
    };
    /**
     * 지금 차수(0 = 공표 전)
     */
    round: number;
    why: string | null;
};

export type PublishConflict = PublishStaleConflict | PublishEmptyConflict | IdempotencyKeyConflict | SessionActorMismatchError;

/**
 * 공표할 변경이 없음
 */
export type PublishEmptyConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        reason: 'empty';
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type PublishRequest = {
    targetHash: string;
    why: string;
};

/**
 * round = 그사이 다른 공표 · targets = 확인한 뒤 대상이 바뀜
 */
export type PublishStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        reason: 'round' | 'targets';
        state: PublicationState;
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * not_archived = 삭제 보관이 아님 · pending = 진행 중 신청 · referenced = 참조가 남음
 */
export type PurgeBlockedConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        reason: 'not_archived' | 'pending' | 'referenced';
        refs: PurgeRefs | null;
        text: string;
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type PurgeCheck = {
    block: {
        reason: 'not_archived' | 'pending' | 'referenced';
        refs: PurgeRefs | null;
        /**
         * 참조 글(‘모델 2곳 · 용어 3개’) — 다른 이유면 빈 문자열
         */
        text: string;
    } | null;
    /**
     * 근거 결재 — 삭제가 반영된 문서
     */
    doc: {
        id: string;
        visible: boolean;
    } | null;
    impact: {
        confirmed: number;
        review: number;
        work: number;
    } | null;
    name: string;
    ver: number;
};

export type PurgeConflict = PurgeBlockedConflict | PurgeStaleConflict | SessionActorMismatchError;

export type PurgeLogEntry = {
    at: string;
    doc: {
        id: string;
        visible: boolean;
    } | null;
    id: string;
    itemId: string;
    kind: DictKind;
    name: string;
    who: Person;
    why: string;
};

export type PurgeLogPage = {
    items: Array<PurgeLogEntry>;
    nextCursor: string | null;
    total: number;
};

/**
 * 남은 참조 수(@neodb/rules DictRefCounts) — archived = 외래 키가 남은 삭제 보관 항목(먼저 영구 삭제)
 */
export type PurgeRefs = {
    archived: number;
    codes: number;
    domains: number;
    models: number;
    terms: number;
};

export type PurgeRequest = {
    /**
     * 항목 이름과 글자 그대로 같아야 한다 — 다르면 400 VALIDATION_FORMAT(field confirmName)
     */
    confirmName: string;
    why: string;
};

/**
 * 지금 항목 버전
 */
export type PurgeStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        ver: number;
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type RefCandidateArea = {
    areaId: string;
    /**
     * 원본 최신 확정본 판 — EntityRef.ver
     */
    baseVer: number | null;
    entities: Array<RefCandidateRow>;
    msg: string | null;
    name: string;
    reason: RefImportDenyReason | null;
};

export type RefCandidateList = {
    areaId: string;
    items: Array<RefCandidateArea>;
};

export type RefCandidateRow = {
    id: string;
    /**
     * 가져오면 문서에 넣을 참조 사본의 엔터티 id(domain refImportJudge localId) — 로컬 엔터티 · 다른 참조 사본과 겹치지 않으면 원본 id, 겹치면 원본영역_원본ID(그것도 겹치면 _2 …, 목업 model.html 3392 ~ 3395 addRef). 막히면 null
     */
    localId: string | null;
    msg: string | null;
    name: string;
    ok: boolean;
    phys: string;
    reason: RefImportDenyReason | null;
};

/**
 * @neodb/domain REF_IMPORT_DENY_REASONS — 문구는 REF_IMPORT_MSG. 중복(already_ref) = 원본 영역 + 원본 ID가 같은 참조가 이미 있음. 로컬 ID 충돌은 이유가 아니다(RefCandidateRow.localId)
 */
export type RefImportDenyReason = 'same_area' | 'other_system' | 'no_confirmed' | 'not_in_confirmed' | 'already_ref';

export type ReservedSystemCode = {
    code: string;
    /**
     * 영구 삭제한 시스템 이름
     */
    name: string;
    purgedAt: string;
};

export type ReservedSystemCodeList = {
    /**
     * 코드 순. 비면 화면은 줄을 숨긴다(BH-settings-150)
     */
    items: Array<ReservedSystemCode>;
};

export type RestorePlanChangedError = {
    code: 'RESTORE_PLAN_CHANGED';
    /**
     * @neodb/domain RestorePlanChangedDetail
     */
    detail: {
        review: Array<{
            id: string;
            /**
             * 항목 종류(entity · attr · rel · memo · view)
             */
            kind: string;
            /**
             * 다시 볼 이유(406kc — 예 changed_by_other · forced · dropped)
             */
            why: string;
        }>;
        /**
         * 서버가 본 지금 순번 — 다시 비교할 때 새 baseSeq
         */
        seq: number;
    };
    message: string;
    requestId?: string;
};

export type RestoreStateConflict = {
    code: 'LOCK_HELD' | 'CONFLICT_STATE' | 'CONFLICT_FROZEN';
    detail?: {
        reason?: string;
        state?: string;
    };
    message: string;
    requestId?: string;
};

/**
 * 등록 · 수정 본문에 더하는 선택 칸(F-1496 · D-155) — 저장 뒤 역할에 rules riskyCombo 문구가 있고 저장 전과 다르면(@neodb/domain riskyWhyNeeded) 필수: 없으면 400 VALIDATION_REQUIRED_INPUT(field riskyWhy — ‘위험한 겸임 사유를 입력하세요’), 200자 넘으면 400 VALIDATION_FORMAT. 저장하면 감사 행(사용자 등록 · 역할 변경)의 why 끝에 ‘ · 위험한 겸임: {riskyCombo} — {riskyWhy}’를 붙이고 after.riskyWhy에도 남긴다. 높은 역할이 두 사람 확인으로 가면 확인 요청(admin_requests.why)에도 함께 실린다. 필요 없을 때 보내면 무시하지 않고 그대로 감사에 남긴다
 */
export type RiskyWhy = {
    riskyWhy?: string;
};

export type Role = 'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor';

/**
 * 요청 창 선택지(rules roleChangeOptions — 목업 RQ): key = 역할(owner · da · modeler · admin) · sys:<시스템 코드> · off, label = 목업 글자(‘DA 추가’ · ‘담당 시스템 추가 — {시스템}’ · ‘역할 해제’). 시스템 선택지는 요청한 사람의 조회 범위 안 시스템만(rules visibleSystems — TP4201-04 · D-144 ③)
 */
export type RoleChangeOption = {
    key: string;
    label: string;
};

/**
 * 역할 변경 요청(admin_requests kind role_change) 거절 본문(BH-settings-122 — 목업 754줄은 사유 칸 없이 [거절]) — why 선택(없거나 빈 글이면 빈 글로 저장). 다른 종류의 거절 본문은 org AdminRequestRejectBody(why 필수) 그대로
 */
export type RoleChangeRejectBody = {
    why?: string;
};

/**
 * 역할 · 시스템 변경 요청 본문(목업 mypage.html 119 ~ 123줄 — 요청 역할 · 사유 *). 검사 = domain parseRoleChangeRequest(사유 공백만 = 400 VALIDATION_REQUIRED_INPUT ‘사유를 입력해야 합니다’) + rules roleChangeDeny(고를 수 없는 값 = 400 VALIDATION_REQUIRED_SELECT field want)
 */
export type RoleChangeRequestBody = {
    role?: 'owner' | 'da' | 'modeler' | 'admin';
    system?: string;
    want: 'role' | 'system' | 'off';
    why: string;
};

/**
 * 역할 · 시스템 변경 요청(kind role_change)의 after — 바라는 것 하나(T-P4-201 · F-1260 · domain RoleChangeValues). want role = 역할 추가(role), system = 담당 시스템 추가(system), off = 역할 해제. before = 요청 때 역할 · 담당(RoleGrantValues — 바뀌면 stale)
 */
export type RoleChangeValues = {
    /**
     * want role일 때만
     */
    role?: 'owner' | 'da' | 'modeler' | 'admin';
    /**
     * want system일 때만 — 시스템 코드
     */
    system?: string;
    want: 'role' | 'system' | 'off';
};

/**
 * 역할 · 담당 전체 값(domain RoleGrantValues)
 */
export type RoleGrantValues = {
    areas: Array<string>;
    roles: Array<Role>;
    systems: Array<string>;
};

export type RoleImpact = {
    /**
     * 사용 중 기관 담당자 수(중지 · 기한 만료 제외 — rules countsAsActiveOwner)
     */
    activeOwners: number;
    confirm: {
        areas: Array<string>;
        roles: Array<Role>;
        systems: Array<string>;
    } | null;
    /**
     * 이 변경을 확인할 수 있는 사람 수(신청자 · 대상 제외)
     */
    confirmers: number;
    /**
     * rules highRoleGate — boot = 첫 기관 담당자 바로 지정, confirm = 아래 부분은 기관 담당자 확인 대기
     */
    gate: 'ok' | 'boot' | 'confirm';
    /**
     * 처리하던 결재에서 빠지는 문서
     */
    lostDocs: Array<string>;
    minus: Array<string>;
    /**
     * 그중 다른 처리자가 없는 문서
     */
    orphanDocs: Array<string>;
    /**
     * 늘어나는 일(권한 id — 이름은 rules PERMS n)
     */
    plus: Array<string>;
    /**
     * 위험한 겸임(rules riskyCombo) — 있으면 사유 필수
     */
    risky: string | null;
    systems: {
        after: Array<string>;
        before: Array<string>;
    } | null;
};

export type RoleImpactRequest = {
    areas?: Array<string>;
    roles: Array<Role>;
    systems: Array<string>;
    /**
     * 저장할 사용 기한(D-137) — 저장과 같은 변경 후 기한으로 첫 기관 담당자를 판단. 없으면 지금 기한
     */
    until?: string | null;
    /**
     * null = 새 계정
     */
    userId: string | null;
};

/**
 * 수정 응답에 더하는 칸(BH-settings-123) — 이 저장으로 그 사람의 대기 중 역할 변경 요청(admin_requests kind role_change)이 채워지면(rules roleChangeConfirmCheck === ok) 같은 트랜잭션에서 요청을 ok(decided_by = 저장한 사람)로 닫고 본인에게 알림(제목 @neodb/domain roleChangeDoneTitle(저장 뒤 역할)) — 닫은 요청 번호(AR-…), 없으면 null. 채워지지 않았으면 요청은 그대로 대기
 */
export type RoleRequestDone = {
    roleRequestDone: string | null;
};

/**
 * 검수 기준 한 판 — 저장한 적이 없으면 ver 3 · at null · by null(기본값)
 */
export type RulePolicy = {
    at: string | null;
    body: PolicyBody;
    by: Person | null;
    ver: number;
};

/**
 * 변경 이력 한 줄
 */
export type RulePolicyVersion = {
    at: string | null;
    by: Person | null;
    changes: Array<PolicyChange>;
    current: boolean;
    ver: number;
    what: string;
    why: string;
};

export type RulePolicyVersionPage = {
    items: Array<RulePolicyVersion>;
    nextCursor: string | null;
};

export type SamlAcsForm = {
    /**
     * 시작 때 준 state
     */
    RelayState: string;
    /**
     * base64 SAML Response
     */
    SAMLResponse: string;
};

/**
 * 범위 거부(403 FORBIDDEN_SCOPE)의 detail(F-1260 · D-123 ⑤ · @neodb/domain scopeDeniedDetail) — 요청 경로 · 질의에 사용자가 넣은 시스템 코드를 그대로 되돌릴 때만 싣는다(꼴이 SYSTEM_CODE_RE에 맞을 때). 입력 하나로만 정해지므로 조회 범위 밖 시스템과 없는 시스템에 존재 여부와 상관없이 같은 모양이다 — 이름 · 존재 여부 · 담당자 같은 새 정보는 싣지 않는다. 업무 영역(areaId)으로 거부할 때는 시스템 코드를 싣지 않는다(영역 → 시스템 연결이 새 정보). 화면(403 · 조회 범위 밖)은 이 값으로 범위 문구 · [담당 시스템 추가 요청](mypage.html?req=sys&sys=)을 채운다(BH-error-021 · 022). 되돌리기: 이 칸을 빼면 이전 응답(코드 없음).
 */
export type ScopeDeniedDetail = {
    /**
     * 요청에 넣은 시스템 코드 그대로
     */
    systemCode: string;
};

/**
 * 409 SESSION_ACTOR_MISMATCH(F-721 · T-P3-001) — 쓰기 요청의 행위자 헤더(X-NeoDB-Actor)가 없거나(missing) 세션 계정과 다르면(mismatch) 쓰기 전에 거절한다. @neodb/domain ACTOR_MISMATCH_REASONS
 */
export type SessionActorMismatchError = {
    code: 'SESSION_ACTOR_MISMATCH';
    detail: {
        reason: 'missing' | 'mismatch';
    };
    message: string;
    requestId?: string;
};

/**
 * 세션 남은 시간 값(BH-_shell-061 — 입력 없이 idleMin - warnMin분이면 남는 알림, idleMin분이면 만료 화면). 화면 문구 domain sessionWarnText · sessionKeepText, 계산 rules sessionRemaining
 */
export type SessionTiming = {
    /**
     * 절대 만료(iam.sessions.expires_at)
     */
    absoluteExpiresAt: string;
    idleMin: number;
    warnMin: number;
};

export type SheetMapping = {
    columns: Array<HeaderColumn>;
    data: boolean;
    legacy: boolean;
    missing: Array<string>;
    req: string;
    sheet: string;
};

/**
 * 스냅샷 해시 — 'sha256:' + 소문자 16진수 64자(목업 snapHash · @neodb/domain snapHashLabel). DB는 64자만 저장
 */
export type SnapHashLabel = string;

/**
 * 그 사본의 비교 기준(신청 때 기록한 직전 확정본 baseVer · baseHash) 대비 — 안정 id로 짝짓기(목업 compOf · WR-17). 비교 기준이 없으면 모두 add
 */
export type SnapshotItemChange = 'add' | 'change' | 'del' | 'same';

export type SnapshotItemPage = {
    /**
     * 비교 기준 확정본 해시
     */
    baseHash: SnapHashLabel | null;
    /**
     * 비교 기준 — 사본에 기록된 직전 확정 버전(뒤에 확정이 더 생겨도 바뀌지 않는다)
     */
    baseVer: number | null;
    items: Array<SnapshotItemRow>;
    nextCursor: string | null;
    snapshotHash: SnapHashLabel;
    /**
     * 조건에 맞는 전체 줄 수
     */
    total: number;
};

/**
 * 결재함 [제출 사본 항목] 탭 한 줄(02-flows 561 — 엔터티 · 테이블 · 속성 · 컬럼 · 타입 · 길이 · 소수점 · 설명). 참조 사본 엔터티는 넣지 않는다
 */
export type SnapshotItemRow = unknown & {
    attr: string;
    attrId: string;
    change: SnapshotItemChange;
    column: string;
    desc: string;
    entity: string;
    /**
     * (선택 · T-P3-004 · F-754) 엔터티 자체의 비교 결과 — add(새 엔터티) · change(엔터티명 · 테이블명 · 정의 중 바뀜) · same · del(기준에만 있음 — 그 엔터티의 del 행)
     */
    entityChange?: SnapshotItemChange;
    /**
     * (선택 · T-P3-004 · F-754) 이 행 엔터티의 정의(설명) — 엔터티 머리 줄(목업 approvals.html 589줄)
     */
    entityDesc?: string;
    entityId: string;
    /**
     * (선택 · T-P3-004 · F-754) 엔터티 행 전 값 전체 — entityChange = change일 때만 싣는다(비교 기준 짝 엔터티의 엔터티명 · 테이블명 · 정의). 화면은 바뀐 칸만 골라 ‘엔터티명 · 테이블명 · 정의 바뀜 (v(N-1): …)’로 보인다(목업 589줄)
     */
    entityWas?: {
        desc: string;
        entity: string;
        table: string;
    };
    len: number | null;
    /**
     * (선택 · T-P3-004 · BH-approvals-166) 같은 컬럼명을 지우고 다시 추가 — change = add 행인데 같은 엔터티(안정 id 짝) 기준 쪽에 짝 없는 같은 물리명 컬럼(대소문자 무시)이 있다. 화면 ‘재추가’ 배지(운영 데이터 확인 필요). 칸 없음 = false
     */
    readd?: boolean;
    scale: number | null;
    table: string;
    /**
     * (선택 · T-P3-004 · BH-approvals-166) 같은 테이블명을 지우고 다시 만듦 — 이 행의 엔터티가 기준 쪽에 짝이 없는데(새 엔터티) 짝 없는 기준 엔터티에 같은 테이블명이 있다. 화면 엔터티 머리 ‘같은 테이블명을 지우고 다시 만듦 — 운영 데이터 확인 필요’. 같은 엔터티의 모든 행이 같은 값. 칸 없음 = false
     */
    tableReadd?: boolean;
    /**
     * 논리 타입 축약(V · N · D …)
     */
    type: string | null;
    /**
     * (선택 · T-P2-G6F20 · F-748 · BH-model-468) 바꾸기 전 값 — change = change 행에만 싣는다(add · del · same 행은 칸 없음). 비교 기준(직전 확정본) 짝의 값 가운데 **이 행과 다른 칸만** 담는다 — 목업 approvals.html 588줄(바뀐 칸만 새 값 + 취소선 옛 값 ‘v(N-1) 값’) · 589줄(엔터티명 · 테이블명이 바뀌면 v(N-1) 값). 지원 범위는 이 행의 칸뿐이다 — 엔터티명(entity) · 테이블명(table)과 속성 칸(attr · column · type · len · scale · desc). 행은 속성 단위로 만들어지고 desc는 속성 설명이므로 589줄의 엔터티 설명 변경 전 값은 이 계약으로 지원하지 않는다(후속 계약 항목). 이름(attr)과 물리명(column)을 함께 바꿔도 안정 id로 같은 행이므로(WR-17) 한 행의 was에 둘 다 담긴다(삭제 + 추가로 보이지 않음). 키 이름 · 꼴은 이 행의 같은 이름 칸과 같다. 옛 응답(칸 없음)은 전 값을 모른다는 뜻 — 화면은 새 값만 보인다
     */
    was?: {
        attr?: string;
        column?: string;
        desc?: string;
        entity?: string;
        len?: number | null;
        scale?: number | null;
        table?: string;
        /**
         * 논리 타입 축약(V · N · D …)
         */
        type?: string | null;
    };
};

export type SourceAt = {
    row: number;
    sheet: string;
};

export type SseBye = {
    code: 'SESSION_REVOKED' | 'SESSION_EXPIRED' | 'AUTH_REQUIRED' | 'TOO_MANY' | 'SHUTDOWN';
    reconnect: boolean;
};

export type SseChanged = {
    /**
     * approvals = 신청번호, work · model = 업무 영역 id, dict = '*'(식별자 없음 — 사전 항목이 결재로 확정됨. 무엇이 바뀌었는지는 싣지 않고, dict.view가 있는 지금 쓸 수 있는 사람 모두에게 간다. 모델 화면은 표준 연결 판정을 다시 읽는다)
     */
    id: string;
    what: 'approvals' | 'work' | 'model' | 'dict';
};

export type SseNotification = {
    item: Notification;
    unread: number;
};

export type SseRead = {
    unread: number;
};

export type SseReady = {
    /**
     * true = 놓친 알림을 다 다시 보내지 못했거나 서버가 신호를 놓쳤다. 화면은 이 값과 상관없이 ready마다 다시 읽는다
     */
    resync: boolean;
    unread: number;
    userId: string;
};

export type SsoStart = {
    /**
     * POST면 폼 칸(SAMLRequest · RelayState), GET이면 null
     */
    fields: {
        [key: string]: string;
    } | null;
    method: 'GET' | 'POST';
    protocol: 'saml' | 'oidc';
    url: string;
};

/**
 * @neodb/domain STD_ALIGN_ACTIONS — 목업 문구는 STD_ALIGN_ACTION_LABEL(용어 적용 · 신청 중 용어로 맞춤 · 다른 용어로 연결 · 예외로 유지 · 비대상 지정 · 용어 신청 묶음 · 분해 확인 후 용어 신청 · 후보 등록 · 선행 승인 대기)
 */
export type StdAlignAction = 'apply_term' | 'wait_term' | 'relink' | 'keep_ex' | 'mark_na' | 'request_term' | 'decompose_request' | 'cand_register' | 'wait_prior';

/**
 * 409 — 기준 바뀜 · 멱등 키 충돌 · 상태(결재 중 LOCK_HELD · 확정본 · collab 불가 CONFLICT_STATE · 고정 중 CONFLICT_FROZEN) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)
 */
export type StdAlignApplyConflict = AlignBasisChangedError | IdempotencyKeyConflict | StdAlignStateConflict | SessionActorMismatchError;

/**
 * StdAlignPick + was 필수 — 미리보기 응답 change.was 그대로(§13.1 316줄 ‘미리보기 당시 값’). was는 항목 종류 · 처리 방법별 비교 필드(@neodb/domain alignWatch) **전체**를 담아야 한다(값 null 허용 · 키 누락 = 400 VALIDATION_REQUIRED_INPUT, field picks[i].was — domain alignWasMissing). 빈 객체 · 일부 필드만이면 동료 편집을 견줄 수 없다(TP2501-07). 엔터티 apply_term은 doc(신청 연결)도 비교 필드다 — 승인 완료(T-DONE) 행 반영이 신청 연결을 지우므로(D-082 덧붙임 2 · 목업 model.html 2750). entityId는 StdAlignPick과 같다(F-1212)
 */
export type StdAlignApplyPick = unknown & {
    action: StdAlignWizardAction;
    docId?: string;
    /**
     * 대상 엔터티 id(F-1212) — 속성이면 소속 엔터티, 엔터티면 itemId
     */
    entityId?: string;
    itemId: string;
    kind: StdAlignItemKind;
    proposal?: StdAlignPickProposal;
    termId?: string;
    was: StdAlignValues;
    why?: string;
};

export type StdAlignApplyRequest = {
    basis: JudgeBasis;
    picks: Array<StdAlignApplyPick>;
    /**
     * 요청이 온 화면 — 없으면 align. wizard(용어 자동분석 ⑤)면 rules alignChanges 대신 wizardChanges로 계산하고, 되돌릴 시점 · 감사에 ‘용어 자동분석 반영’으로 남긴다. 동료 편집 보호 · 잠금 · 멱등 · 한 묶음 저장은 그대로
     */
    source?: 'align' | 'wizard';
};

/**
 * @neodb/rules alignChanges 한 항목 — fields = 실제로 바뀌는 필드 전후(빈 객체 = 모델 변경 없음), was = 비교 필드의 지금 값(적용 요청에 그대로), skip = 계산하지 못한 까닭(적용 안 함)
 */
export type StdAlignChange = {
    action: StdAlignWizardAction;
    entityId: string;
    fields: StdAlignFieldChanges;
    itemId: string;
    kind: StdAlignItemKind;
    skip?: 'gone' | 'not_allowed' | 'no_term' | 'no_doc' | 'no_why';
    was: StdAlignValues;
};

export type StdAlignFieldChange = {
    after: StdAlignValue;
    before: StdAlignValue;
};

/**
 * 필드 → 전후(바뀌는 필드만)
 */
export type StdAlignFieldChanges = {
    cand?: StdAlignFieldChange;
    doc?: StdAlignFieldChange;
    domain?: StdAlignFieldChange;
    len?: StdAlignFieldChange;
    name?: StdAlignFieldChange;
    phys?: StdAlignFieldChange;
    s?: StdAlignFieldChange;
    scale?: StdAlignFieldChange;
    t?: StdAlignFieldChange;
    term?: StdAlignFieldChange;
    why?: StdAlignFieldChange;
};

/**
 * 투영 머리(model.judge_heads). 투영이 아직 없으면 state building · basis null · counts 0 · stale true(화면 ‘판정 갱신 중’). stale = state가 building · stale이거나 머리 세대 < 지금 세대
 */
export type StdAlignHead = {
    basis: JudgeBasis | null;
    builtAt: string | null;
    check: {
        block: number;
        warn: number;
    } | null;
    counts: StdJudgeCounts;
    stale: boolean;
    state: JudgeHeadState;
};

/**
 * 가져오기(model_imports) 요약 — id = 가져오기 id, 수는 그 가져오기를 적용한 변경 묶음으로 센다. 목업 standardize.html 118 ~ 123줄 진입 문구(&from=import&imp=<id> — ‘테이블 n · 컬럼 n · 경고 n’). 행을 거르지는 않는다
 */
export type StdAlignImport = {
    at: string;
    cols: number;
    id: string;
    src: 'excel' | 'ddl';
    tables: number;
    /**
     * 그 가져오기의 경고 수(문제 목록 lv = warn — 목업 ‘경고 n(모델 검증에서 처리)’)
     */
    warnings: number;
};

/**
 * entity = 엔터티(테이블명) 행 · attr = 속성 행
 */
export type StdAlignItemKind = 'entity' | 'attr';

export type StdAlignJudgeName = {
    /**
     * 엔터티 행 판정(테이블명)이면 그 엔터티, 속성 이름이면 소속 엔터티(제안 키)
     */
    entityId?: string;
    name: string;
    phys?: string;
};

export type StdAlignJudgeRequest = {
    items: Array<StdAlignJudgeName>;
};

export type StdAlignJudgeResult = {
    basis: JudgeBasis;
    items: Array<StdAlignJudgeRow>;
};

export type StdAlignJudgeRow = {
    cand: string | null;
    code: StdJudgeCode;
    entityId?: string;
    name: string;
    proposal: StdAlignProposal | null;
    reason: StdReason | null;
    st: StdJudgeState;
};

export type StdAlignList = {
    head: StdAlignHead;
    import: StdAlignImport | null;
    items: Array<StdAlignRow>;
    nextCursor: string | null;
};

/**
 * 고른 행(@neodb/domain StdAlignPick) — 대상은 안정 id로만 찾는다(이름으로 찾지 않음). termId = 용어 적용 · 다른 용어로 연결(relink 필수), docId = 신청 중 용어로 맞춤(필수 — approvalsCreate 결과 · 진행 중 문서), why = 예외로 유지 · 비대상 지정(필수). entityId(F-1212) = 대상의 엔터티(속성이면 소속 엔터티, 엔터티면 itemId와 같음 — 다르면 400) — 속성 id는 엔터티 안에서만 고유하므로 (entityId, itemId) 쌍으로 찾는다. web은 늘 보낸다. 없으면(옛 web) 그 속성 id가 문서에서 한 엔터티에만 있을 때만 그 엔터티로 처리하고, 둘 이상이면 409 CONFLICT_STATE(field picks[i].entityId · detail { reason: ambiguousItem, itemId, entityIds }) — 첫 번째를 고르지 않는다
 */
export type StdAlignPick = {
    action: StdAlignWizardAction;
    docId?: string;
    /**
     * 대상 엔터티 id(F-1212) — 속성이면 소속 엔터티, 엔터티면 itemId
     */
    entityId?: string;
    itemId: string;
    kind: StdAlignItemKind;
    proposal?: StdAlignPickProposal;
    termId?: string;
    was?: StdAlignValues;
    why?: string;
};

export type StdAlignPickProposal = {
    domainId?: string;
    name: string;
    phys?: string;
};

export type StdAlignPreview = {
    basis: JudgeBasis;
    changes: Array<StdAlignChange>;
    review: Array<StdAlignReviewItem>;
    summary: StdAlignSummary;
};

/**
 * 409 — 상태(결재 중 LOCK_HELD · 확정본 · collab 불가 CONFLICT_STATE · 고정 중 CONFLICT_FROZEN) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)
 */
export type StdAlignPreviewConflict = StdAlignStateConflict | SessionActorMismatchError;

export type StdAlignPreviewRequest = {
    picks: Array<StdAlignPick>;
    /**
     * 요청이 온 화면 — 없으면 align. wizard(용어 자동분석 ⑤)면 rules alignChanges 대신 wizardChanges로 계산하고, 되돌릴 시점 · 감사에 ‘용어 자동분석 반영’으로 남긴다. 동료 편집 보호 · 잠금 · 멱등 · 한 묶음 저장은 그대로
     */
    source?: 'align' | 'wizard';
};

/**
 * 제안(목업 행 아랫줄) — 사전에 있는 용어면 termId와 그 이름 · 약어 · 도메인, 신청할 용어면 termId null과 분해 약어 · 추정 도메인
 */
export type StdAlignProposal = {
    domainId: string | null;
    name: string;
    phys: string;
    termId: string | null;
};

/**
 * @neodb/domain StdAlignResult — 적용 0건이면 changeBatchId · seqFrom · seqTo · checkpointId null. counts = 적용 뒤 다시 판정한 상태별 수. 화면 문구(목업 463줄) ‘표준 맞추기 — 적용 n건 · 재검토로 남김 m건’
 */
export type StdAlignResult = {
    applied: number;
    changeBatchId: string | null;
    /**
     * 묶음 적용 직전 시점 id(`<seq>-before_bulk` — 시점 목록 modelCheckpointsList · 되돌리기 modelCheckpointsRestore의 id). collab bulk가 묶음 직전 순번(seqFrom - 1)에 남긴 시점이다. 화면 [실행 취소]가 이 시점으로 되돌린다(F-608). 적용 0건 · 시점 행이 없으면 null
     */
    checkpointId: string | null;
    counts: StdJudgeCounts;
    review: Array<StdAlignReviewItem>;
    seqFrom: number | null;
    seqTo: number | null;
};

/**
 * 재검토로 남긴 대상(목업 drawRev) — changed 그사이 비교 필드가 바뀜(fields = 미리보기 → 지금) · gone 지워짐. why 값은 403b BatchReviewItem과 같은 이름. entityId(F-1212 — 늘 채움) = 대상의 엔터티(속성 id는 엔터티 안에서만 고유)
 */
export type StdAlignReviewItem = {
    /**
     * 대상 엔터티 id — 속성이면 소속 엔터티, 엔터티면 itemId. entityId 없는 옛 요청에서 사라진 속성처럼 엔터티를 알 수 없으면 빈 문자열
     */
    entityId: string;
    fields?: StdAlignFieldChanges;
    itemId: string;
    kind: StdAlignItemKind;
    why: 'changed' | 'gone';
};

/**
 * 목록 한 행 = 투영 칸(attr_idx · entity_idx) + 고를 수 있는 처리(@neodb/rules alignActions — 목업 procOpts + 일괄 줄) + 제안. 목업 표 머리 51줄(상태 · 테이블 · 이름(현재/제안) · 물리명(현재 → 제안) · 도메인 · 처리 · 진단)
 */
export type StdAlignRow = {
    /**
     * 이 행에서 고를 수 있는 처리 — 빈 배열이면 고를 수 없는 행(표준 · 예외 · 비대상 · 연결된 신청 중)
     */
    actions: Array<StdAlignAction>;
    /**
     * 승인 대기 · 후보 · 미등록 단어(W-PEND · W-CAND · W-UNREG — W-UNREG는 판정 규칙 판 3부터, F-636)
     */
    cand: string | null;
    /**
     * W-CAND 후보 상태(후보 큐가 생기기 전에는 null)
     */
    candSt: string | null;
    code: StdJudgeCode;
    /**
     * (선택) 이 행에 이어진 진행 중 용어 신청 문서 id — 두 경로뿐이다. ① 처리에 wait_term(신청 중 용어로 맞춤)이 있는 행: 같은 종류(속성 = 용어 · 엔터티 = 엔터티 용어) · 같은 이름(속성은 제안 이름, 없으면 지금 이름)의 추가 항목을 반려되지 않은 채 품은 진행 중 사전 신청 가운데 호출자가 볼 수 있는 문서 중 가장 먼저 올린 문서. ② 이미 신청에 연결된 행(st req · 처리에 wait_term 없음 — F-740 · 목업 standardize.html 166 ~ 169): 모델에 기록된 연결 문서(reqDoc)가 D-057 §2 연결 판정(@neodb/rules stdJudge linkState — 그 문서에 행과 같은 이름 · 종류의 반려되지 않은 추가 항목이 있고 문서가 진행 중)을 통과하고 호출자가 볼 수 있을 때만. 볼 수 있음 = 결재 상세와 같은 열람 판정(§13.2 · canUserSeeDoc). 어느 쪽도 아니면 칸을 생략한다(문서 존재를 드러내지 않는다). 엔터티 T-DONE 행에 apply_term을 적용하면 신청 연결(reqDoc)을 지우므로(D-082 덧붙임 2 · 목업 model.html 2750) 그 뒤 목록에서는 ② 경로의 doc이 사라진다. ① 경로의 doc만 미리보기 · 적용 pick.docId로 보낸다(F-610 — wait_term 처리의 신청 문서). ② 경로(이미 신청에 연결된 행)의 doc은 표시용(연결 문서 번호 · 링크)이고 pick.docId로 보내지 않는다
     */
    doc?: string;
    /**
     * T-WAIT · W-PEND · T-ENDED · T-DONE의 신청 문서 번호 — 이 사람이 볼 수 있는 문서만(아니면 null)
     */
    docId: string | null;
    domainId: string | null;
    entityId: string;
    entityName: string;
    /**
     * 연결 용어가 사전에서 사라짐(T-GONE)
     */
    gone: boolean;
    /**
     * model-doc 안정 id(속성 · 엔터티)
     */
    itemId: string;
    kind: StdAlignItemKind;
    len: number | null;
    name: string;
    phys: string;
    proposal: StdAlignProposal | null;
    reason: StdReason | null;
    rule: {
        msg: string;
        name: string;
    } | null;
    s: StdStatus;
    scale: number | null;
    /**
     * (선택) 판정 입력 지문(T-P2-G6F26 · D-086) — 이 행 판정(st · code · s)을 낸 문서 입력의 지문. @neodb/rules judgeInputSigs(attrJudgeSig · entityJudgeSig)가 std-judge가 그 행 판정에 읽는 문서 칸만으로 만든 **해시 지문**(정규화한 입력의 SHA-256 앞 32자 16진수 — 원문 문서 ID · 이름 · 용어 id가 복원되지 않는다, TPG6F26-01)이고, 투영이 판정과 같은 모델에서 함께 저장한다(판정 뒤 문서를 다시 읽지 않는다). 화면은 이 값이 지금 문서 행의 지문과 같을 때만 이 행 판정을 지금 문서의 판정으로 쓴다. 문서 밖 입력(사전 · 검수 기준 · 신청 문서 상태)은 담지 않는다(머리 basis 세대가 다룬다). 이 칸이 생기기 전에 만든 투영 행은 칸을 생략한다
     */
    sig?: string;
    st: StdJudgeState;
    t: string | null;
    termId: string | null;
    /**
     * 표준 외 타입 문구(F-482 — 602 몫, 그 전엔 null)
     */
    xt: string | null;
};

export type StdAlignStateConflict = {
    code: 'LOCK_HELD' | 'CONFLICT_STATE' | 'CONFLICT_FROZEN';
    detail?: {
        entityIds?: Array<string>;
        itemId?: string;
        /**
         * ambiguousItem(F-1212 — entityId 없는 고름의 속성 id가 둘 이상의 엔터티에 있음) 등
         */
        reason?: string;
        state?: string;
    };
    /**
     * F-1212 — ambiguousItem이면 picks[i].entityId(entityId를 넣어야 하는 고름)
     */
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * 목업 352줄 미리보기 줄 · 417 ~ 431줄 적용 요약 — 모델 변경 n · 결재 신청(용어 수 — 문서는 1건) · 후보 등록 · 남는 미준수 · 물리명 변경(운영 DB 경고 — 목업 84줄)
 */
export type StdAlignSummary = {
    candidates: number;
    dictRequests: number;
    left: number;
    modelChanges: number;
    physChanges: number;
};

/**
 * 필드 값 — 문자열 · 수 · 참거짓(cand) · null(없음 — 빈 문자열과 같게 본다)
 */
export type StdAlignValue = string | number | boolean | null;

/**
 * 필드(@neodb/domain STD_ALIGN_FIELDS) → 값
 */
export type StdAlignValues = {
    cand?: StdAlignValue;
    doc?: StdAlignValue;
    domain?: StdAlignValue;
    len?: StdAlignValue;
    name?: StdAlignValue;
    phys?: StdAlignValue;
    s?: StdAlignValue;
    scale?: StdAlignValue;
    t?: StdAlignValue;
    term?: StdAlignValue;
    why?: StdAlignValue;
};

/**
 * 고른 처리 — name_only(‘이름만 맞춤’ — 이름 · 물리명 · 타입만 proposal대로, 도메인 연결은 그대로 · 다른 도메인이 이어져 있으면 타입도 그대로)는 source wizard에서만 받는다(아니면 400 VALIDATION_FORMAT). 속성의 was 열쇠 = name · phys · t · len · scale · domain · s, 엔터티 = name · phys(domain alignWatch). 목록 · 판정 응답의 StdAlignAction은 그대로다
 */
export type StdAlignWizardAction = 'apply_term' | 'wait_term' | 'relink' | 'keep_ex' | 'mark_na' | 'request_term' | 'decompose_request' | 'cand_register' | 'wait_prior' | 'name_only';

/**
 * @neodb/domain STD_JUDGE_CODES(목업 code)
 */
export type StdJudgeCode = 'OK' | 'T-HAVE' | 'T-WAIT' | 'T-DONE' | 'T-ENDED' | 'T-GONE' | 'T-COMB' | 'T-SUS' | 'E-NAME' | 'W-PEND' | 'W-CAND' | 'W-UNREG' | 'P-RULE' | 'X-EX' | 'X-NA' | 'X-NA-RULE';

/**
 * 상태별 수(@neodb/domain StdJudgeCounts · @neodb/rules judgeCounts — 목업 flowCounts): left = unreg + comb + rule(신청 중 제외) · todo = + okapply(SC-34 ‘할 일’) · done = T-DONE 행
 */
export type StdJudgeCounts = {
    comb: number;
    done: number;
    ex: number;
    left: number;
    na: number;
    ok: number;
    okapply: number;
    req: number;
    rule: number;
    todo: number;
    total: number;
    unreg: number;
};

/**
 * @neodb/domain STD_JUDGE_STATES(목업 st — 02-flows 327줄 이름 순서)
 */
export type StdJudgeState = 'ok' | 'okapply' | 'comb' | 'req' | 'unreg' | 'rule' | 'ex' | 'na';

/**
 * @neodb/domain STD_REASONS — MD-53 컬럼 사유 12 + MD-54 엔터티 사유 3(보조 칸 — 화면 상태 · 숫자는 st · code). 이름표 = STD_REASON_LABEL
 */
export type StdReason = 'name_missing' | 'term_unset' | 'term_missing' | 'term_link_error' | 'link_basis_changed' | 'term_abbr_mismatch' | 'term_unapproved' | 'col_name_ne_term' | 'domain_missing' | 'domain_changed' | 'db_type_ne_domain' | 'code_group_mismatch' | 'entity_term_unset' | 'table_ne_entity_term' | 'class_suffix_mismatch';

/**
 * @neodb/domain STD_STATUSES — 판정을 표준 상태로 옮긴 값
 */
export type StdStatus = 'ok' | 'ex' | 'req' | 'comb' | 'unreg' | 'na';

export type StopUserRequest = {
    /**
     * 사유(퇴사 · 전출 · 휴직) — 필수 · 앞뒤 공백 정리 · 1 ~ 200자(넘으면 400 VALIDATION_FORMAT field why). iam.users.stop_why에 저장(F-1507)
     */
    why: string;
};

/**
 * 제외할 테이블 유형(엔터티 유형 — @neodb/domain SYSCOL_EXCLUDABLE)
 */
export type SyscolExcludable = 'external' | 'virtual' | 'retired';

export type System = {
    adminRequest?: PendingAdminRequest;
    code: string;
    dbms: Dbms;
    dbmsVersion: string;
    description: string;
    editorCount: number;
    /**
     * 모델 확정 최종 승인(기관 담당자) 사용 — 시스템 단위(MD-40 · §13.4)
     */
    finalModel: boolean;
    name: string;
    naming: NamingTemplate;
    namingRef: NamingTemplateRef;
    rev: number;
    /**
     * 기본 스키마
     */
    schema: string;
};

export type SystemAdmin = {
    areas: SystemAreaSummary;
    /**
     * 삭제(30일 보관)한 시각 — deleted일 때만
     */
    deletedAt: string | null;
    /**
     * 삭제한 사람 이름 — deleted일 때만(계정이 지워졌으면 id)
     */
    deletedByName: string | null;
    /**
     * 자동 영구 삭제 예정일(KST 날짜) — deleted일 때만. 이 날이 지나면 되살릴 수 없다
     */
    purgeAt: string | null;
    state: SystemState;
    system: System;
};

export type SystemAdminList = {
    /**
     * 모든 시스템(사용 중지 · 삭제됨 포함) — 이름(한국어 순) → 코드
     */
    items: Array<SystemAdmin>;
};

export type SystemAreaSummary = {
    /**
     * 사용 중인 업무 영역 이름(사용 중지 · 삭제 아닌 것 — 이름 순). 하나라도 있으면 정리할 수 없다
     */
    live: Array<string>;
    /**
     * 업무 영역 수(사용 중지 · 삭제 보관 포함). 0이면 삭제(30일 보관), 아니면 사용 중지
     */
    total: number;
};

export type SystemColumn = {
    /**
     * 컬럼명
     */
    name: string;
    /**
     * 필수
     */
    req: boolean;
    /**
     * 표준 용어
     */
    term: string;
    termId?: string | null;
    type: string;
};

export type SystemColumnAdd = {
    /**
     * 필수(NOT NULL)
     */
    req: boolean;
    termId: string;
};

export type SystemColumnCandidate = {
    /**
     * 도메인 이름(없으면 빈 문자열)
     */
    domain: string;
    /**
     * ‘이미 있음’
     */
    dup: boolean;
    name: string;
    term: string;
    termId: string;
    /**
     * 도메인 물리 타입
     */
    type: string;
};

export type SystemColumnCandidateList = {
    items: Array<SystemColumnCandidate>;
};

/**
 * @neodb/domain SystemColumnDef
 */
export type SystemColumnW2 = {
    name: string;
    req: boolean;
    term: string;
    /**
     * 사전 용어 id(옛 기본 네 줄은 null)
     */
    termId: string | null;
    type: string;
};

export type SystemColumns = {
    /**
     * 코드성 테이블(_R)은 등록 컬럼만
     */
    codeTableRegOnly: boolean;
    cols: Array<SystemColumn>;
    excl?: Array<SyscolExcludable>;
    /**
     * 논리 모델에는 표시하지 않음
     */
    hideInLogical: boolean;
    rev: number;
};

export type SystemColumnsUpdate = {
    codeTableRegOnly?: boolean;
    excl?: Array<SyscolExcludable>;
    hideInLogical?: boolean;
};

/**
 * W2 시스템 컬럼 세트(기관 공통 하나 — D-159 ⑧). 기존 SystemColumns(apps/api system-life-contract)에 termId · excl을 더한 모양 — 404가 기존 systemLifeGetColumns · systemLifeUpdateColumns 응답을 이 모양으로 넓힌다(SystemColumnsExtraFields)
 */
export type SystemColumnsW2 = {
    /**
     * 코드성 테이블(_R)은 등록(REG…) 컬럼만
     */
    codeTableRegOnly: boolean;
    cols: Array<SystemColumnW2>;
    /**
     * 빈 배열 = 제외 없음(목업 W2_EXCL 선택지 — domain SYSCOL_EXCL_PRESETS)
     */
    excl: Array<SyscolExcludable>;
    hideInLogical: boolean;
    rev: number;
};

export type SystemCreate = {
    code: string;
    dbms: Dbms;
    dbmsVersion?: string;
    description?: string;
    finalModel?: boolean;
    name: string;
    schema: string;
};

export type SystemPage = {
    items: Array<System>;
    nextCursor: string | null;
};

export type SystemPurgeExpired = {
    /**
     * 이번에 자동 영구 삭제한 시스템(없으면 빈 목록) — 설정 권한 · 조회 범위 안인 호출자에게만 싣는다
     */
    purged: Array<SystemPurged>;
};

export type SystemPurgeRequest = {
    /**
     * ‘되돌릴 수 없다는 것을 확인했습니다’ 체크(두 번째 확인) — true가 아니면 400 field confirm
     */
    confirm: true;
};

export type SystemPurged = {
    code: string;
    name: string;
    refs: {
        /**
         * 정리한 사업 대상 시스템(사업 수)
         */
        projects: number;
        /**
         * 정리한 담당 배정(계정 수)
         */
        users: number;
    };
};

/**
 * active 사용 중 · off 사용 중지(상단 시스템 목록에서 빠짐) · deleted 삭제(30일 보관 — 되살리기 · 영구 삭제)
 */
export type SystemState = 'active' | 'off' | 'deleted';

export type SystemTypeMap = {
    dbms: Dbms;
    rev: number;
    rules: TypeRules;
    systemCode: string;
    types: Array<LogicalType>;
};

/**
 * dbms 칸은 없다 — 보내면 400 VALIDATION_FORMAT(field dbms)
 */
export type SystemUpdate = {
    dbmsVersion?: string;
    description?: string;
    /**
     * 모델 확정 최종 승인 — 끄기(true → false)는 관리 변경 확인 요청으로 간다(T-P4-101 · F-322, why 필수)
     */
    finalModel?: boolean;
    name?: string;
    naming?: NamingTemplate;
    schema?: string;
    /**
     * 관리 변경 확인 요청 사유 — finalModel을 끌 때만 필수(T-P4-101). 다른 칸만 바꾸면 무시하지 않고 감사 사유로 남긴다
     */
    why?: string;
};

export type TempPasswordResult = {
    adminRequest?: PendingAdminRequest;
    /**
     * 12자 임시 비밀번호(24시간) — 이 응답에만 한 번. 다시 볼 수 없다
     */
    tempPassword: string;
    user: UserItem;
};

export type TermAlt = {
    domainBy: 'term' | 'model' | 'area' | 'dict' | null;
    domainId: string | null;
    edited: boolean;
    fix: [
        string,
        string
    ] | null;
    openDoc: string | null;
    openHidden: boolean;
    parts: Array<TermPart>;
    phys: string;
    score: number;
    sus: Array<string>;
    term: string;
    termId: string | null;
    unknown: Array<string>;
    why: string;
};

export type TermAnalysis = {
    /**
     * rows가 쓰는 도메인 id → 이름 · 모델 타입
     */
    domains: {
        [key: string]: {
            length: number | null;
            name: string;
            scale: number | null;
            type: string | null;
        };
    };
    /**
     * ④ · ⑤를 막는 이유
     */
    locked: 'review' | 'confirmed' | null;
    rows: Array<TermRow>;
    /**
     * 분석한 작업본 순번
     */
    srcSeq: number | null;
    /**
     * 미등록 조각 → 후보 큐에 적힌 약어(BH-term-wizard-042)
     */
    suggest: {
        [key: string]: string;
    };
    ver: number;
};

export type TermAnalysisRequest = {
    /**
     * 행 열쇠 → 고른 분해(조각)
     */
    chosen?: {
        [key: string]: Array<string>;
    };
    /**
     * 분석할 엔터티 id(비우면 모두)
     */
    entities?: Array<string>;
    options: TermOptions;
    /**
     * 이 행만(표준 맞추기에서 넘긴 행 · 다시 계산할 행)
     */
    rowKeys?: Array<string>;
};

/**
 * 저장할 분석(domain TermDraft) — 항목은 id로만, 이름을 싣지 않는다
 */
export type TermDraft = {
    /**
     * ③에서 연 행
     */
    current: string | null;
    docIds: Array<string>;
    entities: Array<string>;
    /**
     * ③ 상태 필터(null = 전체)
     */
    filter: 'std' | 'req' | 'comb' | 'unknown' | 'suspect' | 'na' | 'ex' | null;
    /**
     * ③ 목록을 펼쳐 모두 보기
     */
    listAll: boolean;
    /**
     * 지금까지 간 가장 뒤 단계 — step보다 작으면 400 VALIDATION_FORMAT(field maxStep)
     */
    maxStep: number;
    options: TermOptions;
    /**
     * ④ 체크 — rules termRequests가 준 key → 고름(이름 없이 처음 나온 자리로)
     */
    requests: {
        [key: string]: boolean;
    };
    /**
     * 행 열쇠 → inc 포함 · words 고른 분해 · apply ⑤ 체크
     */
    rows: {
        [key: string]: {
            apply?: boolean;
            inc?: boolean;
            words?: Array<string>;
        };
    };
    step: number;
    v: 2;
    ver: number;
};

export type TermDraftSaved = {
    draft: TermDraft;
    rev: number;
    savedAt: string;
};

/**
 * 분석 조건(domain TermOptions · parseTermOptions) — 없는 칸은 기본값. sep 기본 = 검수 기준의 단어 사이 기호
 */
export type TermOptions = {
    basis?: 'logical' | 'physical';
    entityRows?: boolean;
    max?: 3 | 5 | 10;
    /**
     * null = 공용 비대상 규칙
     */
    naRules?: Array<string> | null;
    /**
     * 새 단어로 지정한 조각 → 약어
     */
    newWords?: {
        [key: string]: string;
    };
    prio?: 'long' | 'common' | 'org';
    range?: 'todo' | 'all';
    sep?: string;
    strip?: Array<string>;
    suffix?: {
        [key: string]: string;
    };
};

export type TermPart = {
    abbr: string;
    doc: string | null;
    kind: 'word' | 'pending' | 'bad' | 'new' | 'unknown';
    src: 'common' | 'org' | null;
    w: string;
};

export type TermRow = {
    actionable: boolean;
    altTotal: number;
    alts: Array<TermAlt>;
    auto: boolean;
    code: string;
    domainId: string | null;
    entityId: string;
    entityName: string;
    itemId: string;
    key: string;
    kind: 'entity' | 'attr';
    name: string;
    phys: string;
    rule: string | null;
    /**
     * 표준 판정(std-align StdJudgeState)
     */
    st: 'ok' | 'okapply' | 'comb' | 'req' | 'unreg' | 'rule' | 'ex' | 'na';
    /**
     * domain TERM_STATES
     */
    state: 'std' | 'req' | 'comb' | 'unknown' | 'suspect' | 'na' | 'ex';
};

/**
 * 지금 묶음 — 409 changed에서 다시 보여 줄 것
 */
export type TrashGroup = {
    /**
     * 가장 늦게 지운 때(ISO)
     */
    at: string;
    /**
     * 지운 사람 id
     */
    by: string;
    grp: string;
    /**
     * 항목 키 전부(@neodb/domain trashItemKey)
     */
    itemKeys: Array<string>;
    /**
     * ‘엔터티 삭제 · 산출물이력’
     */
    label: string;
    /**
     * 엔터티 · 속성 · 관계 · 메모 · 보기 수
     */
    n: {
        A: number;
        E: number;
        M: number;
        R: number;
        V: number;
    };
};

export type TrashPurgeConflict = TrashStaleConflict | ModelEditConflict | SessionActorMismatchError;

export type TrashPurgeRequest = {
    /**
     * 지운 묶음 id(문서 del.grp)
     */
    grp: string;
    /**
     * 확인 창을 열 때 본 묶음의 항목 키 전부 — @neodb/domain trashItemKey(종류:id, 속성은 A:엔터티 id:속성 id — 속성 id는 엔터티 안에서만 고유하다)
     */
    itemKeys: Array<string>;
};

export type TrashPurgeResult = {
    at: string;
    group: TrashPurgedGroup;
    /**
     * 지운 뒤 문서 순번
     */
    seq: number;
};

/**
 * 지운 묶음의 머리 — 항목 키는 주지 않는다(재응답도 같은 모양)
 */
export type TrashPurgedGroup = {
    /**
     * 가장 늦게 지운 때(ISO)
     */
    at: string;
    /**
     * 지운 사람 id
     */
    by: string;
    grp: string;
    /**
     * ‘엔터티 삭제 · 산출물이력’
     */
    label: string;
    /**
     * 엔터티 · 속성 · 관계 · 메모 · 보기 수
     */
    n: {
        A: number;
        E: number;
        M: number;
        R: number;
        V: number;
    };
};

export type TrashStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        group: TrashGroup | null;
        reason: 'changed' | 'gone';
        /**
         * 바뀜 · 없음을 판정한 작업본의 저장 순번(선택 — F-1160). 화면은 이 순번을 확인 기준으로 잡는다: 문서가 이 순번에 닿기 전(중간 상태)에는 보여 준 확인을 유지하고, 닿으면 group 그대로 지우며, 더 새 순번이 들어오면 지금 문서의 묶음으로 다시 보이고 다시 확인받는다.
         */
        seq?: number;
    };
    message: string;
    requestId?: string;
};

/**
 * 길이 인자 — n 길이 · p,s 정밀도 · 소수점 · f 초 아래 자릿수 · '' 없음
 */
export type TypeArg = 'n' | 'p,s' | 'f' | '';

export type TypeCreateConflict = IdempotencyKeyConflict | TypeStaleConflict | TypeDuplicateConflict | TypeStateConflict | SessionActorMismatchError;

export type TypeCreateRequest = {
    ab: string;
    arg: TypeArg;
    /**
     * 대상 DBMS — DBMS 전용일 때만
     */
    dbms?: Dbms | null;
    description: string;
    kind: TypeKind;
    name: string;
    phys: TypePhys;
    /**
     * 이 등록으로 닫을 타입 추가 요청
     */
    requestId?: string | null;
    /**
     * 화면이 본 그 요청의 rev — requestId가 있으면 필수
     */
    requestRev?: number | null;
    /**
     * '공통' 또는 시스템 코드
     */
    scope: string;
    why: string;
};

export type TypeDetail = {
    /**
     * 직접 고른 속성 ‘영역 · 엔터티.속성’
     */
    direct: Array<string>;
    directCount: number;
    /**
     * 쓰는 도메인 이름 전부
     */
    domains: Array<string>;
    log: Array<TypeLogEntry>;
    partial: boolean;
    systems: Array<TypeSystemState>;
    /**
     * 그 도메인을 쓰는 용어 수
     */
    terms: number;
    type: DataType;
};

/**
 * 축약명(ab · to) · 이름(name)이 이미 있다 — message = rules typeAbbrError · typeCreateProblems의 글
 */
export type TypeDuplicateConflict = {
    code: 'CONFLICT_DUPLICATE';
    field: 'ab' | 'name' | 'to';
    message: string;
    requestId?: string;
};

export type TypeEditConflict = TypeStaleConflict | TypeDuplicateConflict | TypeStateConflict | SessionActorMismatchError;

export type TypeIdempotencyConflict = IdempotencyKeyConflict | SessionActorMismatchError;

export type TypeImpact = {
    attrs: number;
    /**
     * 새 이름이 이미 있는 도메인
     */
    conflicts: Array<string>;
    direct: number;
    domains: Array<string>;
    nextVer: number;
    partial: boolean;
    renames: Array<TypeRename>;
    systems: Array<{
        blank: boolean;
        code: string;
        name: string;
    }>;
    terms: number;
    ver: number;
};

export type TypeImpactRequest = {
    act: 'add';
    /**
     * 대상 DBMS — DBMS 전용일 때만
     */
    dbms?: Dbms | null;
    kind: TypeKind;
    phys: TypePhys;
    /**
     * '공통' 또는 시스템 코드
     */
    scope: string;
} | {
    ab: string;
    act: 'edit';
    phys: TypePhys;
} | {
    ab: string;
    act: 'move';
    to: string;
} | {
    ab: string;
    act: 'promote';
    to: string;
} | {
    ab: string;
    act: 'stop';
};

/**
 * std 표준(1자) · add 추가 · dbms DBMS 전용(2 ~ 3자)
 */
export type TypeKind = 'std' | 'add' | 'dbms';

export type TypeList = {
    items: Array<DataType>;
    /**
     * 조회 범위 안만 셌다
     */
    partial: boolean;
    /**
     * 타입 규칙 판
     */
    ver: number;
};

export type TypeLogEntry = {
    abs: Array<string>;
    act: 'add' | 'edit' | 'move' | 'promote' | 'stop' | 'reuse' | 'map' | 'rename' | 'reject';
    at: string;
    by: {
        id: string;
        name: string | null;
    };
    id: number;
    target: string;
    ver: number;
    why: string;
};

export type TypeLogPage = {
    items: Array<TypeLogEntry>;
    nextCursor: string | null;
    ver: number;
};

export type TypeMapUpdate = {
    reason: string;
    rules: TypeRules;
};

export type TypeMoveRequest = {
    to: string;
    why: string;
};

export type TypeMoved = {
    counts: {
        /**
         * 따라 바뀐 속성 — 볼 수 있는 것만
         */
        attrs: number;
        domains: number;
        terms: number;
    };
    from: string;
    renames: Array<TypeRename>;
    type: DataType;
    ver: number;
};

/**
 * DBMS → 물리 타입 틀(예 VARCHAR2(n)). 빈 칸은 싣지 않는다 — 그 DBMS는 ‘매핑 없음’
 */
export type TypePhys = {
    MySQL?: string;
    Oracle?: string;
    PostgreSQL?: string;
    Tibero?: string;
};

export type TypeRejectRequest = {
    why: string;
};

export type TypeRename = {
    from: string;
    to: string;
};

export type TypeRequest = {
    /**
     * 등록된 축약명
     */
    ab: string | null;
    at: string;
    by: {
        id: string;
        name: string | null;
    };
    canHandle: boolean;
    doneAt: string | null;
    doneBy: {
        id: string;
        name: string | null;
    } | null;
    id: string;
    phys: string;
    rejectWhy: string | null;
    rev: number;
    /**
     * open 대기 · registered 등록 · rejected 거절 · withdrawn 회수
     */
    state: 'open' | 'registered' | 'rejected' | 'withdrawn';
    system: {
        code: string;
        name: string;
    };
    where: string;
    why: string;
};

export type TypeRequestConflict = TypeStaleConflict | TypeStateConflict | SessionActorMismatchError;

export type TypeRequestCreate = {
    phys: string;
    system: string;
    where: string;
    why: string;
};

export type TypeRequestList = {
    items: Array<TypeRequest>;
    open: number;
    total: number;
};

export type TypeRule = {
    hi: number | null;
    lo: number | null;
    t: string;
};

/**
 * 논리 타입 축약명 → 규칙 목록
 */
export type TypeRules = {
    [key: string]: Array<TypeRule>;
};

export type TypeSaved = {
    /**
     * 매핑 없음으로 남은 시스템 코드(볼 수 있는 것)
     */
    noMap: Array<string>;
    /**
     * 첫 규칙을 새 물리 타입으로 바꾼 시스템 코드(볼 수 있는 것)
     */
    remapped: Array<string>;
    /**
     * 이 등록으로 닫은 요청
     */
    request: TypeRequest | null;
    type: DataType;
    /**
     * 저장한 뒤의 판
     */
    ver: number;
};

/**
 * 그사이 다른 사람이 바꿨다 — 지금 rev. 화면은 고치던 값을 남기고 다시 읽는다
 */
export type TypeStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        rev: number;
    };
    field?: string;
    message: string;
    requestId?: string;
};

/**
 * @neodb/domain TYPE_CONFLICTS — message = TYPE_CONFLICT_MSG
 */
export type TypeStateConflict = {
    code: 'CONFLICT_STATE';
    detail: {
        reason: 'in_use' | 'in_use_ab' | 'in_use_arg' | 'unused' | 'retired' | 'status' | 'moved' | 'dbms_promote' | 'std_promote' | 'domain_exists' | 'domain_reserved' | 'domain_common' | 'request_closed' | 'request_system';
    };
    field?: string;
    message: string;
    requestId?: string;
};

export type TypeStatusRequest = {
    status: '사용' | '중지';
    why: string;
};

export type TypeSystemState = {
    code: string;
    dbms: Dbms;
    dbmsVersion: string;
    name: string;
    rules: Array<TypeRule>;
    /**
     * ok 규칙 있음 · no_map 매핑 없음 · not_target 대상 아님(rules typeStateOf)
     */
    state: 'ok' | 'no_map' | 'not_target';
};

export type TypeUpdateRequest = {
    ab: string;
    arg: TypeArg;
    description: string;
    name: string;
    phys: TypePhys;
    why: string;
};

/**
 * 쓰는 곳 — 볼 수 있는 시스템만(R-28)
 */
export type TypeUseCount = {
    attrs: number;
    domains: number;
};

/**
 * 보낸 칸만 바꾼다. ID · 인증 방식은 받지 않는다(400). 자기 자신은 이름 · 회사 · 부서 · 연락처만(사업도 바꿀 수 없다 — 403)
 */
export type UpdateUserRequest = {
    /**
     * 할당 업무 영역 id — 업무 담당자 역할에만(아니면 400 field areas) · 담당 시스템 안 영역만(400) · 없거나 삭제된 영역 400. 넓히면 기관 담당자 확인 필요(409 needs_owner_confirm, detail.areas — D-017 임시 동작, 일부만 저장하지 않음), 줄이기 · 비우기는 바로 적용되고 그 사람의 열린 세션이 끝난다. 업무 담당자 역할을 빼면 할당도 비운다
     */
    areas?: Array<string>;
    company?: string;
    kind?: 'in' | 'out' | 'aud';
    mail?: string;
    name?: string;
    org?: string;
    phone?: string;
    /**
     * 계정 사업 — 끝나지 않은 사업만(없음 400 field projectId · 끝남 409 CONFLICT_STATE project_ended — 수정에서 지금 사업을 그대로 보내면 통과) · null = 연결 풂. 사업 기간 연장 · 종료가 이 칸으로 계정을 찾는다
     */
    projectId?: string | null;
    riskyWhy?: string;
    roles?: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
    systems?: Array<string>;
    until?: string | null;
    /**
     * roles: []를 보낼 때 [조회만] 표시
     */
    viewOnly?: boolean;
    viewScope?: 'org' | 'sys' | null;
    viewWhy?: string | null;
};

export type UpdateUserResult = {
    adminRequest?: PendingAdminRequest;
    /**
     * 바뀐 것이 없으면 false(쓰기 · 감사 없음)
     */
    changed: boolean;
    roleRequestDone: string | null;
    user: UserItem;
};

export type UserAuthChangeRequest = {
    auth: 'local' | 'sso';
    why: string;
};

export type UserAuthChangeResult = {
    auth: 'local' | 'sso';
    changed: boolean;
    id: string;
    /**
     * 그 사람의 열린 세션을 끝냈는가(바뀌었으면 true)
     */
    sessionsEnded: boolean;
    /**
     * SSO → ID · 비밀번호일 때만 — 이 응답에 한 번(12자)
     */
    tempPassword: string | null;
    tempPasswordUntil: string | null;
};

export type UserDeleteCheck = {
    deletable: boolean;
    /**
     * @neodb/domain userDeleteHint
     */
    hint: string;
    history: UserHistory;
    reason: 'has_history' | 'last_admin' | 'self' | null;
};

export type UserDeleteRequest = {
    /**
     * 경로 id와 같아야 한다(대소문자 무시)
     */
    confirmId: string;
};

export type UserDeleteResult = {
    id: string;
    name: string;
    /**
     * ID 예약(iam.reserved_ids)을 남김
     */
    reserved: true;
};

/**
 * 삭제를 막는 이력 수(@neodb/domain UserHistory · USER_DELETE_HISTORY_KINDS — 목업 settings.html 556줄 historyOf). docs = 신청자이거나 결재 이력(appr.doc_history who)에 있는 결재 문서 · batches = 올린 엑셀 묶음(intake.dict_batches by) · audits = 그 사람이 남긴 감사 기록 중 업무 이력(domain isUserDeleteAuditAct — 로그인 · 비밀번호 · 잠금 · 계정 · 연락처 · 사용자 등록 · 세션 사건은 세지 않음) · cands = 발생 위치를 남긴 후보
 */
export type UserHistory = {
    audits: number;
    batches: number;
    cands: number;
    docs: number;
};

export type UserItem = {
    /**
     * 할당 업무 영역 id(업무 담당자만 — 업무 검토 결재 범위, FB-7). 업무 담당자가 아니면 빈 배열
     */
    areas: Array<string>;
    /**
     * 인증 방식
     */
    auth: 'local' | 'sso';
    /**
     * 회사명
     */
    company: string;
    createdAt: string;
    /**
     * 연속 로그인 실패 수
     */
    fails: number;
    /**
     * 로그인 ID(소문자) — 바꿀 수 없다
     */
    id: string;
    /**
     * 소속 — 내부 · 외주 · 감리
     */
    kind: 'in' | 'out' | 'aud';
    /**
     * 마지막 접속(감사 로그인 기록의 가장 최근 시각) — 없으면 null
     */
    lastLogin: string | null;
    lockUntil: string | null;
    /**
     * 이메일(소문자)
     */
    mail: string;
    name: string;
    /**
     * 부서명
     */
    org: string;
    pendingRoles?: UserPendingRoles;
    /**
     * 확인 대기 여부 — 기한 안의 대기 역할 부여 · 담당 넓히기 요청이 있는가(D-141). 목록 ‘확인 대기’ 배지 · 칩, 결재 판정에는 쓰지 않음
     */
    pendingWait?: boolean;
    phone: string;
    /**
     * 계정 사업(PJ-nn — TP4102-01) — 없으면 null
     */
    projectId?: string | null;
    /**
     * 비밀번호를 정한(발급한) 때
     */
    pwAt: string | null;
    /**
     * 임시 비밀번호 — 첫 로그인 때 바꿔야 한다
     */
    pwTemp: boolean;
    /**
     * 역할 — 빈 배열 = 조회만
     */
    roles: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
    status: 'active' | 'stopped' | 'locked';
    stopWhy: string | null;
    stoppedAt: string | null;
    stoppedBy: string | null;
    /**
     * 담당 시스템 코드 목록 또는 ["전체"]
     */
    systems: Array<string>;
    /**
     * 사용 기한(YYYY-MM-DD) — 외주 · 감리는 필수
     */
    until: string | null;
    /**
     * 조회 범위 예외(소속 기본값과 다를 때만) — null이면 소속 기본
     */
    viewScope: 'org' | 'sys' | null;
    /**
     * 조회 범위 예외 사유
     */
    viewWhy: string | null;
};

export type UserPage = {
    items: Array<UserItem>;
    /**
     * 다음 페이지 커서 — 마지막 페이지면 null
     */
    nextCursor: string | null;
};

/**
 * 계정에 더하는 칸 pendingRoles — 확인 대기 중인 높은 역할(rules pendingGrantOf, 결재 판정에는 쓰지 않음). 계정 패널 ‘기관 담당자 확인 대기’ 배지
 */
export type UserPendingRoles = Array<Role>;

/**
 * 계정에 더하는 칸(F-1507 · BH-settings-118 · 137) — iamStopUser가 StopUserRequest.why(필수 · 앞뒤 공백 정리 · 1 ~ 200자, 넘으면 400 VALIDATION_FORMAT field why)를 iam.users.stop_why에, 때 · 한 사람을 stopped_at · stopped_by에 저장하고 iamResumeUser가 셋을 비운다. 감사 ‘계정 사용 중지’ why = 사유(지금과 같음). 화면 상태 칸 = @neodb/domain userStopNote(stopWhy). 0042 이전 중지 행은 셋 다 null
 */
export type UserStopInfo = {
    stopWhy: string | null;
    stoppedAt: string | null;
    stoppedBy: string | null;
};

export type UserSystemOption = {
    code: string;
    name: string;
    /**
     * deleted일 때 영구 삭제 예정 시각
     */
    purgeAt: string | null;
    state: 'active' | 'stopped' | 'deleted';
};

export type UserSystemOptions = {
    items: Array<UserSystemOption>;
};

/**
 * 읽기 칸(영역) — catalog Area(areasList · areasGet)에 더하는 칸. 시스템 홈 영역 표(system.html 150 ~ 152)의 배지 · 테이블 수 · 담당 · 신청일과 상태 칩(39)을 이 칸 + version.work로 그린다(tables만 호출자 열람 기준 — 설계 §13.2, reviewStep · submittedAt은 단계 이름 · 시각뿐이라 그대로): @neodb/rules workLabel(version.work, { state: version.state, ver: version.ver, step: reviewStep }, tables)
 */
export type WorkAreaFields = {
    /**
     * 담당(owner) 이름 — 담당이 없거나 계정을 찾을 수 없으면 null(화면 ‘—’). 목업 areaOwnerName
     */
    ownerName: string | null;
    /**
     * 결재 중(version.state review)일 때 결재 문서의 지금 단계, 아니면 null
     */
    reviewStep: WorkReviewStep | null;
    /**
     * 결재 중 · 확정 버전의 신청 시각(결재 문서 — 목업 L.doc.date · 자동 완료일 docDay), 작업 버전이면 null
     */
    submittedAt: string | null;
    /**
     * 호출자가 열람할 수 있는 모델 기준의 살아 있는 엔터티 수 — 참조(ref) · 지운 것 제외(목업 system.html 115 sizeOf → app.js 1686 areaView). 작업 버전 · 확정본은 그 버전, 결재 중은 제출 사본을 볼 수 있는 사용자(신청자 · 결재선 — @neodb/rules canUserSeeDoc)에게만 제출 사본 기준이고 그 밖의 사용자에게는 마지막 확정본 기준(확정본이 없으면 0) — 설계 §13.2: 목록 · 집계에도 같은 열람 필터. 0이면 빈 영역(기록 없음 + 0 = 작업 전)
     */
    tables: number;
};

/**
 * @neodb/domain WORK_LABEL_STS — 한 배지로 합친 값(목업 workLabel · 시스템 홈 상태 칩 data-ws). 응답에 싣지 않는다 — 화면이 @neodb/rules workLabel(work, { state, ver, step }, tables)로 계산한다
 */
export type WorkLabelSt = 'todo' | 'doing' | 'done' | 'review' | 'confirmed';

/**
 * 잠김 — 결재 중은 LOCK_HELD(reason review), 확정본 · 보관된 영역은 CONFLICT_STATE(reason confirmed · archived). state = 지금 버전 상태. 화면은 버전 상태를 다시 읽는다(잠금 배지가 우선)
 */
export type WorkLockedConflict = {
    code: 'LOCK_HELD' | 'CONFLICT_STATE';
    detail: {
        reason: WorkSetDenyReason;
        /**
         * @neodb/domain MODEL_VERSION_STATES
         */
        state: 'edit' | 'review' | 'confirmed';
    };
    message: string;
    requestId?: string;
};

/**
 * @neodb/domain WORK_REVIEW_STEP_NAME — 결재 중 단계(검토 중 배지의 괄호 안: DA 승인 · 업무 검토 · 최종 승인)
 */
export type WorkReviewStep = 'da' | 'biz' | 'final';

/**
 * 409 응답 — rev 다름(WorkStaleConflict) · 잠김(WorkLockedConflict) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)
 */
export type WorkSetConflict = WorkStaleConflict | WorkLockedConflict | SessionActorMismatchError;

/**
 * @neodb/domain WORK_SET_DENY_REASONS 가운데 409로 나가는 것(@neodb/rules canSetWork) — review 결재 중 · confirmed 확정본 · archived 보관(사용 중지)된 영역. deleted(지운 영역)는 403 FORBIDDEN_SCOPE(modelVersionsSetWork — D-071 허용 예외, F-723)
 */
export type WorkSetDenyReason = 'archived' | 'review' | 'confirmed';

/**
 * @neodb/domain WorkSetRequest(checkWorkSetBody)
 */
export type WorkSetRequest = {
    /**
     * 화면이 본 work.rev — 기록 없음(work null)이면 0. 지금 값과 다르면 409 CONFLICT_STALE_REVISION
     */
    expectRev: number;
    st: WorkSetSt;
};

/**
 * @neodb/domain WORK_SET_STS — 요청으로 바꿀 수 있는 값(done = 작업 완료 표시 · doing = 작업 완료 풀기)
 */
export type WorkSetSt = 'doing' | 'done';

/**
 * @neodb/domain WORK_STS — 작업 전 · 작업 중 · 작업 완료(WORK_NAME). 기록(WorkState.st)에는 doing · done만 실린다 — 작업 전은 기록이 없을 때 화면이 추정하는 값(@neodb/rules workStateOf)
 */
export type WorkSt = 'todo' | 'doing' | 'done';

/**
 * 다른 곳에서 작성 상태가 바뀜(expectRev ≠ 지금 rev) — detail.work = 지금 기록(없으면 null). 화면은 배지 · 버튼을 이 값으로 새로 맞추고 ‘다른 곳에서 작성 상태가 바뀌었습니다 — 화면을 새로 맞췄습니다. 다시 확인하세요’(model.html 335)
 */
export type WorkStaleConflict = {
    code: 'CONFLICT_STALE_REVISION';
    detail: {
        work: WorkState | null;
    };
    message: string;
    requestId?: string;
};

/**
 * 작성 상태 기록(@neodb/domain WorkState · model.model_versions work_* 칸 — 0017). 버전(판)마다 하나. 기록이 없으면 응답의 work 칸은 null이고 화면이 엔터티 수로 추정한다(있으면 작업 중 · 없으면 작업 전). 잠금(결재 중 · 확정)이 우선 — 그때는 이 값과 상관없이 ‘검토 중(단계) · 확정 v<n>’(@neodb/rules workLabel)
 */
export type WorkState = {
    /**
     * 작업 완료로 표시한 사용자 id — st done일 때만
     */
    by?: string;
    /**
     * 작업 완료로 표시한 때 — st done일 때만
     */
    doneAt?: string;
    /**
     * 바뀔 때마다 + 1(버전 행 rev와 따로) — 다음 요청의 expectRev
     */
    rev: number;
    st: WorkSt;
    /**
     * 처음 기록한 때(작업 시작)
     */
    startAt: string;
    /**
     * 이 기록의 버전(= 버전 행의 ver)
     */
    ver: number;
};

/**
 * 읽기 칸(버전) — 버전을 싣는 응답에 더하는 칸: model-versions ModelVersionSummary(modelVersionsList) · catalog ModelVersion(areasList · areasGet · areasCreate · areasUpdateInfo의 Area.version). 두 조각의 스키마에 같은 이름 · 같은 모양으로 옮긴다(옮기는 때 = BE 작업 G6F12b — x-adds-to)
 */
export type WorkVersionFields = {
    /**
     * 작성 상태 기록 — 없으면 null(기록 없음)
     */
    work: WorkState | null;
};

/**
 * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
 */
export type ActorId = string;

export type OrgListAdminRequestsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 요청 종류 정확 일치(domain ADMIN_REQUEST_KINDS)
         */
        kind?: 'policy_loosen' | 'role_grant' | 'role_widen' | 'profile' | 'role_change';
        /**
         * 받는 사람 ID 정확 일치(BH-settings-121 — 계정 패널 역할 변경 요청 띠: kind=role_change&target={id}&status=wait). 보이는 행 규칙은 그대로(거른 뒤 적용)
         */
        target?: string;
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
        status?: 'wait' | 'done' | 'all';
    };
    url: '/api/v1/admin-requests';
};

export type OrgListAdminRequestsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgListAdminRequestsError = OrgListAdminRequestsErrors[keyof OrgListAdminRequestsErrors];

export type OrgListAdminRequestsResponses = {
    /**
     * 요청 한 쪽
     */
    200: AdminRequestPage;
};

export type OrgListAdminRequestsResponse = OrgListAdminRequestsResponses[keyof OrgListAdminRequestsResponses];

export type OrgGetAdminRequestData = {
    body?: never;
    path: {
        /**
         * 관리 변경 확인 요청 id 또는 요청 번호(AR-… — 알림 링크, D-142). 열람 범위는 같다(없거나 볼 수 없으면 404)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/admin-requests/{id}';
};

export type OrgGetAdminRequestErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetAdminRequestError = OrgGetAdminRequestErrors[keyof OrgGetAdminRequestErrors];

export type OrgGetAdminRequestResponses = {
    /**
     * 요청
     */
    200: AdminRequest;
};

export type OrgGetAdminRequestResponse = OrgGetAdminRequestResponses[keyof OrgGetAdminRequestResponses];

export type OrgConfirmAdminRequestData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 관리 변경 확인 요청 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/admin-requests/{id}/confirm';
};

export type OrgConfirmAdminRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgConfirmAdminRequestError = OrgConfirmAdminRequestErrors[keyof OrgConfirmAdminRequestErrors];

export type OrgConfirmAdminRequestResponses = {
    /**
     * 확인하고 적용함(status ok, applied true)
     */
    200: AdminRequestDecision;
};

export type OrgConfirmAdminRequestResponse = OrgConfirmAdminRequestResponses[keyof OrgConfirmAdminRequestResponses];

export type OrgRejectAdminRequestData = {
    body: AdminRequestRejectBody | RoleChangeRejectBody;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 관리 변경 확인 요청 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/admin-requests/{id}/reject';
};

export type OrgRejectAdminRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgRejectAdminRequestError = OrgRejectAdminRequestErrors[keyof OrgRejectAdminRequestErrors];

export type OrgRejectAdminRequestResponses = {
    /**
     * 거절함
     */
    200: AdminRequestDecision;
};

export type OrgRejectAdminRequestResponse = OrgRejectAdminRequestResponses[keyof OrgRejectAdminRequestResponses];

export type OrgWithdrawAdminRequestData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 관리 변경 확인 요청 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/admin-requests/{id}/withdraw';
};

export type OrgWithdrawAdminRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgWithdrawAdminRequestError = OrgWithdrawAdminRequestErrors[keyof OrgWithdrawAdminRequestErrors];

export type OrgWithdrawAdminRequestResponses = {
    /**
     * 취소함
     */
    200: AdminRequest;
};

export type OrgWithdrawAdminRequestResponse = OrgWithdrawAdminRequestResponses[keyof OrgWithdrawAdminRequestResponses];

export type IamGetApprovalGapsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/approval-gaps';
};

export type IamGetApprovalGapsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetApprovalGapsError = IamGetApprovalGapsErrors[keyof IamGetApprovalGapsErrors];

export type IamGetApprovalGapsResponses = {
    /**
     * 공백 목록(없으면 빈 배열)
     */
    200: ApprovalGaps;
};

export type IamGetApprovalGapsResponse = IamGetApprovalGapsResponses[keyof IamGetApprovalGapsResponses];

export type ApprovalsGetPolicyData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/approval-policy';
};

export type ApprovalsGetPolicyErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ApprovalsGetPolicyError = ApprovalsGetPolicyErrors[keyof ApprovalsGetPolicyErrors];

export type ApprovalsGetPolicyResponses = {
    /**
     * 지금 결재 정책(저장 전이면 ver 0 기본값)
     */
    200: ApprovalPolicy;
};

export type ApprovalsGetPolicyResponse = ApprovalsGetPolicyResponses[keyof ApprovalsGetPolicyResponses];

export type ApprovalsUpdatePolicyData = {
    body: ApprovalPolicyUpdate;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/approval-policy';
};

export type ApprovalsUpdatePolicyErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsUpdatePolicyError = ApprovalsUpdatePolicyErrors[keyof ApprovalsUpdatePolicyErrors];

export type ApprovalsUpdatePolicyResponses = {
    /**
     * 새 판으로 저장함
     */
    200: ApprovalPolicy;
};

export type ApprovalsUpdatePolicyResponse = ApprovalsUpdatePolicyResponses[keyof ApprovalsUpdatePolicyResponses];

export type ApprovalsGetStatsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 없으면 전체
         */
        type?: 'dict' | 'model';
        /**
         * 이번 주(월요일부터) · 이번 달 · 전체 — 신청일 기준, 기관 시각(KST)
         */
        period?: 'week' | 'month' | 'all';
    };
    url: '/api/v1/approval-stats';
};

export type ApprovalsGetStatsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ApprovalsGetStatsError = ApprovalsGetStatsErrors[keyof ApprovalsGetStatsErrors];

export type ApprovalsGetStatsResponses = {
    /**
     * 집계
     */
    200: ApprovalStats;
};

export type ApprovalsGetStatsResponse = ApprovalsGetStatsResponses[keyof ApprovalsGetStatsResponses];

export type ApprovalsListData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        step?: ApprovalStep;
        type?: ApprovalDocType;
        box?: 'queue' | 'mine' | 'cc' | 'all';
    };
    url: '/api/v1/approvals';
};

export type ApprovalsListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ApprovalsListError = ApprovalsListErrors[keyof ApprovalsListErrors];

export type ApprovalsListResponses = {
    /**
     * 결재 문서 한 페이지 — 볼 수 없는 문서는 빠진다(건수에도 안 셈)
     */
    200: ApprovalPage;
};

export type ApprovalsListResponse = ApprovalsListResponses[keyof ApprovalsListResponses];

export type ApprovalsCreateData = {
    body: ApprovalCreate;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/approvals';
};

export type ApprovalsCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsCreateError = ApprovalsCreateErrors[keyof ApprovalsCreateErrors];

export type ApprovalsCreateResponses = {
    /**
     * 신청함 — 결재선 스냅샷 · 예약 · 신청 이력
     */
    201: ApprovalDetail;
};

export type ApprovalsCreateResponse = ApprovalsCreateResponses[keyof ApprovalsCreateResponses];

export type ApprovalsListSnapshotItemsData = {
    body?: never;
    path: {
        /**
         * 결재 문서 신청번호(appr.documents.id)
         */
        docId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        /**
         * 변경분만
         */
        changed?: boolean;
        /**
         * 찾기 — 엔터티 · 테이블 · 속성 · 컬럼 이름 부분 일치(대소문자 무시)
         */
        q?: string;
    };
    url: '/api/v1/approvals/{docId}/snapshot/items';
};

export type ApprovalsListSnapshotItemsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ApprovalsListSnapshotItemsError = ApprovalsListSnapshotItemsErrors[keyof ApprovalsListSnapshotItemsErrors];

export type ApprovalsListSnapshotItemsResponses = {
    /**
     * 성공
     */
    200: SnapshotItemPage;
};

export type ApprovalsListSnapshotItemsResponse = ApprovalsListSnapshotItemsResponses[keyof ApprovalsListSnapshotItemsResponses];

export type ApprovalsGetData = {
    body?: never;
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}';
};

export type ApprovalsGetErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ApprovalsGetError = ApprovalsGetErrors[keyof ApprovalsGetErrors];

export type ApprovalsGetResponses = {
    /**
     * 결재 문서
     */
    200: ApprovalDetail;
};

export type ApprovalsGetResponse = ApprovalsGetResponses[keyof ApprovalsGetResponses];

export type ApprovalsApproveData = {
    body: ApprovalActBody;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/approve';
};

export type ApprovalsApproveErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsApproveError = ApprovalsApproveErrors[keyof ApprovalsApproveErrors];

export type ApprovalsApproveResponses = {
    /**
     * 승인함(마지막 단계면 반영까지)
     */
    200: ApprovalDetail;
};

export type ApprovalsApproveResponse = ApprovalsApproveResponses[keyof ApprovalsApproveResponses];

export type ApprovalsCommentData = {
    body: ApprovalCommentBody;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/comments';
};

export type ApprovalsCommentErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsCommentError = ApprovalsCommentErrors[keyof ApprovalsCommentErrors];

export type ApprovalsCommentResponses = {
    /**
     * 의견이 이력에 붙음 — 붙은 이력 행
     */
    201: ApprovalHistoryEntry;
};

export type ApprovalsCommentResponse = ApprovalsCommentResponses[keyof ApprovalsCommentResponses];

export type ApprovalsRecheckData = {
    body: ApprovalRecheckBody;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/recheck';
};

export type ApprovalsRecheckErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ApprovalsRecheckError = ApprovalsRecheckErrors[keyof ApprovalsRecheckErrors];

export type ApprovalsRecheckResponses = {
    /**
     * 항목별 문제(신청 순서 · 검사한 항목만)
     */
    200: ApprovalRecheckDict;
};

export type ApprovalsRecheckResponse = ApprovalsRecheckResponses[keyof ApprovalsRecheckResponses];

export type ApprovalsRejectData = {
    body: ApprovalRejectBody;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/reject';
};

export type ApprovalsRejectErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsRejectError = ApprovalsRejectErrors[keyof ApprovalsRejectErrors];

export type ApprovalsRejectResponses = {
    /**
     * 반려함
     */
    200: ApprovalDetail;
};

export type ApprovalsRejectResponse = ApprovalsRejectResponses[keyof ApprovalsRejectResponses];

export type ApprovalsRejectItemsData = {
    body: ApprovalRejectItemsBody;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/reject-items';
};

export type ApprovalsRejectItemsErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsRejectItemsError = ApprovalsRejectItemsErrors[keyof ApprovalsRejectItemsErrors];

export type ApprovalsRejectItemsResponses = {
    /**
     * 항목별 반려함(남은 항목이 없으면 문서 반려)
     */
    200: ApprovalDetail;
};

export type ApprovalsRejectItemsResponse = ApprovalsRejectItemsResponses[keyof ApprovalsRejectItemsResponses];

export type ApprovalsUndoData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/undo';
};

export type ApprovalsUndoErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsUndoError = ApprovalsUndoErrors[keyof ApprovalsUndoErrors];

export type ApprovalsUndoResponses = {
    /**
     * 되돌림 — 결정 전 단계의 문서
     */
    200: ApprovalDetail;
};

export type ApprovalsUndoResponse = ApprovalsUndoResponses[keyof ApprovalsUndoResponses];

export type ApprovalsWithdrawData = {
    body: ApprovalWithdrawBody;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 신청번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/approvals/{id}/withdraw';
};

export type ApprovalsWithdrawErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ApprovalsWithdrawError = ApprovalsWithdrawErrors[keyof ApprovalsWithdrawErrors];

export type ApprovalsWithdrawResponses = {
    /**
     * 회수함
     */
    200: ApprovalDetail;
};

export type ApprovalsWithdrawResponse = ApprovalsWithdrawResponses[keyof ApprovalsWithdrawResponses];

export type AreasGetData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}';
};

export type AreasGetErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasGetError = AreasGetErrors[keyof AreasGetErrors];

export type AreasGetResponses = {
    /**
     * 업무 영역
     */
    200: Area;
};

export type AreasGetResponse = AreasGetResponses[keyof AreasGetResponses];

export type AreasUpdateInfoData = {
    body: AreaUpdate;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}';
};

export type AreasUpdateInfoErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasUpdateInfoError = AreasUpdateInfoErrors[keyof AreasUpdateInfoErrors];

export type AreasUpdateInfoResponses = {
    /**
     * 저장함(바뀐 것이 없으면 저장 없이 지금 값)
     */
    200: Area;
};

export type AreasUpdateInfoResponse = AreasUpdateInfoResponses[keyof AreasUpdateInfoResponses];

export type ModelVersionsListCcCandidatesData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/cc-candidates';
};

export type ModelVersionsListCcCandidatesErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsListCcCandidatesError = ModelVersionsListCcCandidatesErrors[keyof ModelVersionsListCcCandidatesErrors];

export type ModelVersionsListCcCandidatesResponses = {
    /**
     * 후보 · 기본값
     */
    200: CcCandidateList;
};

export type ModelVersionsListCcCandidatesResponse = ModelVersionsListCcCandidatesResponses[keyof ModelVersionsListCcCandidatesResponses];

export type AreasCleanupPreviewData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/cleanup';
};

export type AreasCleanupPreviewErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasCleanupPreviewError = AreasCleanupPreviewErrors[keyof AreasCleanupPreviewErrors];

export type AreasCleanupPreviewResponses = {
    /**
     * 미리보기
     */
    200: AreaCleanupPreview;
};

export type AreasCleanupPreviewResponse = AreasCleanupPreviewResponses[keyof AreasCleanupPreviewResponses];

export type AreasCleanupData = {
    body: AreaCleanupBody;
    headers: {
        /**
         * 읽을 때 받은 영역 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/cleanup';
};

export type AreasCleanupErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasCleanupError = AreasCleanupErrors[keyof AreasCleanupErrors];

export type AreasCleanupResponses = {
    /**
     * 사용 중지 · 삭제함
     */
    200: AreaLifeResult;
};

export type AreasCleanupResponse = AreasCleanupResponses[keyof AreasCleanupResponses];

export type AreasCleanupRequestData = {
    body: AreaRequestBody;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/cleanup-requests';
};

export type AreasCleanupRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasCleanupRequestError = AreasCleanupRequestErrors[keyof AreasCleanupRequestErrors];

export type AreasCleanupRequestResponses = {
    /**
     * 요청함
     */
    200: AreaRequestResult;
};

export type AreasCleanupRequestResponse = AreasCleanupRequestResponses[keyof AreasCleanupRequestResponses];

export type AreasCloneData = {
    body: AreaCloneBody;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 영역 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/clone';
};

export type AreasCloneErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type AreasCloneError = AreasCloneErrors[keyof AreasCloneErrors];

export type AreasCloneResponses = {
    /**
     * 복제함
     */
    201: AreaCloneResult;
};

export type AreasCloneResponse = AreasCloneResponses[keyof AreasCloneResponses];

export type OutputsGetComplianceData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        /**
         * 결재 문서 id(basis = review · ended — 그 제출 사본, BH-ddl-027)
         */
        snap?: string;
        /**
         * 확정본 버전(basis = confirmed — 이전 확정본 고르기, BH-ddl-033)
         */
        ver?: number;
        /**
         * 기준 사본 — 비우면 그 영역의 최신 확정본(공식, BH-ddl-032). 확정본이 없으면 작업본 미리보기(작업 버전이 결재 중이면 볼 수 있는 사람에게 제출 사본)
         */
        basis?: 'confirmed' | 'review' | 'work' | 'ended';
    };
    url: '/api/v1/areas/{areaId}/compliance';
};

export type OutputsGetComplianceErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OutputsGetComplianceError = OutputsGetComplianceErrors[keyof OutputsGetComplianceErrors];

export type OutputsGetComplianceResponses = {
    /**
     * 성공
     */
    200: Compliance;
};

export type OutputsGetComplianceResponse = OutputsGetComplianceResponses[keyof OutputsGetComplianceResponses];

export type DbcatGetAreaSummaryData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        /**
         * 기준 모델 — 확정본 · 작업본(패널의 기준 고르기). 작업본은 areaView 판정(결재 중 열람 제한이면 확정본)
         */
        basis?: 'conf' | 'work';
        /**
         * 비교할 원천(패널의 원천 고르기 — ddl.html C2X-12). 이 영역 시스템의 판이 있는 원천
         */
        sourceId?: string;
    };
    url: '/api/v1/areas/{areaId}/dbcat/summary';
};

export type DbcatGetAreaSummaryErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetAreaSummaryError = DbcatGetAreaSummaryErrors[keyof DbcatGetAreaSummaryErrors];

export type DbcatGetAreaSummaryResponses = {
    /**
     * ddl DBMS 비교 패널 요약
     */
    200: DbcatAreaSummary;
};

export type DbcatGetAreaSummaryResponse = DbcatGetAreaSummaryResponses[keyof DbcatGetAreaSummaryResponses];

export type OutputsGetDdlData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        /**
         * FK 포함(CREATE에서만)
         */
        fk?: boolean;
        comments?: boolean;
        /**
         * scope = pick일 때 엔터티 id를 쉼표로
         */
        tables?: string;
        /**
         * sys(시스템 전체)는 조회용 — 게이트 B 차단 GB-SCOPE-SYS
         */
        scope?: 'area' | 'pick' | 'sys';
        preset?: 'create' | 'alter';
        /**
         * 결재 문서 id(basis = review · ended — 그 제출 사본, BH-ddl-027)
         */
        snap?: string;
        /**
         * 확정본 버전(basis = confirmed — 이전 확정본 고르기, BH-ddl-033)
         */
        ver?: number;
        /**
         * 기준 사본 — 비우면 그 영역의 최신 확정본(공식, BH-ddl-032). 확정본이 없으면 작업본 미리보기(작업 버전이 결재 중이면 볼 수 있는 사람에게 제출 사본)
         */
        basis?: 'confirmed' | 'review' | 'work' | 'ended';
    };
    url: '/api/v1/areas/{areaId}/ddl';
};

export type OutputsGetDdlErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OutputsGetDdlError = OutputsGetDdlErrors[keyof OutputsGetDdlErrors];

export type OutputsGetDdlResponses = {
    /**
     * 성공
     */
    200: DdlView;
};

export type OutputsGetDdlResponse = OutputsGetDdlResponses[keyof OutputsGetDdlResponses];

export type OutputsDownloadDdlData = {
    body: DdlDownloadRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/ddl/download';
};

export type OutputsDownloadDdlErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · CONFLICT_GATE_BLOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OutputsDownloadDdlError = OutputsDownloadDdlErrors[keyof OutputsDownloadDdlErrors];

export type OutputsDownloadDdlResponses = {
    /**
     * SQL 파일
     */
    200: string;
};

export type OutputsDownloadDdlResponse = OutputsDownloadDdlResponses[keyof OutputsDownloadDdlResponses];

export type OutputsGetDdlGateData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        /**
         * FK 포함(CREATE에서만)
         */
        fk?: boolean;
        comments?: boolean;
        /**
         * scope = pick일 때 엔터티 id를 쉼표로
         */
        tables?: string;
        /**
         * sys(시스템 전체)는 조회용 — 게이트 B 차단 GB-SCOPE-SYS
         */
        scope?: 'area' | 'pick' | 'sys';
        preset?: 'create' | 'alter';
        /**
         * 결재 문서 id(basis = review · ended — 그 제출 사본, BH-ddl-027)
         */
        snap?: string;
        /**
         * 확정본 버전(basis = confirmed — 이전 확정본 고르기, BH-ddl-033)
         */
        ver?: number;
        /**
         * 기준 사본 — 비우면 그 영역의 최신 확정본(공식, BH-ddl-032). 확정본이 없으면 작업본 미리보기(작업 버전이 결재 중이면 볼 수 있는 사람에게 제출 사본)
         */
        basis?: 'confirmed' | 'review' | 'work' | 'ended';
    };
    url: '/api/v1/areas/{areaId}/ddl/gate';
};

export type OutputsGetDdlGateErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OutputsGetDdlGateError = OutputsGetDdlGateErrors[keyof OutputsGetDdlGateErrors];

export type OutputsGetDdlGateResponses = {
    /**
     * 성공
     */
    200: DdlGateView;
};

export type OutputsGetDdlGateResponse = OutputsGetDdlGateResponses[keyof OutputsGetDdlGateResponses];

export type ModelEntitiesMoveData = {
    body: EntityMoveRequest;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * 원본 영역 작업본의 엔터티 안정 id(model-doc)
         */
        entityId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/entities/{entityId}/move';
};

export type ModelEntitiesMoveErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ModelEntitiesMoveError = ModelEntitiesMoveErrors[keyof ModelEntitiesMoveErrors];

export type ModelEntitiesMoveResponses = {
    /**
     * 옮겼다
     */
    200: EntityMoveResult;
};

export type ModelEntitiesMoveResponse = ModelEntitiesMoveResponses[keyof ModelEntitiesMoveResponses];

export type ModelEntitiesGetMovePlanData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * 원본 영역 작업본의 엔터티 안정 id(model-doc)
         */
        entityId: string;
    };
    query?: {
        /**
         * 영향을 볼 대상 영역 id(같은 시스템, 원본과 다름 — 같으면 400 VALIDATION_FORMAT)
         */
        to?: string;
    };
    url: '/api/v1/areas/{areaId}/entities/{entityId}/move-plan';
};

export type ModelEntitiesGetMovePlanErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelEntitiesGetMovePlanError = ModelEntitiesGetMovePlanErrors[keyof ModelEntitiesGetMovePlanErrors];

export type ModelEntitiesGetMovePlanResponses = {
    /**
     * 대상 목록 · 영향
     */
    200: EntityMovePlan;
};

export type ModelEntitiesGetMovePlanResponse = ModelEntitiesGetMovePlanResponses[keyof ModelEntitiesGetMovePlanResponses];

export type ModelUnregisterLibraryEntityData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * 원본 영역 작업본의 엔터티 안정 id(model-doc)
         */
        entityId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/entity-library/{entityId}';
};

export type ModelUnregisterLibraryEntityErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE · CONFLICT_FROZEN · LIBRARY_IN_USE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type ModelUnregisterLibraryEntityError = ModelUnregisterLibraryEntityErrors[keyof ModelUnregisterLibraryEntityErrors];

export type ModelUnregisterLibraryEntityResponses = {
    /**
     * 해제함(이미 해제면 지금 상태)
     */
    200: LibraryRegisterResult;
};

export type ModelUnregisterLibraryEntityResponse = ModelUnregisterLibraryEntityResponses[keyof ModelUnregisterLibraryEntityResponses];

export type ModelRegisterLibraryEntityData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * 원본 영역 작업본의 엔터티 안정 id(model-doc)
         */
        entityId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/entity-library/{entityId}';
};

export type ModelRegisterLibraryEntityErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE · CONFLICT_FROZEN · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type ModelRegisterLibraryEntityError = ModelRegisterLibraryEntityErrors[keyof ModelRegisterLibraryEntityErrors];

export type ModelRegisterLibraryEntityResponses = {
    /**
     * 등록함(이미 등록이면 지금 상태)
     */
    200: LibraryRegisterResult;
};

export type ModelRegisterLibraryEntityResponse = ModelRegisterLibraryEntityResponses[keyof ModelRegisterLibraryEntityResponses];

export type ExportsListData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/areas/{areaId}/exports';
};

export type ExportsListErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ExportsListError = ExportsListErrors[keyof ExportsListErrors];

export type ExportsListResponses = {
    /**
     * 성공
     */
    200: ExportPage;
};

export type ExportsListResponse = ExportsListResponses[keyof ExportsListResponses];

export type ExportsCreateData = {
    body: ExportCreate;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/exports';
};

export type ExportsCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ExportsCreateError = ExportsCreateErrors[keyof ExportsCreateErrors];

export type ExportsCreateResponses = {
    /**
     * 작업을 만들었다
     */
    202: Export;
};

export type ExportsCreateResponse = ExportsCreateResponses[keyof ExportsCreateResponses];

export type ModelImportsListByAreaData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/areas/{areaId}/model-imports';
};

export type ModelImportsListByAreaErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsListByAreaError = ModelImportsListByAreaErrors[keyof ModelImportsListByAreaErrors];

export type ModelImportsListByAreaResponses = {
    /**
     * 이력 한 페이지
     */
    200: ModelImportHistoryPage;
};

export type ModelImportsListByAreaResponse = ModelImportsListByAreaResponses[keyof ModelImportsListByAreaResponses];

export type AreasListModelerCandidatesData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/modeler-candidates';
};

export type AreasListModelerCandidatesErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasListModelerCandidatesError = AreasListModelerCandidatesErrors[keyof AreasListModelerCandidatesErrors];

export type AreasListModelerCandidatesResponses = {
    /**
     * 후보 목록
     */
    200: ModelerCandidateList;
};

export type AreasListModelerCandidatesResponse = AreasListModelerCandidatesResponses[keyof AreasListModelerCandidatesResponses];

export type AreasMoveData = {
    body: AreaMoveBody;
    headers: {
        /**
         * 읽을 때 받은 영역 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/move';
};

export type AreasMoveErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type AreasMoveError = AreasMoveErrors[keyof AreasMoveErrors];

export type AreasMoveResponses = {
    /**
     * 옮김
     */
    200: AreaMoveResult;
};

export type AreasMoveResponse = AreasMoveResponses[keyof AreasMoveResponses];

export type AreasMovePreviewData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: {
        /**
         * 대상 시스템 코드(비우면 첫 후보)
         */
        target?: string;
    };
    url: '/api/v1/areas/{areaId}/move-preview';
};

export type AreasMovePreviewErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasMovePreviewError = AreasMovePreviewErrors[keyof AreasMovePreviewErrors];

export type AreasMovePreviewResponses = {
    /**
     * 미리보기
     */
    200: AreaMovePreview;
};

export type AreasMovePreviewResponse = AreasMovePreviewResponses[keyof AreasMovePreviewResponses];

export type AreasPurgeData = {
    body: AreaPurgeBody;
    headers: {
        /**
         * 읽을 때 받은 영역 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/purge';
};

export type AreasPurgeErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_SELECT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasPurgeError = AreasPurgeErrors[keyof AreasPurgeErrors];

export type AreasPurgeResponses = {
    /**
     * 영구 삭제함
     */
    200: AreaLifeResult;
};

export type AreasPurgeResponse = AreasPurgeResponses[keyof AreasPurgeResponses];

export type ModelRefsListCandidatesData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/ref-candidates';
};

export type ModelRefsListCandidatesErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelRefsListCandidatesError = ModelRefsListCandidatesErrors[keyof ModelRefsListCandidatesErrors];

export type ModelRefsListCandidatesResponses = {
    /**
     * 후보
     */
    200: RefCandidateList;
};

export type ModelRefsListCandidatesResponse = ModelRefsListCandidatesResponses[keyof ModelRefsListCandidatesResponses];

export type AreasRestoreData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 영역 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/restore';
};

export type AreasRestoreErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasRestoreError = AreasRestoreErrors[keyof AreasRestoreErrors];

export type AreasRestoreResponses = {
    /**
     * 다시 씀
     */
    200: AreaLifeResult;
};

export type AreasRestoreResponse = AreasRestoreResponses[keyof AreasRestoreResponses];

export type AreasReviveData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 영역 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/revive';
};

export type AreasReviveErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasReviveError = AreasReviveErrors[keyof AreasReviveErrors];

export type AreasReviveResponses = {
    /**
     * 되살림
     */
    200: AreaLifeResult;
};

export type AreasReviveResponse = AreasReviveResponses[keyof AreasReviveResponses];

export type TermDraftDeleteData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/term-draft';
};

export type TermDraftDeleteErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TermDraftDeleteError = TermDraftDeleteErrors[keyof TermDraftDeleteErrors];

export type TermDraftDeleteResponses = {
    /**
     * 지움
     */
    204: void;
};

export type TermDraftDeleteResponse = TermDraftDeleteResponses[keyof TermDraftDeleteResponses];

export type TermDraftGetData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/term-draft';
};

export type TermDraftGetErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TermDraftGetError = TermDraftGetErrors[keyof TermDraftGetErrors];

export type TermDraftGetResponses = {
    /**
     * 저장한 분석
     */
    200: TermDraftSaved;
    /**
     * 저장한 분석 없음
     */
    204: void;
};

export type TermDraftGetResponse = TermDraftGetResponses[keyof TermDraftGetResponses];

export type TermDraftSaveData = {
    body: TermDraft;
    headers: {
        /**
         * 읽은 rev. 저장한 것이 없으면 "0"
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/term-draft';
};

export type TermDraftSaveErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TermDraftSaveError = TermDraftSaveErrors[keyof TermDraftSaveErrors];

export type TermDraftSaveResponses = {
    /**
     * 저장함
     */
    200: TermDraftSaved;
};

export type TermDraftSaveResponse = TermDraftSaveResponses[keyof TermDraftSaveResponses];

export type ModelVersionsListData = {
    body?: never;
    path: {
        areaId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions';
};

export type ModelVersionsListErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsListError = ModelVersionsListErrors[keyof ModelVersionsListErrors];

export type ModelVersionsListResponses = {
    /**
     * 성공
     */
    200: ModelVersionList;
};

export type ModelVersionsListResponse = ModelVersionsListResponses[keyof ModelVersionsListResponses];

export type ModelCheckpointsListData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/areas/{areaId}/versions/{ver}/checkpoints';
};

export type ModelCheckpointsListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelCheckpointsListError = ModelCheckpointsListErrors[keyof ModelCheckpointsListErrors];

export type ModelCheckpointsListResponses = {
    /**
     * 성공
     */
    200: ModelCheckpointList;
};

export type ModelCheckpointsListResponse = ModelCheckpointsListResponses[keyof ModelCheckpointsListResponses];

export type ModelCheckpointGetData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
        /**
         * 시점 id — `<seq>-<kind>`(목록 종류만 — periodic · submit은 404) 또는 `confirmed`(마지막 확정본, 없으면 404)
         */
        cpId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}';
};

export type ModelCheckpointGetErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelCheckpointGetError = ModelCheckpointGetErrors[keyof ModelCheckpointGetErrors];

export type ModelCheckpointGetResponses = {
    /**
     * 성공
     */
    200: ModelCheckpointDetail;
};

export type ModelCheckpointGetResponse = ModelCheckpointGetResponses[keyof ModelCheckpointGetResponses];

export type ModelCheckpointChangesData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
        /**
         * 시점 id — `<seq>-<kind>`(목록 종류만 — periodic · submit은 404) 또는 `confirmed`(마지막 확정본, 없으면 404)
         */
        cpId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/changes';
};

export type ModelCheckpointChangesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelCheckpointChangesError = ModelCheckpointChangesErrors[keyof ModelCheckpointChangesErrors];

export type ModelCheckpointChangesResponses = {
    /**
     * 성공
     */
    200: ModelCheckpointChanges;
};

export type ModelCheckpointChangesResponse = ModelCheckpointChangesResponses[keyof ModelCheckpointChangesResponses];

export type ModelCheckpointRestoreData = {
    body: CheckpointRestoreBody;
    headers: {
        /**
         * 같은 되돌리기 재시도를 한 번만 처리하는 키(0006 공용 멱등 + change_batches.request_key = @neodb/rules checkpointRestoreRequestKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
        /**
         * 시점 id — `<seq>-<kind>`(목록 종류만 — periodic · submit은 404) 또는 `confirmed`(마지막 확정본, 없으면 404)
         */
        cpId: string;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/restore';
};

export type ModelCheckpointRestoreErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE · CONFLICT_FROZEN · RESTORE_PLAN_CHANGED · LOCK_HELD
     */
    409: CheckpointRestoreConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type ModelCheckpointRestoreError = ModelCheckpointRestoreErrors[keyof ModelCheckpointRestoreErrors];

export type ModelCheckpointRestoreResponses = {
    /**
     * 되돌림(recovered = request_key로 이미 커밋된 묶음을 찾아 돌려줌 — replayed true)
     */
    200: CheckpointRestoreResult;
};

export type ModelCheckpointRestoreResponse = ModelCheckpointRestoreResponses[keyof ModelCheckpointRestoreResponses];

export type ModelVersionsGetDictLinksData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/dict-links';
};

export type ModelVersionsGetDictLinksErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsGetDictLinksError = ModelVersionsGetDictLinksErrors[keyof ModelVersionsGetDictLinksErrors];

export type ModelVersionsGetDictLinksResponses = {
    /**
     * 연결 상태
     */
    200: ModelDictLinks;
};

export type ModelVersionsGetDictLinksResponse = ModelVersionsGetDictLinksResponses[keyof ModelVersionsGetDictLinksResponses];

export type ModelVersionsStartNextData = {
    body?: never;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006) — collab 고정 키(freeze_key)로도 쓴다
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/next';
};

export type ModelVersionsStartNextErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ModelNextVersionConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsStartNextError = ModelVersionsStartNextErrors[keyof ModelVersionsStartNextErrors];

export type ModelVersionsStartNextResponses = {
    /**
     * 이미 열린 다음 버전 — 새 행 없이 그것을 돌려준다(멱등)
     */
    200: ModelNextVersionResult;
    /**
     * 새 작업 버전을 만듦
     */
    201: ModelNextVersionResult;
};

export type ModelVersionsStartNextResponse = ModelVersionsStartNextResponses[keyof ModelVersionsStartNextResponses];

export type ModelVersionsListPeopleData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/people';
};

export type ModelVersionsListPeopleErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsListPeopleError = ModelVersionsListPeopleErrors[keyof ModelVersionsListPeopleErrors];

export type ModelVersionsListPeopleResponses = {
    /**
     * id순
     */
    200: ModelPeople;
};

export type ModelVersionsListPeopleResponse = ModelVersionsListPeopleResponses[keyof ModelVersionsListPeopleResponses];

export type ModelVersionsGetPhysBasisData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/phys-basis';
};

export type ModelVersionsGetPhysBasisErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsGetPhysBasisError = ModelVersionsGetPhysBasisErrors[keyof ModelVersionsGetPhysBasisErrors];

export type ModelVersionsGetPhysBasisResponses = {
    /**
     * 기준
     */
    200: PhysBasisResult;
};

export type ModelVersionsGetPhysBasisResponse = ModelVersionsGetPhysBasisResponses[keyof ModelVersionsGetPhysBasisResponses];

export type ModelVersionsReflectPhysData = {
    body: PhysReflectRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/phys-basis';
};

export type ModelVersionsReflectPhysErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · CONFLICT_FROZEN · LOCK_HELD
     */
    409: PhysReflectConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type ModelVersionsReflectPhysError = ModelVersionsReflectPhysErrors[keyof ModelVersionsReflectPhysErrors];

export type ModelVersionsReflectPhysResponses = {
    /**
     * 반영함(또는 이미 같음)
     */
    200: PhysReflectResult;
};

export type ModelVersionsReflectPhysResponse = ModelVersionsReflectPhysResponses[keyof ModelVersionsReflectPhysResponses];

export type ModelVersionsGetSnapshotData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: {
        /**
         * 사본 해시 — 'sha256:' + 64자(결재 문서 · DDL 머리 주석의 값). 같은 해시 사본이 여럿이면 설명의 선택 순서
         */
        hash?: SnapHashLabel;
        /**
         * 특정 사본 한 행(model.snapshots.id — 결재 문서 · 산출물 기록이 가리키는 값). 가장 먼저 쓴다
         */
        snapshotId?: string;
    };
    url: '/api/v1/areas/{areaId}/versions/{ver}/snapshot';
};

export type ModelVersionsGetSnapshotErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelVersionsGetSnapshotError = ModelVersionsGetSnapshotErrors[keyof ModelVersionsGetSnapshotErrors];

export type ModelVersionsGetSnapshotResponses = {
    /**
     * 성공
     */
    200: ModelSnapshot;
};

export type ModelVersionsGetSnapshotResponse = ModelVersionsGetSnapshotResponses[keyof ModelVersionsGetSnapshotResponses];

export type StdAlignListData = {
    body?: never;
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        q?: string;
        /**
         * 가져오기 id(model_imports — 가져오기 완료 화면 링크 &imp=<id> · GET /model-imports/{id}와 같은 id) — 응답 import에 요약
         */
        importId?: string;
        entityId?: string;
        /**
         * 칩 — 판정 상태 하나 또는 todo(할 일)
         */
        st?: 'ok' | 'okapply' | 'comb' | 'req' | 'unreg' | 'rule' | 'ex' | 'na' | 'todo';
    };
    url: '/api/v1/areas/{areaId}/versions/{ver}/std-align';
};

export type StdAlignListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type StdAlignListError = StdAlignListErrors[keyof StdAlignListErrors];

export type StdAlignListResponses = {
    /**
     * 목록 — 투영이 없으면 building · 빈 목록
     */
    200: StdAlignList;
};

export type StdAlignListResponse = StdAlignListResponses[keyof StdAlignListResponses];

export type StdAlignApplyData = {
    body: StdAlignApplyRequest;
    headers: {
        /**
         * 같은 적용 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/std-align/apply';
};

export type StdAlignApplyErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE · CONFLICT_FROZEN · ALIGN_BASIS_CHANGED · LOCK_HELD
     */
    409: StdAlignApplyConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type StdAlignApplyError = StdAlignApplyErrors[keyof StdAlignApplyErrors];

export type StdAlignApplyResponses = {
    /**
     * 적용됨(0건이어도 200)
     */
    200: StdAlignResult;
};

export type StdAlignApplyResponse = StdAlignApplyResponses[keyof StdAlignApplyResponses];

export type StdAlignJudgeNamesData = {
    body: StdAlignJudgeRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/std-align/judge';
};

export type StdAlignJudgeNamesErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type StdAlignJudgeNamesError = StdAlignJudgeNamesErrors[keyof StdAlignJudgeNamesErrors];

export type StdAlignJudgeNamesResponses = {
    /**
     * 판정 행 + 제안
     */
    200: StdAlignJudgeResult;
};

export type StdAlignJudgeNamesResponse = StdAlignJudgeNamesResponses[keyof StdAlignJudgeNamesResponses];

export type StdAlignPreviewData = {
    body: StdAlignPreviewRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/std-align/preview';
};

export type StdAlignPreviewErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE · LOCK_HELD
     */
    409: StdAlignPreviewConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type StdAlignPreviewError = StdAlignPreviewErrors[keyof StdAlignPreviewErrors];

export type StdAlignPreviewResponses = {
    /**
     * 미리보기(쓰기 없음)
     */
    200: StdAlignPreview;
};

export type StdAlignPreviewResponse = StdAlignPreviewResponses[keyof StdAlignPreviewResponses];

export type ModelVersionsSubmitData = {
    body: ModelSubmitRequest;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006) — collab 고정 키(freeze_key)로도 쓴다
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/submit';
};

export type ModelVersionsSubmitErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · CONFLICT_FROZEN
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — VALIDATION_MODEL_CHECK
     */
    422: ModelCheckBlockedError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type ModelVersionsSubmitError = ModelVersionsSubmitErrors[keyof ModelVersionsSubmitErrors];

export type ModelVersionsSubmitResponses = {
    /**
     * 신청됨 — 버전 review · 결재 문서 생성
     */
    201: ModelSubmitResult;
};

export type ModelVersionsSubmitResponse = ModelVersionsSubmitResponses[keyof ModelVersionsSubmitResponses];

export type TermAnalysisRunData = {
    body: TermAnalysisRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/term-analysis';
};

export type TermAnalysisRunErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type TermAnalysisRunError = TermAnalysisRunErrors[keyof TermAnalysisRunErrors];

export type TermAnalysisRunResponses = {
    /**
     * 분석 결과
     */
    200: TermAnalysis;
};

export type TermAnalysisRunResponse = TermAnalysisRunResponses[keyof TermAnalysisRunResponses];

export type ModelVersionsPurgeTrashData = {
    body: TrashPurgeRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/trash/purge';
};

export type ModelVersionsPurgeTrashErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · CONFLICT_FROZEN · LOCK_HELD
     */
    409: TrashPurgeConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type ModelVersionsPurgeTrashError = ModelVersionsPurgeTrashErrors[keyof ModelVersionsPurgeTrashErrors];

export type ModelVersionsPurgeTrashResponses = {
    /**
     * 지움 — 지운 묶음의 머리(같은 키 · 같은 본문 재요청도 같은 응답)
     */
    200: TrashPurgeResult;
};

export type ModelVersionsPurgeTrashResponse = ModelVersionsPurgeTrashResponses[keyof ModelVersionsPurgeTrashResponses];

export type ModelVersionsSetWorkData = {
    body: WorkSetRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        areaId: string;
        /**
         * model.model_versions.ver
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/areas/{areaId}/versions/{ver}/work';
};

export type ModelVersionsSetWorkErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · LOCK_HELD
     */
    409: WorkSetConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ModelVersionsSetWorkError = ModelVersionsSetWorkErrors[keyof ModelVersionsSetWorkErrors];

export type ModelVersionsSetWorkResponses = {
    /**
     * 바꿈(또는 이미 그 상태) — 지금 기록
     */
    200: WorkState;
};

export type ModelVersionsSetWorkResponse = ModelVersionsSetWorkResponses[keyof ModelVersionsSetWorkResponses];

export type AuditClientEventData = {
    body: ClientAuditEvent;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/audit/client-events';
};

export type AuditClientEventErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AuditClientEventError = AuditClientEventErrors[keyof AuditClientEventErrors];

export type AuditClientEventResponses = {
    /**
     * 감사에 남김
     */
    204: void;
};

export type AuditClientEventResponse = AuditClientEventResponses[keyof AuditClientEventResponses];

export type AuditLogListEventsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 감사 대상(target) 정확 일치(F-1529). 대소문자 · 공백을 바꾸지 않고 그대로 비교
         */
        target?: string;
        /**
         * 감사 내용(act) 정확 일치(F-1529 — 화면이 10페이지까지 따라가며 찾던 것을 대신한다). q · kind · period와 함께 AND. 보는 사람 범위(rules auditScopeFilter)는 그대로
         */
        act?: string;
        /**
         * 한 번에 받을 수(기본 50 · 최대 200)
         */
        limit?: number;
        /**
         * 앞 응답의 nextCursor(첫 페이지는 비움) — 같은 기간 · 종류 · 검색어에서만 쓴다(다르면 400)
         */
        cursor?: string;
        /**
         * 사용자 · 대상 · 내용 · 사유 부분 일치(단어 모두 · 100자까지). 검색어와 칸 모두 NFC · 전각 → 반각 · 소문자 · 띄어쓰기 무시. NUL 글자는 400
         */
        q?: string;
        /**
         * 종류(목업 칩) — 비우면 전체. 영구 삭제(purge)는 영구 삭제 기록 표가 생기기 전까지 0건
         */
        kind?: 'self' | 'purge' | 'appr' | 'role' | 'set' | 'dict' | 'model';
        /**
         * 기간 — 최근 30일 · 최근 1년(한국 날짜로 오늘에서 N일 전 날의 0시부터) · 전체. 위 경계 없음(서버 시각 뒤 기록도 맨 위에 보인다)
         */
        period?: '30' | '365' | 'all';
    };
    url: '/api/v1/audit/events';
};

export type AuditLogListEventsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuditLogListEventsError = AuditLogListEventsErrors[keyof AuditLogListEventsErrors];

export type AuditLogListEventsResponses = {
    /**
     * 감사 로그 한 페이지 — 최근 순(at · id 내림차순) · 기간 안 수 · 맞은 수 · 더 오래된 수
     */
    200: AuditEventPage;
};

export type AuditLogListEventsResponse = AuditLogListEventsResponses[keyof AuditLogListEventsResponses];

export type AuditLogExportEventsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 감사 대상(target) 정확 일치(F-1529). 대소문자 · 공백을 바꾸지 않고 그대로 비교
         */
        target?: string;
        /**
         * 감사 내용(act) 정확 일치(F-1529 — 화면이 10페이지까지 따라가며 찾던 것을 대신한다). q · kind · period와 함께 AND. 보는 사람 범위(rules auditScopeFilter)는 그대로
         */
        act?: string;
        /**
         * 검색어 — 목록과 같다(100자까지)
         */
        q?: string;
        /**
         * 종류 — 목록과 같다(비우면 전체)
         */
        kind?: 'self' | 'purge' | 'appr' | 'role' | 'set' | 'dict' | 'model';
        /**
         * 기간 — 목록과 같다
         */
        period?: '30' | '365' | 'all';
        /**
         * 나눠 받기 기준점 `<id 상한>.<기준 시각 ms>.<서버 서명>` — 첫 요청 응답 머리 X-Audit-Export-Anchor(422 포함) 값 그대로, 같은 필터(기간 · 종류 · 검색 · 내용 · 대상)로만. part가 2 이상이면 필수, 꼴이 틀리거나 · 24시간보다 오래되거나 · 다른 필터 · 다른 사람에게서 받았거나 · 값이 바뀌었으면 400 VALIDATION_FORMAT(field anchor)
         */
        anchor?: string;
        /**
         * F-1421 계약 자리(T-P6-201이 auditLogExportEvents에 붙인다) — 나눠 받기 몇 번째(1 ~ parts, 최근 순 — 1번째가 가장 최근 10000행, @neodb/domain auditExportPartRange). 없고 맞은 행이 10000을 넘으면 422 AUDIT_EXPORT_TOO_MANY, parts 밖이면 400 VALIDATION_FORMAT(field part). 조각마다 따로 감사(몇 번째 포함)
         */
        part?: number;
    };
    url: '/api/v1/audit/events/export';
};

export type AuditLogExportEventsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — AUDIT_EXPORT_TOO_MANY
     */
    422: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AuditLogExportEventsError = AuditLogExportEventsErrors[keyof AuditLogExportEventsErrors];

export type AuditLogExportEventsResponses = {
    /**
     * 감사 로그 CSV(UTF-8 BOM) — 첫 줄 필터(기간 · 종류 · 검색 · 감리 범위), 둘째 줄 칸 이름, 최근 순 10000행까지. 감리는 목록과 같은 좁은 범위. 내보내기 자체가 감사 ‘내려받기 — 감사 로그’(필터 · 행 수)
     */
    200: string;
};

export type AuditLogExportEventsResponse = AuditLogExportEventsResponses[keyof AuditLogExportEventsResponses];

export type AuthBreakGlassData = {
    body: BreakGlassBody;
    path?: never;
    query?: never;
    url: '/api/v1/auth/break-glass';
};

export type AuthBreakGlassErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_INVALID_CREDENTIALS · AUTH_ACCOUNT_LOCKED · AUTH_ACCOUNT_STOPPED · AUTH_ACCOUNT_EXPIRED · AUTH_TEMP_PASSWORD_EXPIRED
     */
    401: ApiError;
    /**
     * 오류 — AUTH_SSO_ONLY · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AuthBreakGlassError = AuthBreakGlassErrors[keyof AuthBreakGlassErrors];

export type AuthBreakGlassResponses = {
    /**
     * 로그인함
     */
    200: BreakGlassResult;
};

export type AuthBreakGlassResponse = AuthBreakGlassResponses[keyof AuthBreakGlassResponses];

export type AuthLoginData = {
    body: LoginRequest;
    path?: never;
    query?: never;
    url: '/api/v1/auth/login';
};

export type AuthLoginErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_INVALID_CREDENTIALS · AUTH_ACCOUNT_LOCKED · AUTH_ACCOUNT_STOPPED · AUTH_ACCOUNT_EXPIRED · AUTH_TEMP_PASSWORD_EXPIRED
     */
    401: ApiError;
    /**
     * 오류 — AUTH_SSO_ONLY · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthLoginError = AuthLoginErrors[keyof AuthLoginErrors];

export type AuthLoginResponses = {
    /**
     * 로그인함 — 세션 쿠키를 함께 보낸다
     */
    200: LoginResult;
};

export type AuthLoginResponse = AuthLoginResponses[keyof AuthLoginResponses];

export type AuthLogoutData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/auth/logout';
};

export type AuthLogoutErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthLogoutError = AuthLogoutErrors[keyof AuthLogoutErrors];

export type AuthLogoutResponses = {
    /**
     * 로그아웃함 — 세션 쿠키를 지운다
     */
    200: Ok;
};

export type AuthLogoutResponse = AuthLogoutResponses[keyof AuthLogoutResponses];

export type AuthGetMeData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/auth/me';
};

export type AuthGetMeErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthGetMeError = AuthGetMeErrors[keyof AuthGetMeErrors];

export type AuthGetMeResponses = {
    /**
     * 나 — 역할 · 담당 · 할 수 있는 일
     */
    200: Me;
};

export type AuthGetMeResponse = AuthGetMeResponses[keyof AuthGetMeResponses];

export type AuthGetOptionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/auth/options';
};

export type AuthGetOptionsErrors = {
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthGetOptionsError = AuthGetOptionsErrors[keyof AuthGetOptionsErrors];

export type AuthGetOptionsResponses = {
    /**
     * 인증 방식
     */
    200: AuthOptions;
};

export type AuthGetOptionsResponse = AuthGetOptionsResponses[keyof AuthGetOptionsResponses];

export type AuthChangePasswordData = {
    body: ChangePasswordRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/auth/password';
};

export type AuthChangePasswordErrors = {
    /**
     * 오류 — AUTH_PASSWORD_MISMATCH · AUTH_PASSWORD_WEAK · AUTH_PASSWORD_SAME · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · AUTH_TEMP_PASSWORD_EXPIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthChangePasswordError = AuthChangePasswordErrors[keyof AuthChangePasswordErrors];

export type AuthChangePasswordResponses = {
    /**
     * 비밀번호를 바꿈 — 다른 세션은 끝나고 새 세션 쿠키를 보낸다
     */
    200: Ok;
};

export type AuthChangePasswordResponse = AuthChangePasswordResponses[keyof AuthChangePasswordResponses];

export type AuthGetPolicyData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/auth/policy';
};

export type AuthGetPolicyErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthGetPolicyError = AuthGetPolicyErrors[keyof AuthGetPolicyErrors];

export type AuthGetPolicyResponses = {
    /**
     * 인증 방식
     */
    200: AuthPolicy;
};

export type AuthGetPolicyResponse = AuthGetPolicyResponses[keyof AuthGetPolicyResponses];

export type AuthUpdatePolicyData = {
    body: AuthPolicyBody;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/auth/policy';
};

export type AuthUpdatePolicyErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AuthUpdatePolicyError = AuthUpdatePolicyErrors[keyof AuthUpdatePolicyErrors];

export type AuthUpdatePolicyResponses = {
    /**
     * 저장함
     */
    200: AuthPolicy;
};

export type AuthUpdatePolicyResponse = AuthUpdatePolicyResponses[keyof AuthUpdatePolicyResponses];

export type AuthSsoOidcCallbackData = {
    body?: never;
    path?: never;
    query?: {
        error_description?: string;
        error?: string;
        state?: string;
        code?: string;
    };
    url: '/api/v1/auth/sso/oidc/callback';
};

export type AuthSsoOidcCallbackErrors = {
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthSsoOidcCallbackError = AuthSsoOidcCallbackErrors[keyof AuthSsoOidcCallbackErrors];

export type AuthSsoOidcCallbackResponses = {
    /**
     * 이동 쪽(성공 · 실패 모두)
     */
    200: string;
};

export type AuthSsoOidcCallbackResponse = AuthSsoOidcCallbackResponses[keyof AuthSsoOidcCallbackResponses];

export type AuthSsoSamlAcsData = {
    body: SamlAcsForm;
    path?: never;
    query?: never;
    url: '/api/v1/auth/sso/saml/acs';
};

export type AuthSsoSamlAcsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthSsoSamlAcsError = AuthSsoSamlAcsErrors[keyof AuthSsoSamlAcsErrors];

export type AuthSsoSamlAcsResponses = {
    /**
     * 이동 쪽(성공 · 실패 모두)
     */
    200: string;
};

export type AuthSsoSamlAcsResponse = AuthSsoSamlAcsResponses[keyof AuthSsoSamlAcsResponses];

export type AuthSsoStartData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 돌아갈 화면(같은 출처 경로, 예 /model?area=rq). 비우면 /
         */
        returnTo?: string;
    };
    url: '/api/v1/auth/sso/start';
};

export type AuthSsoStartErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AuthSsoStartError = AuthSsoStartErrors[keyof AuthSsoStartErrors];

export type AuthSsoStartResponses = {
    /**
     * IdP로 보낼 요청
     */
    200: SsoStart;
};

export type AuthSsoStartResponse = AuthSsoStartResponses[keyof AuthSsoStartResponses];

export type CandidatesListData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
        /**
         * 발생 위치가 이 업무 영역인 후보만
         */
        area?: string;
        state?: 'all' | 'open' | 'converting' | 'done' | 'rejected' | 'guided';
    };
    url: '/api/v1/candidates';
};

export type CandidatesListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CandidatesListError = CandidatesListErrors[keyof CandidatesListErrors];

export type CandidatesListResponses = {
    /**
     * 성공
     */
    200: CandidatePage;
};

export type CandidatesListResponse = CandidatesListResponses[keyof CandidatesListResponses];

export type CandidatesRegisterData = {
    body: CandRegisterRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/candidates';
};

export type CandidatesRegisterErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: CandRegisterConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CandidatesRegisterError = CandidatesRegisterErrors[keyof CandidatesRegisterErrors];

export type CandidatesRegisterResponses = {
    /**
     * 성공
     */
    200: CandRegistered;
};

export type CandidatesRegisterResponse = CandidatesRegisterResponses[keyof CandidatesRegisterResponses];

export type CandidatesGetData = {
    body?: never;
    path: {
        /**
         * 후보 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/candidates/{id}';
};

export type CandidatesGetErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CandidatesGetError = CandidatesGetErrors[keyof CandidatesGetErrors];

export type CandidatesGetResponses = {
    /**
     * 성공
     */
    200: CandidateDetail;
};

export type CandidatesGetResponse = CandidatesGetResponses[keyof CandidatesGetResponses];

export type CandidatesGuideData = {
    body: CandGuideRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 후보 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/candidates/{id}/guide';
};

export type CandidatesGuideErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: CandConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CandidatesGuideError = CandidatesGuideErrors[keyof CandidatesGuideErrors];

export type CandidatesGuideResponses = {
    /**
     * 성공
     */
    200: CandidateDecided;
};

export type CandidatesGuideResponse = CandidatesGuideResponses[keyof CandidatesGuideResponses];

export type CandidatesLinkData = {
    body: CandLinkRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 후보 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/candidates/{id}/link';
};

export type CandidatesLinkErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: CandConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CandidatesLinkError = CandidatesLinkErrors[keyof CandidatesLinkErrors];

export type CandidatesLinkResponses = {
    /**
     * 성공
     */
    200: CandidateDecided;
};

export type CandidatesLinkResponse = CandidatesLinkResponses[keyof CandidatesLinkResponses];

export type CandidatesRejectData = {
    body: CandRejectRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 후보 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/candidates/{id}/reject';
};

export type CandidatesRejectErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: CandConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CandidatesRejectError = CandidatesRejectErrors[keyof CandidatesRejectErrors];

export type CandidatesRejectResponses = {
    /**
     * 성공
     */
    200: CandidateDecided;
};

export type CandidatesRejectResponse = CandidatesRejectResponses[keyof CandidatesRejectResponses];

export type CandidatesReopenData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 후보 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/candidates/{id}/reopen';
};

export type CandidatesReopenErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: CandConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CandidatesReopenError = CandidatesReopenErrors[keyof CandidatesReopenErrors];

export type CandidatesReopenResponses = {
    /**
     * 성공
     */
    200: CandidateDecided;
};

export type CandidatesReopenResponse = CandidatesReopenResponses[keyof CandidatesReopenResponses];

export type CommonBatchesListData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/common-batches';
};

export type CommonBatchesListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesListError = CommonBatchesListErrors[keyof CommonBatchesListErrors];

export type CommonBatchesListResponses = {
    /**
     * 묶음
     */
    200: CommonBatchPage;
};

export type CommonBatchesListResponse = CommonBatchesListResponses[keyof CommonBatchesListResponses];

export type CommonBatchesUploadData = {
    body: CommonBatchUpload;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/common-batches';
};

export type CommonBatchesUploadErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_FILE_TYPE · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_FILE_TOO_LARGE · VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesUploadError = CommonBatchesUploadErrors[keyof CommonBatchesUploadErrors];

export type CommonBatchesUploadResponses = {
    /**
     * 읽는 중
     */
    202: CommonBatch;
};

export type CommonBatchesUploadResponse = CommonBatchesUploadResponses[keyof CommonBatchesUploadResponses];

export type CommonBatchesGetData = {
    body?: never;
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/common-batches/{id}';
};

export type CommonBatchesGetErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesGetError = CommonBatchesGetErrors[keyof CommonBatchesGetErrors];

export type CommonBatchesGetResponses = {
    /**
     * 묶음
     */
    200: CommonBatch;
};

export type CommonBatchesGetResponse = CommonBatchesGetResponses[keyof CommonBatchesGetResponses];

export type CommonBatchesExportConflictsData = {
    body?: never;
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/common-batches/{id}/conflicts';
};

export type CommonBatchesExportConflictsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CommonBatchesExportConflictsError = CommonBatchesExportConflictsErrors[keyof CommonBatchesExportConflictsErrors];

export type CommonBatchesExportConflictsResponses = {
    /**
     * CSV
     */
    200: string;
};

export type CommonBatchesExportConflictsResponse = CommonBatchesExportConflictsResponses[keyof CommonBatchesExportConflictsResponses];

export type CommonBatchesDiscardData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/common-batches/{id}/discard';
};

export type CommonBatchesDiscardErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesDiscardError = CommonBatchesDiscardErrors[keyof CommonBatchesDiscardErrors];

export type CommonBatchesDiscardResponses = {
    /**
     * 취소한 묶음
     */
    200: CommonBatch;
};

export type CommonBatchesDiscardResponse = CommonBatchesDiscardResponses[keyof CommonBatchesDiscardResponses];

export type CommonBatchesPickData = {
    body: CommonPickRequest;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/common-batches/{id}/picks';
};

export type CommonBatchesPickErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesPickError = CommonBatchesPickErrors[keyof CommonBatchesPickErrors];

export type CommonBatchesPickResponses = {
    /**
     * 바뀐 묶음(picked · rev)
     */
    200: CommonBatch;
};

export type CommonBatchesPickResponse = CommonBatchesPickResponses[keyof CommonBatchesPickResponses];

export type CommonBatchesListRowsData = {
    body?: never;
    path: {
        id: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        q?: string;
        picked?: boolean;
        /**
         * block = DA 처리 목록 · warn = 충돌 검토 경고
         */
        level?: 'block' | 'warn';
        kind?: CommonKind;
        change?: CommonChange;
    };
    url: '/api/v1/common-batches/{id}/rows';
};

export type CommonBatchesListRowsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesListRowsError = CommonBatchesListRowsErrors[keyof CommonBatchesListRowsErrors];

export type CommonBatchesListRowsResponses = {
    /**
     * 행
     */
    200: CommonRowPage;
};

export type CommonBatchesListRowsResponse = CommonBatchesListRowsResponses[keyof CommonBatchesListRowsResponses];

export type CommonBatchesSubmitData = {
    body: CommonSubmitRequest;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/common-batches/{id}/submit';
};

export type CommonBatchesSubmitErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · DICT_BATCH_CHANGED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CommonBatchesSubmitError = CommonBatchesSubmitErrors[keyof CommonBatchesSubmitErrors];

export type CommonBatchesSubmitResponses = {
    /**
     * 만든 결재 문서
     */
    201: CommonSubmitted;
};

export type CommonBatchesSubmitResponse = CommonBatchesSubmitResponses[keyof CommonBatchesSubmitResponses];

export type CommonBatchesSetSupplementData = {
    body: CommonSupplementRequest;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
        codeId: string;
    };
    query?: never;
    url: '/api/v1/common-batches/{id}/supplements/{codeId}';
};

export type CommonBatchesSetSupplementErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonBatchesSetSupplementError = CommonBatchesSetSupplementErrors[keyof CommonBatchesSetSupplementErrors];

export type CommonBatchesSetSupplementResponses = {
    /**
     * 바뀐 묶음
     */
    200: CommonBatch;
};

export type CommonBatchesSetSupplementResponse = CommonBatchesSetSupplementResponses[keyof CommonBatchesSetSupplementResponses];

export type CommonEditionsCompareData = {
    body?: never;
    path?: never;
    query: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        change?: CommonChange;
        kind?: CommonKind;
        to: EditionVer;
        from: EditionVer;
    };
    url: '/api/v1/common-editions/compare';
};

export type CommonEditionsCompareErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonEditionsCompareError = CommonEditionsCompareErrors[keyof CommonEditionsCompareErrors];

export type CommonEditionsCompareResponses = {
    /**
     * 차이
     */
    200: EditionCompare;
};

export type CommonEditionsCompareResponse = CommonEditionsCompareResponses[keyof CommonEditionsCompareResponses];

export type CommonEditionsListItemsData = {
    body?: never;
    path: {
        ver: EditionVer;
    };
    query: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        /**
         * 폐기 항목도(기본 빼고)
         */
        retired?: boolean;
        enacted?: boolean;
        q?: string;
        kind: CommonKind;
    };
    url: '/api/v1/common-editions/{ver}/items';
};

export type CommonEditionsListItemsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CommonEditionsListItemsError = CommonEditionsListItemsErrors[keyof CommonEditionsListItemsErrors];

export type CommonEditionsListItemsResponses = {
    /**
     * 항목
     */
    200: EditionItemPage;
};

export type CommonEditionsListItemsResponse = CommonEditionsListItemsResponses[keyof CommonEditionsListItemsResponses];

export type DbcatDiffArchivedSnapshotsData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query: {
        /**
         * 비교할 이전 판 id
         */
        from: string;
    };
    url: '/api/v1/dbcat/archive/snapshots/{snapshotId}/diff';
};

export type DbcatDiffArchivedSnapshotsErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · DBCAT_ARCHIVE_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatDiffArchivedSnapshotsError = DbcatDiffArchivedSnapshotsErrors[keyof DbcatDiffArchivedSnapshotsErrors];

export type DbcatDiffArchivedSnapshotsResponses = {
    /**
     * 보관 판 비교(from → 이 판, 같은 보관 원천)
     */
    200: DbcatDiff;
};

export type DbcatDiffArchivedSnapshotsResponse = DbcatDiffArchivedSnapshotsResponses[keyof DbcatDiffArchivedSnapshotsResponses];

export type DbcatGetArchivedTableData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query: {
        name: string;
        schema: string;
    };
    url: '/api/v1/dbcat/archive/snapshots/{snapshotId}/table';
};

export type DbcatGetArchivedTableErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · DBCAT_ARCHIVE_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetArchivedTableError = DbcatGetArchivedTableErrors[keyof DbcatGetArchivedTableErrors];

export type DbcatGetArchivedTableResponses = {
    /**
     * 보관 판 테이블 상세
     */
    200: DbcatTableDetail;
};

export type DbcatGetArchivedTableResponse = DbcatGetArchivedTableResponses[keyof DbcatGetArchivedTableResponses];

export type DbcatListArchivedTablesData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        f?: 'all' | 'noPk' | 'noCm' | 'views';
        q?: string;
    };
    url: '/api/v1/dbcat/archive/snapshots/{snapshotId}/tables';
};

export type DbcatListArchivedTablesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · DBCAT_ARCHIVE_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListArchivedTablesError = DbcatListArchivedTablesErrors[keyof DbcatListArchivedTablesErrors];

export type DbcatListArchivedTablesResponses = {
    /**
     * 보관 판 테이블 한 페이지 · 필터 칩 수
     */
    200: DbcatTablePage;
};

export type DbcatListArchivedTablesResponse = DbcatListArchivedTablesResponses[keyof DbcatListArchivedTablesResponses];

export type DbcatListArchivedSourcesData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/dbcat/archive/sources';
};

export type DbcatListArchivedSourcesErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · DBCAT_ARCHIVE_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListArchivedSourcesError = DbcatListArchivedSourcesErrors[keyof DbcatListArchivedSourcesErrors];

export type DbcatListArchivedSourcesResponses = {
    /**
     * 보관 원천 목록(없으면 빈 목록)
     */
    200: DbcatArchivedSourceList;
};

export type DbcatListArchivedSourcesResponse = DbcatListArchivedSourcesResponses[keyof DbcatListArchivedSourcesResponses];

export type DbcatListArchivedSnapshotsData = {
    body?: never;
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/dbcat/archive/sources/{sourceId}/snapshots';
};

export type DbcatListArchivedSnapshotsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · DBCAT_ARCHIVE_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListArchivedSnapshotsError = DbcatListArchivedSnapshotsErrors[keyof DbcatListArchivedSnapshotsErrors];

export type DbcatListArchivedSnapshotsResponses = {
    /**
     * 보관 판 목록(최신 먼저)
     */
    200: DbcatSnapshotPage;
};

export type DbcatListArchivedSnapshotsResponse = DbcatListArchivedSnapshotsResponses[keyof DbcatListArchivedSnapshotsResponses];

export type DbcatDiscardPreviewData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        previewId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/previews/{previewId}';
};

export type DbcatDiscardPreviewErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatDiscardPreviewError = DbcatDiscardPreviewErrors[keyof DbcatDiscardPreviewErrors];

export type DbcatDiscardPreviewResponses = {
    /**
     * 버림
     */
    204: void;
};

export type DbcatDiscardPreviewResponse = DbcatDiscardPreviewResponses[keyof DbcatDiscardPreviewResponses];

export type DbcatGetPreviewData = {
    body?: never;
    path: {
        previewId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/previews/{previewId}';
};

export type DbcatGetPreviewErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetPreviewError = DbcatGetPreviewErrors[keyof DbcatGetPreviewErrors];

export type DbcatGetPreviewResponses = {
    /**
     * 미리보기
     */
    200: DbcatPreview;
};

export type DbcatGetPreviewResponse = DbcatGetPreviewResponses[keyof DbcatGetPreviewResponses];

export type DbcatExportAlterData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: {
        /**
         * 기준 모델 — 확정본(기본, CAT-11) · 작업본(영역마다 열람 판정 areaView — 결재 중 열람 제한이면 확정본)
         */
        basis?: 'conf' | 'work';
    };
    url: '/api/v1/dbcat/snapshots/{snapshotId}/alter';
};

export type DbcatExportAlterErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatExportAlterError = DbcatExportAlterErrors[keyof DbcatExportAlterErrors];

export type DbcatExportAlterResponses = {
    /**
     * ALTER 초안(UTF-8, BOM 없음 · 실행하지 않음)
     */
    200: string;
};

export type DbcatExportAlterResponse = DbcatExportAlterResponses[keyof DbcatExportAlterResponses];

export type DbcatGetConformData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/snapshots/{snapshotId}/conform';
};

export type DbcatGetConformErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetConformError = DbcatGetConformErrors[keyof DbcatGetConformErrors];

export type DbcatGetConformResponses = {
    /**
     * 표준 준수
     */
    200: DbcatConform;
};

export type DbcatGetConformResponse = DbcatGetConformResponses[keyof DbcatGetConformResponses];

export type DbcatExportConformData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/snapshots/{snapshotId}/conform/export';
};

export type DbcatExportConformErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatExportConformError = DbcatExportConformErrors[keyof DbcatExportConformErrors];

export type DbcatExportConformResponses = {
    /**
     * 준수 결과 CSV(BOM · 수식 주입 무력화)
     */
    200: string;
};

export type DbcatExportConformResponse = DbcatExportConformResponses[keyof DbcatExportConformResponses];

export type DbcatDiffSnapshotsData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query: {
        /**
         * 비교할 이전 판 id
         */
        from: string;
    };
    url: '/api/v1/dbcat/snapshots/{snapshotId}/diff';
};

export type DbcatDiffSnapshotsErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatDiffSnapshotsError = DbcatDiffSnapshotsErrors[keyof DbcatDiffSnapshotsErrors];

export type DbcatDiffSnapshotsResponses = {
    /**
     * 판 비교(from → 이 판)
     */
    200: DbcatDiff;
};

export type DbcatDiffSnapshotsResponse = DbcatDiffSnapshotsResponses[keyof DbcatDiffSnapshotsResponses];

export type DbcatImportSnapshotData = {
    body: DbcatImportRequest;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/snapshots/{snapshotId}/import';
};

export type DbcatImportSnapshotErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION · DBCAT_IMPORT_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE · DBCAT_WRITE_LOCKED · DBCAT_SNAPSHOT_NOT_LATEST · DBCAT_IMPORT_STALE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — DBCAT_IMPORT_EMPTY · DBCAT_AREA_MISMATCH
     */
    422: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatImportSnapshotError = DbcatImportSnapshotErrors[keyof DbcatImportSnapshotErrors];

export type DbcatImportSnapshotResponses = {
    /**
     * 가져옴(model-imports 이력 한 건)
     */
    201: DbcatImportResult;
};

export type DbcatImportSnapshotResponse = DbcatImportSnapshotResponses[keyof DbcatImportSnapshotResponses];

export type DbcatListImportCandidatesData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/snapshots/{snapshotId}/import-candidates';
};

export type DbcatListImportCandidatesErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListImportCandidatesError = DbcatListImportCandidatesErrors[keyof DbcatListImportCandidatesErrors];

export type DbcatListImportCandidatesResponses = {
    /**
     * 성공
     */
    200: DbcatImportCandidates;
};

export type DbcatListImportCandidatesResponse = DbcatListImportCandidatesResponses[keyof DbcatListImportCandidatesResponses];

export type DbcatImportPreviewData = {
    body: DbcatImportPreviewRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/snapshots/{snapshotId}/import-preview';
};

export type DbcatImportPreviewErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION · DBCAT_IMPORT_FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE · DBCAT_WRITE_LOCKED · DBCAT_SNAPSHOT_NOT_LATEST · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — DBCAT_IMPORT_EMPTY · DBCAT_AREA_MISMATCH
     */
    422: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatImportPreviewError = DbcatImportPreviewErrors[keyof DbcatImportPreviewErrors];

export type DbcatImportPreviewResponses = {
    /**
     * 가져오기 계획(저장하지 않음)
     */
    200: DbcatImportPlan;
};

export type DbcatImportPreviewResponse = DbcatImportPreviewResponses[keyof DbcatImportPreviewResponses];

export type DbcatGetMatchData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: {
        /**
         * 기준 모델 — 확정본(기본, CAT-11) · 작업본(영역마다 열람 판정 areaView — 결재 중 열람 제한이면 확정본)
         */
        basis?: 'conf' | 'work';
    };
    url: '/api/v1/dbcat/snapshots/{snapshotId}/match';
};

export type DbcatGetMatchErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetMatchError = DbcatGetMatchErrors[keyof DbcatGetMatchErrors];

export type DbcatGetMatchResponses = {
    /**
     * 모델 비교
     */
    200: DbcatMatch;
};

export type DbcatGetMatchResponse = DbcatGetMatchResponses[keyof DbcatGetMatchResponses];

export type DbcatExportMatchData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: {
        /**
         * 기준 모델 — 확정본(기본, CAT-11) · 작업본(영역마다 열람 판정 areaView — 결재 중 열람 제한이면 확정본)
         */
        basis?: 'conf' | 'work';
    };
    url: '/api/v1/dbcat/snapshots/{snapshotId}/match/export';
};

export type DbcatExportMatchErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatExportMatchError = DbcatExportMatchErrors[keyof DbcatExportMatchErrors];

export type DbcatExportMatchResponses = {
    /**
     * 비교 결과 CSV(BOM · 수식 주입 무력화)
     */
    200: string;
};

export type DbcatExportMatchResponse = DbcatExportMatchResponses[keyof DbcatExportMatchResponses];

export type DbcatGetTableData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query: {
        name: string;
        schema: string;
    };
    url: '/api/v1/dbcat/snapshots/{snapshotId}/table';
};

export type DbcatGetTableErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetTableError = DbcatGetTableErrors[keyof DbcatGetTableErrors];

export type DbcatGetTableResponses = {
    /**
     * 테이블 상세
     */
    200: DbcatTableDetail;
};

export type DbcatGetTableResponse = DbcatGetTableResponses[keyof DbcatGetTableResponses];

export type DbcatListTablesData = {
    body?: never;
    path: {
        /**
         * 판 id(domain dbcatSnapshotId)
         */
        snapshotId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        f?: 'all' | 'noPk' | 'noCm' | 'views';
        q?: string;
    };
    url: '/api/v1/dbcat/snapshots/{snapshotId}/tables';
};

export type DbcatListTablesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListTablesError = DbcatListTablesErrors[keyof DbcatListTablesErrors];

export type DbcatListTablesResponses = {
    /**
     * 테이블 한 페이지 · 필터 칩 수
     */
    200: DbcatTablePage;
};

export type DbcatListTablesResponse = DbcatListTablesResponses[keyof DbcatListTablesResponses];

export type DbcatUpdateSourceData = {
    body: DbcatSourceUpdate;
    headers: {
        /**
         * 읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}';
};

export type DbcatUpdateSourceErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatUpdateSourceError = DbcatUpdateSourceErrors[keyof DbcatUpdateSourceErrors];

export type DbcatUpdateSourceResponses = {
    /**
     * 저장함(바뀐 것이 없으면 저장 · 감사 없이 지금 값)
     */
    200: DbcatSource;
};

export type DbcatUpdateSourceResponse = DbcatUpdateSourceResponses[keyof DbcatUpdateSourceResponses];

export type DbcatSaveExclusionsData = {
    body: DbcatExRulesInput;
    headers: {
        /**
         * 읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}/exclusions';
};

export type DbcatSaveExclusionsErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatSaveExclusionsError = DbcatSaveExclusionsErrors[keyof DbcatSaveExclusionsErrors];

export type DbcatSaveExclusionsResponses = {
    /**
     * 성공
     */
    200: DbcatSource;
};

export type DbcatSaveExclusionsResponse = DbcatSaveExclusionsResponses[keyof DbcatSaveExclusionsResponses];

export type DbcatGetExtractSqlData = {
    body?: never;
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}/extract-sql';
};

export type DbcatGetExtractSqlErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetExtractSqlError = DbcatGetExtractSqlErrors[keyof DbcatGetExtractSqlErrors];

export type DbcatGetExtractSqlResponses = {
    /**
     * 추출 SQL 글(UTF-8, BOM 없음)
     */
    200: string;
};

export type DbcatGetExtractSqlResponse = DbcatGetExtractSqlResponses[keyof DbcatGetExtractSqlResponses];

export type DbcatCreatePreviewData = {
    body: DbcatPreviewUpload;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}/previews';
};

export type DbcatCreatePreviewErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED · DBCAT_FILE_TYPE
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED · DBCAT_FILE_TOO_LARGE
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — DBCAT_MIXED_FORMAT
     */
    422: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatCreatePreviewError = DbcatCreatePreviewErrors[keyof DbcatCreatePreviewErrors];

export type DbcatCreatePreviewResponses = {
    /**
     * CSV — 읽고 판정함(ready)
     */
    201: DbcatPreview;
    /**
     * 엑셀 — worker가 읽는 중(reading)
     */
    202: DbcatPreview;
};

export type DbcatCreatePreviewResponse = DbcatCreatePreviewResponses[keyof DbcatCreatePreviewResponses];

export type DbcatResumeSourceData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}/resume';
};

export type DbcatResumeSourceErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatResumeSourceError = DbcatResumeSourceErrors[keyof DbcatResumeSourceErrors];

export type DbcatResumeSourceResponses = {
    /**
     * 다시 사용함
     */
    200: DbcatSource;
};

export type DbcatResumeSourceResponse = DbcatResumeSourceResponses[keyof DbcatResumeSourceResponses];

export type DbcatListSnapshotsData = {
    body?: never;
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/dbcat/sources/{sourceId}/snapshots';
};

export type DbcatListSnapshotsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListSnapshotsError = DbcatListSnapshotsErrors[keyof DbcatListSnapshotsErrors];

export type DbcatListSnapshotsResponses = {
    /**
     * 판 목록(최신 먼저)
     */
    200: DbcatSnapshotPage;
};

export type DbcatListSnapshotsResponse = DbcatListSnapshotsResponses[keyof DbcatListSnapshotsResponses];

export type DbcatSaveSnapshotData = {
    body: DbcatSnapshotSave;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}/snapshots';
};

export type DbcatSaveSnapshotErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · DBCAT_PREVIEW_CHANGED · DBCAT_PREVIEW_NOT_READY · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — DBCAT_BLOCKED · DBCAT_DDL_INVALID
     */
    422: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatSaveSnapshotError = DbcatSaveSnapshotErrors[keyof DbcatSaveSnapshotErrors];

export type DbcatSaveSnapshotResponses = {
    /**
     * 판을 저장함(불변)
     */
    201: DbcatSnapshotSaved;
};

export type DbcatSaveSnapshotResponse = DbcatSaveSnapshotResponses[keyof DbcatSaveSnapshotResponses];

export type DbcatStopSourceData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 원천 id(domain dbcatSourceId)
         */
        sourceId: string;
    };
    query?: never;
    url: '/api/v1/dbcat/sources/{sourceId}/stop';
};

export type DbcatStopSourceErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatStopSourceError = DbcatStopSourceErrors[keyof DbcatStopSourceErrors];

export type DbcatStopSourceResponses = {
    /**
     * 수집 중지함
     */
    200: DbcatSource;
};

export type DbcatStopSourceResponse = DbcatStopSourceResponses[keyof DbcatStopSourceResponses];

export type DictBaselinesGetLatestData = {
    body?: never;
    path?: never;
    query: {
        /**
         * 가져올 종류(1단계 종류 카드) — 없거나 모르는 값은 400 VALIDATION_FORMAT field kind
         */
        kind: DictBatchKind;
    };
    url: '/api/v1/dict-baselines/latest';
};

export type DictBaselinesGetLatestErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBaselinesGetLatestError = DictBaselinesGetLatestErrors[keyof DictBaselinesGetLatestErrors];

export type DictBaselinesGetLatestResponses = {
    /**
     * 가장 최근 기준본
     */
    200: DictBaseline;
    /**
     * 내가 내려받은 이 종류의 기준본이 없음
     */
    204: void;
};

export type DictBaselinesGetLatestResponse = DictBaselinesGetLatestResponses[keyof DictBaselinesGetLatestResponses];

export type DictBatchesListData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        kind?: DictBatchKind;
        who?: 'me' | 'all';
    };
    url: '/api/v1/dict-batches';
};

export type DictBatchesListErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesListError = DictBatchesListErrors[keyof DictBatchesListErrors];

export type DictBatchesListResponses = {
    /**
     * 업로드 묶음 쪽
     */
    200: DictBatchPage;
};

export type DictBatchesListResponse = DictBatchesListResponses[keyof DictBatchesListResponses];

export type DictBatchesUploadData = {
    body: DictBatchUpload;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/dict-batches';
};

export type DictBatchesUploadErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_FILE_TYPE · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_FILE_TOO_LARGE · VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesUploadError = DictBatchesUploadErrors[keyof DictBatchesUploadErrors];

export type DictBatchesUploadResponses = {
    /**
     * 묶음을 만들었고 검증하는 중
     */
    202: DictBatch;
};

export type DictBatchesUploadResponse = DictBatchesUploadResponses[keyof DictBatchesUploadResponses];

export type DictBatchesGetData = {
    body?: never;
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}';
};

export type DictBatchesGetErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesGetError = DictBatchesGetErrors[keyof DictBatchesGetErrors];

export type DictBatchesGetResponses = {
    /**
     * 묶음
     */
    200: DictBatchDetail;
};

export type DictBatchesGetResponse = DictBatchesGetResponses[keyof DictBatchesGetResponses];

export type DictBatchesMarkBasketData = {
    body: DictBatchBasket;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/basket';
};

export type DictBatchesMarkBasketErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesMarkBasketError = DictBatchesMarkBasketErrors[keyof DictBatchesMarkBasketErrors];

export type DictBatchesMarkBasketResponses = {
    /**
     * 기록함
     */
    200: DictBatch;
};

export type DictBatchesMarkBasketResponse = DictBatchesMarkBasketResponses[keyof DictBatchesMarkBasketResponses];

export type DictBatchesDiscardData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/discard';
};

export type DictBatchesDiscardErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesDiscardError = DictBatchesDiscardErrors[keyof DictBatchesDiscardErrors];

export type DictBatchesDiscardResponses = {
    /**
     * 취소함
     */
    200: DictBatch;
};

export type DictBatchesDiscardResponse = DictBatchesDiscardResponses[keyof DictBatchesDiscardResponses];

export type DictBatchesDownloadData = {
    body?: never;
    path: {
        id: string;
        variant: 'original' | 'fixed' | 'guide' | 'applied';
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/files/{variant}';
};

export type DictBatchesDownloadErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesDownloadError = DictBatchesDownloadErrors[keyof DictBatchesDownloadErrors];

export type DictBatchesDownloadResponses = {
    /**
     * 파일
     */
    200: Blob | File;
};

export type DictBatchesDownloadResponse = DictBatchesDownloadResponses[keyof DictBatchesDownloadResponses];

export type DictBatchesFixData = {
    body: DictBatchFixes;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/fixes';
};

export type DictBatchesFixErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesFixError = DictBatchesFixErrors[keyof DictBatchesFixErrors];

export type DictBatchesFixResponses = {
    /**
     * 다시 판정한 행
     */
    200: DictBatchFixResult;
};

export type DictBatchesFixResponse = DictBatchesFixResponses[keyof DictBatchesFixResponses];

export type DictBatchesUpdateMappingData = {
    body: DictBatchMapping;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/mapping';
};

export type DictBatchesUpdateMappingErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesUpdateMappingError = DictBatchesUpdateMappingErrors[keyof DictBatchesUpdateMappingErrors];

export type DictBatchesUpdateMappingResponses = {
    /**
     * 다시 읽는 중
     */
    202: DictBatch;
};

export type DictBatchesUpdateMappingResponse = DictBatchesUpdateMappingResponses[keyof DictBatchesUpdateMappingResponses];

export type DictBatchesGetPlanData = {
    body?: never;
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/plan';
};

export type DictBatchesGetPlanErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesGetPlanError = DictBatchesGetPlanErrors[keyof DictBatchesGetPlanErrors];

export type DictBatchesGetPlanResponses = {
    /**
     * 신청 계획
     */
    200: DictBatchPlan;
};

export type DictBatchesGetPlanResponse = DictBatchesGetPlanResponses[keyof DictBatchesGetPlanResponses];

export type DictBatchesRevalidateData = {
    body: DictBatchRevalidate;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/revalidate';
};

export type DictBatchesRevalidateErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesRevalidateError = DictBatchesRevalidateErrors[keyof DictBatchesRevalidateErrors];

export type DictBatchesRevalidateResponses = {
    /**
     * 검증하는 중
     */
    202: DictBatch;
};

export type DictBatchesRevalidateResponse = DictBatchesRevalidateResponses[keyof DictBatchesRevalidateResponses];

export type DictBatchesListRowsData = {
    body?: never;
    path: {
        id: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 쪽 응답의 nextCursor(마지막 순번 n). 첫 쪽은 비운다
         */
        cursor?: string;
        q?: string;
        st?: Array<DictRowState>;
    };
    url: '/api/v1/dict-batches/{id}/rows';
};

export type DictBatchesListRowsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesListRowsError = DictBatchesListRowsErrors[keyof DictBatchesListRowsErrors];

export type DictBatchesListRowsResponses = {
    /**
     * 행 쪽
     */
    200: DictBatchRowPage;
};

export type DictBatchesListRowsResponse = DictBatchesListRowsResponses[keyof DictBatchesListRowsResponses];

export type DictBatchesSubmitData = {
    body: DictBatchSubmit;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/submit';
};

export type DictBatchesSubmitErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · DICT_BATCH_CHANGED
     */
    409: DictBatchSubmitConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesSubmitError = DictBatchesSubmitErrors[keyof DictBatchesSubmitErrors];

export type DictBatchesSubmitResponses = {
    /**
     * 신청함
     */
    201: DictBatchSubmitResult;
};

export type DictBatchesSubmitResponse = DictBatchesSubmitResponses[keyof DictBatchesSubmitResponses];

export type DictBatchesVerifyData = {
    body?: never;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        id: string;
    };
    query?: never;
    url: '/api/v1/dict-batches/{id}/verify';
};

export type DictBatchesVerifyErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictBatchesVerifyError = DictBatchesVerifyErrors[keyof DictBatchesVerifyErrors];

export type DictBatchesVerifyResponses = {
    /**
     * 견준 결과
     */
    200: DictBatchVerifyResult;
};

export type DictBatchesVerifyResponse = DictBatchesVerifyResponses[keyof DictBatchesVerifyResponses];

export type DictExportsCreateData = {
    body: DictExportRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/dict-exports';
};

export type DictExportsCreateErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictExportsCreateError = DictExportsCreateErrors[keyof DictExportsCreateErrors];

export type DictExportsCreateResponses = {
    /**
     * 편집용 엑셀
     */
    200: Blob | File;
};

export type DictExportsCreateResponse = DictExportsCreateResponses[keyof DictExportsCreateResponses];

export type DictReadinessGetData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/dict-readiness';
};

export type DictReadinessGetErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictReadinessGetError = DictReadinessGetErrors[keyof DictReadinessGetErrors];

export type DictReadinessGetResponses = {
    /**
     * 사전 준비도
     */
    200: DictReadiness;
};

export type DictReadinessGetResponse = DictReadinessGetResponses[keyof DictReadinessGetResponses];

export type DictionaryListChangesData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 쪽(1부터) — (page − 1) × limit + limit ≤ 10,000
         */
        page?: number;
        /**
         * 공표 차수 — 그 공표 행이 있는 쪽을 준다(page 대신). 응답 focus에 그 차수의 정보
         */
        pub?: number;
        /**
         * 기간 — 최근 7일 · 최근 30일(기본) · 직전 공표 이후 · 전체 기간. N일 = 한국 날짜로 N일 전 0시부터(@neodb/rules dictChangeSince)
         */
        per?: '7' | '30' | 'pub' | 'all';
        /**
         * 변경 종류 칩 — 전체 · 추가 · 변경 · 사용 중지 · 공표(삭제는 전체에만 — 목업 칩과 같음)
         */
        act?: 'all' | 'add' | 'change' | 'retire' | 'publish';
        /**
         * 검색어(100자까지) — 목록 표준 L-2(목업 listMatch, TP2201b-03): NFC · 전각 영숫자 · 전각 공백 → 반각 · 소문자 · 연속 공백 하나로 맞춘 뒤 공백으로 나눈 낱말마다 한 칸 안에서 부분 일치(칸의 공백을 지운 값도), 모든 낱말 AND. 낱말이 둘 이상이면 붙여 쓴 낱말(‘고객 번호’ → 고객번호)이 한 칸에 맞아도 일치. 칸 = 표시 이름(반영 뒤 — 이름이 바뀐 행은 새 이름) · 신청 때 이름 · 영문약어 · 항목 ID · 신청번호 · 처리자 ID · 처리자 이름. % _ 는 글자 그대로
         */
        q?: string;
    };
    url: '/api/v1/dictionary/changes';
};

export type DictionaryListChangesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryListChangesError = DictionaryListChangesErrors[keyof DictionaryListChangesErrors];

export type DictionaryListChangesResponses = {
    /**
     * 변경 내역 한 쪽
     */
    200: DictChangePage;
};

export type DictionaryListChangesResponse = DictionaryListChangesResponses[keyof DictionaryListChangesResponses];

export type DictionaryCompareChangesData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 뒤 시점(없으면 now)
         */
        b?: string;
        /**
         * 앞 시점(없으면 현재 제정 차수 공표 시각, 없으면 start)
         */
        a?: string;
    };
    url: '/api/v1/dictionary/changes/compare';
};

export type DictionaryCompareChangesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryCompareChangesError = DictionaryCompareChangesErrors[keyof DictionaryCompareChangesErrors];

export type DictionaryCompareChangesResponses = {
    /**
     * 비교 결과
     */
    200: DictCompareResult;
};

export type DictionaryCompareChangesResponse = DictionaryCompareChangesResponses[keyof DictionaryCompareChangesResponses];

export type DictionaryDownloadCompareData = {
    body: DictCompareDownload;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/dictionary/changes/compare/download';
};

export type DictionaryDownloadCompareErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DictionaryDownloadCompareError = DictionaryDownloadCompareErrors[keyof DictionaryDownloadCompareErrors];

export type DictionaryDownloadCompareResponses = {
    /**
     * CSV 파일
     */
    200: string;
};

export type DictionaryDownloadCompareResponse = DictionaryDownloadCompareResponses[keyof DictionaryDownloadCompareResponses];

export type DictionaryExportChangesData = {
    body?: never;
    path?: never;
    query?: {
        per?: '7' | '30' | 'pub' | 'all';
        act?: 'all' | 'add' | 'change' | 'retire' | 'publish';
        q?: string;
    };
    url: '/api/v1/dictionary/changes/export';
};

export type DictionaryExportChangesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DictionaryExportChangesError = DictionaryExportChangesErrors[keyof DictionaryExportChangesErrors];

export type DictionaryExportChangesResponses = {
    /**
     * 성공
     */
    200: string;
};

export type DictionaryExportChangesResponse = DictionaryExportChangesResponses[keyof DictionaryExportChangesResponses];

export type DictionaryCheckItemsData = {
    body: DictCheckRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/dictionary/check';
};

export type DictionaryCheckItemsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryCheckItemsError = DictionaryCheckItemsErrors[keyof DictionaryCheckItemsErrors];

export type DictionaryCheckItemsResponses = {
    /**
     * 항목마다 검사 결과(요청 순서 그대로)
     */
    200: DictCheckResult;
};

export type DictionaryCheckItemsResponse = DictionaryCheckItemsResponses[keyof DictionaryCheckItemsResponses];

export type DictionaryGetCheckContextData = {
    body?: never;
    headers?: {
        /**
         * 직전 응답의 ETag — 같으면 304(본문 없음)
         */
        'If-None-Match'?: string;
    };
    path?: never;
    query?: {
        /**
         * 시스템 코드 — 전용 데이터 타입 · 코드 적용 범위(sysName) 판정용. 없으면 공통 타입만 · sysName 빈 객체. 계정의 범위 밖이거나 없는 시스템이면 403 FORBIDDEN_SCOPE
         */
        system?: string;
    };
    url: '/api/v1/dictionary/check-context';
};

export type DictionaryGetCheckContextErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryGetCheckContextError = DictionaryGetCheckContextErrors[keyof DictionaryGetCheckContextErrors];

export type DictionaryGetCheckContextResponses = {
    /**
     * 검사 문맥
     */
    200: DictCheckContext;
};

export type DictionaryGetCheckContextResponse = DictionaryGetCheckContextResponses[keyof DictionaryGetCheckContextResponses];

export type DictionaryListCodeGroupsData = {
    body?: never;
    path?: never;
    query: {
        /**
         * 코드명 · 영문 코드명 찾기
         */
        q?: string;
        /**
         * 컬럼에 연결한 용어 id — 있으면 domain 대신 그 용어의 지금 도메인으로 고르고, 그 용어에 연결된 코드를 앞에 둔다
         */
        term?: string;
        /**
         * 컬럼의 도메인 — 도메인 id 또는 이름(속성 dom 칸 그대로)
         */
        domain?: string;
        /**
         * 모델의 시스템 코드
         */
        system: string;
    };
    url: '/api/v1/dictionary/code-groups';
};

export type DictionaryListCodeGroupsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryListCodeGroupsError = DictionaryListCodeGroupsErrors[keyof DictionaryListCodeGroupsErrors];

export type DictionaryListCodeGroupsResponses = {
    /**
     * 후보
     */
    200: CodeGroupList;
};

export type DictionaryListCodeGroupsResponse = DictionaryListCodeGroupsResponses[keyof DictionaryListCodeGroupsResponses];

export type DictionaryListCommonEditionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/dictionary/common-editions';
};

export type DictionaryListCommonEditionsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryListCommonEditionsError = DictionaryListCommonEditionsErrors[keyof DictionaryListCommonEditionsErrors];

export type DictionaryListCommonEditionsResponses = {
    /**
     * 공통표준 판 목록
     */
    200: CommonEditionList;
};

export type DictionaryListCommonEditionsResponse = DictionaryListCommonEditionsResponses[keyof DictionaryListCommonEditionsResponses];

export type DictionaryListPurgedData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/dictionary/purge-log';
};

export type DictionaryListPurgedErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryListPurgedError = DictionaryListPurgedErrors[keyof DictionaryListPurgedErrors];

export type DictionaryListPurgedResponses = {
    /**
     * 성공
     */
    200: PurgeLogPage;
};

export type DictionaryListPurgedResponse = DictionaryListPurgedResponses[keyof DictionaryListPurgedResponses];

export type DictionarySearchItemsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 앞 쪽 응답의 nextCursor(키셋 — 정렬 키 이름 · 종류 · id). 첫 쪽은 비운다. 빈 검색에서만 쓴다(검색어와 함께 주면 400 VALIDATION_FORMAT field cursor — D-032)
         */
        cursor?: string;
        /**
         * 쪽 크기(밖이면 VALIDATION_FORMAT field limit)
         */
        limit?: number;
        /**
         * 쪽(1부터) — (page − 1) × limit + limit ≤ 10,000. 넘으면 VALIDATION_FORMAT field page(cursor로 넘긴다)
         */
        page?: number;
        /**
         * 원문 칩(T-P4-001 · F-1262, BH-std-common-007 — 목업 f-part) — p = 원문이 코드값 일부만 싣는 코드(dict.codes.partial) · f = 전부 싣는 코드. 빈 값은 생략과 같다(전체). 그 밖의 값은 400 VALIDATION_FORMAT field part. kind=code · src=common 검색에만 — 다른 조합에 값을 주면 400 VALIDATION_FORMAT field part(@neodb/rules parseCommonCodeFilters)
         */
        part?: 'p' | 'f';
        /**
         * 소관기관(T-P4-001 · F-1262, BH-std-common-006 — 목업 std-common.html f-org) — 그 기관 코드만(dict.codes.org_name과 같음, 앞뒤 공백을 지우고 NFC). ‘-’ = 소관기관 표기 없는 코드만(목업 ‘(소관기관 표기 없음)’). 빈 값은 생략과 같다(전체). 100자를 넘으면 400 VALIDATION_FORMAT field org. kind=code · src=common 검색에만 — 다른 조합에 값을 주면 400 VALIDATION_FORMAT field org(@neodb/rules parseCommonCodeFilters)
         */
        org?: string;
        /**
         * 정렬 — rank(기본) = 검색 순위(검색어가 없으면 이름 · 종류 · id 순) · recent = 최근 변경 순(updatedAt 내림차순 · id — 목업 빈 검색 ‘최근 변경’ 8건, BH-dictionary-031 · 032: 화면은 sort=recent&src=org&limit=8). recent는 cursor를 쓰지 않는다(page로 — cursor와 함께면 VALIDATION_FORMAT field cursor). 모르는 값 = VALIDATION_FORMAT field sort
         */
        sort?: 'rank' | 'recent';
        /**
         * 원본 폐기 항목 포함(목업 fdisc) — 1 = 포함, 0 · 생략 = 뺀다. 그 밖의 값 = VALIDATION_FORMAT field disc
         */
        disc?: '0' | '1';
        /**
         * 도메인 연결(용어만 남는다 — 목업 fdom) — y = 용어의 도메인이 사전에 있음 · n = 없음. 비우면 전체. 그 밖의 값 = VALIDATION_FORMAT field fdom
         */
        fdom?: 'y' | 'n';
        /**
         * 길이 범위 ‘하한-상한’(양끝 포함 — 목업 0-10 · 11-100 · 101-99999). 도메인 길이(용어 · 코드는 그 도메인의 길이) 기준, 길이 없는 항목은 빠진다. 하한 > 상한 · 꼴이 틀리면 VALIDATION_FORMAT field flen
         */
        flen?: string;
        /**
         * 변경일 — 최근 7 · 30일 안에 바뀐 항목(updatedAt — 한국 날짜로 n일 전 0시부터, @neodb/rules dictChangeSince와 같은 셈). 비우면 전체. 그 밖의 값 = VALIDATION_FORMAT field since
         */
        since?: '7' | '30';
        /**
         * 제정 차수(목업 fcha · chaN, F-819 · BH-dictionary-219) — 제정차수 원문(enactRound) 앞의 숫자가 n인 항목(@neodb/rules enactRoundNo — 숫자가 없는 항목은 빠진다). 1 이상 정수가 아니면(빈 값 포함) VALIDATION_FORMAT field fcha
         */
        fcha?: number;
        /**
         * 적용 범위(목업 fscope · scopeOk, @neodb/rules scopeFilterMatches) — 시스템 코드 = 그 시스템 전용 + 기관 공통, only-sys = 시스템 전용만. 비우면 전체. 꼴이 틀리면 VALIDATION_FORMAT field fscope
         */
        fscope?: string;
        /**
         * 도메인 그룹 id(dict.domain_groups.id — 목업 dg) — 그 그룹의 도메인 · 그 도메인을 쓰는 용어 · 코드. 비우면 전체. 꼴이 틀리면 VALIDATION_FORMAT field dg
         */
        dg?: string;
        /**
         * 상태 칩(목업 dictionary.html f-pop data-st · F-305, @neodb/rules parseSearchConditions) — pending = 신청 중(진행 중 신청이 걸린 항목 — 검색 항목 pending) · mine = 내 신청 중(pendingMine) · needFix = 보완 필요(내 신청 중 반려 표시가 걸린 항목) · retired = 사용 중지(status retired) · unused = 안 씀(유효인데 모델에서 쓰지 않음 — use 0). 비우면 전체. 모르는 값 = VALIDATION_FORMAT field st
         */
        st?: 'pending' | 'mine' | 'needFix' | 'retired' | 'unused';
        /**
         * 일치 방식(D-085) — auto(기본) = 붙여 쓴 검색어 2글자 이하 앞부분 · 3글자 이상 부분 일치(목업 dictionary.html isShort, 사전 화면). contains = 길이와 상관없이 이름 · 영문약어(대문자로 비교) 포함 일치만 — 초성 · 영문 · 설명 · 이음동의어 · 금칙어(search_extra)는 보지 않고 금칙어 순위(0)도 없다(목업 model.html 217 사전 탭). name = 길이와 상관없이 이름 포함 일치만(약어 · 초성 · search_extra 없음, 순위 이름 정확 → 앞부분 → 포함 — 목업 model.html 1659 속성 이름 자동완성 · 1660 비슷한 용어, TPG6F24-02). 모르는 값 = VALIDATION_FORMAT field match. 빈 값(match=)은 생략과 다르다 — VALIDATION_FORMAT field match(F-766, 생략만 기본값 auto · @neodb/rules parseSearchFilters) list(T-P4-001 · F-1262 — 공통 행정표준코드 목록 std-common.html) = 목록 표준 L-2 ‘name’ 갈래(목업 app.js listMatch · @neodb/rules listMatchName) — 칸 = 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어, 단어마다 한 칸 안에서(초성만이면 칸의 초성 · 한 단어 2글자 이하면 코드명 · 영문 앞부분 · 그 밖은 포함 — 칸의 띄어쓰기 무시), 여러 단어 AND(붙여 쓴 검색어로도 맞음), 금칙어 순위 없음. 서버 계획은 목록 전체(planSearch mode all · 검색어는 계획의 list.q에 남음)를 읽고, **칸별 일치를 총건수 계산 · 쪽 나누기 전에** 건다(TP4001-01 — 거르지 않은 전체 목록 · 건수를 돌려주면 안 된다. BE T-P4-002의 구현 조건: total · items · page는 모두 거른 뒤의 값) — 총건수 상한 없음(total 정확 · totalCapped false · mode all · nextCursor null, 쪽은 page). 서버가 이 거르기를 구현하기 전에는 받지 않는다 — @neodb/rules parseSearchFilters는 두 번째 인자 { list: true }로 켜야 list를 통과시키고, 켜지 않으면 400 VALIDATION_FORMAT field match. kind=code · src=common이 아니면 400 VALIDATION_FORMAT field match(@neodb/rules parseSearchFilters).
         */
        match?: 'auto' | 'contains' | 'name' | 'list';
        /**
         * 출처 필터 — 공통 · 기관(모르는 값 = VALIDATION_FORMAT field src)
         */
        src?: 'all' | 'common' | 'org';
        /**
         * 종류 필터(모르는 값 = VALIDATION_FORMAT field kind)
         */
        kind?: 'all' | 'word' | 'domain' | 'term' | 'entity-term' | 'code';
        /**
         * 검색어 — 앞뒤 공백을 지우고 NFC로 맞춘 뒤 100자까지(넘으면 VALIDATION_FORMAT field q). 비우면 전체. 찾는 열(@neodb/rules planSearch · SEARCH_COLUMNS_RULE, 목업 dictionary.html match1 · match): 이름 · 영문약어(대문자로 비교) · 초성(초성만 입력했을 때) — 색인 3열, 그리고 3글자 이상일 때만 영문명 · 설명 · 이음동의어 · 금칙어(DB 생성 열 search_extra 하나 — 공백을 지워 이은 값, trigram 색인, D-030). 2글자 이하는 이름 · 영문약어 앞부분 일치만(초성 2자는 초성 앞부분 일치). 여러 단어(공백으로 나눔, 앞 5단어까지 — 넘는 단어는 버림(F-302, 화면은 ‘앞 5단어로 찾았습니다’ 안내)) = 붙여 쓴 검색어(‘고객 번호’ → 고객번호)로 맞거나, 단어마다 모두 맞아야 함(AND — 단어 하나는 한 열 안에서). 단어마다 비교는 3글자 이상 단어가 하나라도 있으면 모든 단어를 부분 일치, 모두 2글자 이하면 단어마다 앞부분 일치. 이름 · 약어 · 영문 · 설명 · 이음동의어 · 금칙어 부분 일치는 대소문자를 가리지 않는다.
         */
        q?: string;
    };
    url: '/api/v1/dictionary/search';
};

export type DictionarySearchItemsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionarySearchItemsError = DictionarySearchItemsErrors[keyof DictionarySearchItemsErrors];

export type DictionarySearchItemsResponses = {
    /**
     * 검색 결과 한 쪽
     */
    200: DictSearchPage;
};

export type DictionarySearchItemsResponse = DictionarySearchItemsResponses[keyof DictionarySearchItemsResponses];

export type DictionaryGetItemData = {
    body?: never;
    path: {
        /**
         * 항목 종류
         */
        kind: 'word' | 'domain' | 'term' | 'entity-term' | 'code';
        /**
         * 항목 id(공통표준 = W-C0001 · T-C00001 · D-C001 · C-S001)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/dictionary/{kind}/{id}';
};

export type DictionaryGetItemErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryGetItemError = DictionaryGetItemErrors[keyof DictionaryGetItemErrors];

export type DictionaryGetItemResponses = {
    /**
     * 항목 상세
     */
    200: DictItemDetail;
};

export type DictionaryGetItemResponse = DictionaryGetItemResponses[keyof DictionaryGetItemResponses];

export type DictionaryCheckPurgeData = {
    body?: never;
    path: {
        kind: DictKind;
        id: string;
    };
    query?: never;
    url: '/api/v1/dictionary/{kind}/{id}/purge';
};

export type DictionaryCheckPurgeErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryCheckPurgeError = DictionaryCheckPurgeErrors[keyof DictionaryCheckPurgeErrors];

export type DictionaryCheckPurgeResponses = {
    /**
     * 성공
     */
    200: PurgeCheck;
};

export type DictionaryCheckPurgeResponse = DictionaryCheckPurgeResponses[keyof DictionaryCheckPurgeResponses];

export type DictionaryPurgeData = {
    body: PurgeRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        kind: DictKind;
        id: string;
    };
    query?: never;
    url: '/api/v1/dictionary/{kind}/{id}/purge';
};

export type DictionaryPurgeErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: PurgeConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DictionaryPurgeError = DictionaryPurgeErrors[keyof DictionaryPurgeErrors];

export type DictionaryPurgeResponses = {
    /**
     * 성공
     */
    200: PurgeLogEntry;
};

export type DictionaryPurgeResponse = DictionaryPurgeResponses[keyof DictionaryPurgeResponses];

export type DictionaryRediagnoseData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        kind: DictKind;
        id: string;
    };
    query?: never;
    url: '/api/v1/dictionary/{kind}/{id}/rediagnose';
};

export type DictionaryRediagnoseErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ActorConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryRediagnoseError = DictionaryRediagnoseErrors[keyof DictionaryRediagnoseErrors];

export type DictionaryRediagnoseResponses = {
    /**
     * 성공
     */
    200: DictRelated;
};

export type DictionaryRediagnoseResponse = DictionaryRediagnoseResponses[keyof DictionaryRediagnoseResponses];

export type DictionaryGetRelatedData = {
    body?: never;
    path: {
        kind: DictKind;
        id: string;
    };
    query?: never;
    url: '/api/v1/dictionary/{kind}/{id}/related';
};

export type DictionaryGetRelatedErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DictionaryGetRelatedError = DictionaryGetRelatedErrors[keyof DictionaryGetRelatedErrors];

export type DictionaryGetRelatedResponses = {
    /**
     * 성공
     */
    200: DictRelated;
};

export type DictionaryGetRelatedResponse = DictionaryGetRelatedResponses[keyof DictionaryGetRelatedResponses];

export type DictionaryExportVersionData = {
    body?: never;
    path: {
        kind: DictKind;
        id: string;
        /**
         * 항목 버전(이력의 V 번호)
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/dictionary/{kind}/{id}/versions/{ver}/xlsx';
};

export type DictionaryExportVersionErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DictionaryExportVersionError = DictionaryExportVersionErrors[keyof DictionaryExportVersionErrors];

export type DictionaryExportVersionResponses = {
    /**
     * 성공
     */
    200: Blob | File;
};

export type DictionaryExportVersionResponse = DictionaryExportVersionResponses[keyof DictionaryExportVersionResponses];

export type DomainClassesGetData = {
    body?: never;
    path: {
        /**
         * 분류 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/domain-classes/{id}';
};

export type DomainClassesGetErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DomainClassesGetError = DomainClassesGetErrors[keyof DomainClassesGetErrors];

export type DomainClassesGetResponses = {
    /**
     * 성공
     */
    200: DomainClassDetail;
};

export type DomainClassesGetResponse = DomainClassesGetResponses[keyof DomainClassesGetResponses];

export type DomainGroupsListData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/domain-groups';
};

export type DomainGroupsListErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DomainGroupsListError = DomainGroupsListErrors[keyof DomainGroupsListErrors];

export type DomainGroupsListResponses = {
    /**
     * 성공
     */
    200: DomainGroupList;
};

export type DomainGroupsListResponse = DomainGroupsListResponses[keyof DomainGroupsListResponses];

export type DomainGroupsCreateData = {
    body: DomainGroupRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/domain-groups';
};

export type DomainGroupsCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: DomainGroupCreateConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DomainGroupsCreateError = DomainGroupsCreateErrors[keyof DomainGroupsCreateErrors];

export type DomainGroupsCreateResponses = {
    /**
     * 성공
     */
    201: DomainGroup;
};

export type DomainGroupsCreateResponse = DomainGroupsCreateResponses[keyof DomainGroupsCreateResponses];

export type DomainGroupsGetData = {
    body?: never;
    path: {
        /**
         * 그룹 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/domain-groups/{id}';
};

export type DomainGroupsGetErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DomainGroupsGetError = DomainGroupsGetErrors[keyof DomainGroupsGetErrors];

export type DomainGroupsGetResponses = {
    /**
     * 성공
     */
    200: DomainGroupDetail;
};

export type DomainGroupsGetResponse = DomainGroupsGetResponses[keyof DomainGroupsGetResponses];

export type DomainGroupsUpdateData = {
    body: DomainGroupRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 그룹 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/domain-groups/{id}';
};

export type DomainGroupsUpdateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: DomainGroupConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DomainGroupsUpdateError = DomainGroupsUpdateErrors[keyof DomainGroupsUpdateErrors];

export type DomainGroupsUpdateResponses = {
    /**
     * 성공
     */
    200: DomainGroup;
};

export type DomainGroupsUpdateResponse = DomainGroupsUpdateResponses[keyof DomainGroupsUpdateResponses];

export type DomainGroupsSetStatusData = {
    body: DomainGroupStatusRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 그룹 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/domain-groups/{id}/status';
};

export type DomainGroupsSetStatusErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: DomainGroupConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DomainGroupsSetStatusError = DomainGroupsSetStatusErrors[keyof DomainGroupsSetStatusErrors];

export type DomainGroupsSetStatusResponses = {
    /**
     * 성공
     */
    200: DomainGroup;
};

export type DomainGroupsSetStatusResponse = DomainGroupsSetStatusResponses[keyof DomainGroupsSetStatusResponses];

export type EventsSubscribeData = {
    body?: never;
    headers?: {
        /**
         * EventSource가 다시 붙을 때 스스로 보낸다 — 마지막으로 받은 알림 id. 모양이 틀리면 없는 것으로 본다
         */
        'Last-Event-ID'?: string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/events';
};

export type EventsSubscribeErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type EventsSubscribeError = EventsSubscribeErrors[keyof EventsSubscribeErrors];

export type EventsSubscribeResponses = {
    /**
     * x-sse 이벤트
     */
    200: string;
};

export type EventsSubscribeResponse = EventsSubscribeResponses[keyof EventsSubscribeResponses];

export type ExportsGetData = {
    body?: never;
    path: {
        /**
         * outputs.exports.id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/exports/{id}';
};

export type ExportsGetErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ExportsGetError = ExportsGetErrors[keyof ExportsGetErrors];

export type ExportsGetResponses = {
    /**
     * 성공
     */
    200: Export;
};

export type ExportsGetResponse = ExportsGetResponses[keyof ExportsGetResponses];

export type ExportsDownloadFileData = {
    body?: never;
    path: {
        /**
         * outputs.exports.id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/exports/{id}/file';
};

export type ExportsDownloadFileErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ExportsDownloadFileError = ExportsDownloadFileErrors[keyof ExportsDownloadFileErrors];

export type ExportsDownloadFileResponses = {
    /**
     * 파일
     */
    200: string;
};

export type ExportsDownloadFileResponse = ExportsDownloadFileResponses[keyof ExportsDownloadFileResponses];

export type ExportsRenderInputData = {
    body?: never;
    headers: {
        /**
         * 일회 렌더 토큰 <exportId>.<nonce>.<exp>.<서명>(@neodb/domain ERD_RENDER_TOKEN_HEADER · parseErdRenderToken — F-1054). 빠지면 401 detail.reason missing. 쿼리 rt로 보내면 400 detail.reason tokenInQuery
         */
        'X-NeoDB-Render-Token': string;
    };
    path: {
        /**
         * outputs.exports.id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/exports/{id}/render-input';
};

export type ExportsRenderInputErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED
     */
    401: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ExportsRenderInputError = ExportsRenderInputErrors[keyof ExportsRenderInputErrors];

export type ExportsRenderInputResponses = {
    /**
     * 성공 — 렌더 입력(토큰은 이것으로 소비됨)
     */
    200: ErdRenderInput;
};

export type ExportsRenderInputResponse = ExportsRenderInputResponses[keyof ExportsRenderInputResponses];

export type HomeGetSummaryData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/home/summary';
};

export type HomeGetSummaryErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type HomeGetSummaryError = HomeGetSummaryErrors[keyof HomeGetSummaryErrors];

export type HomeGetSummaryResponses = {
    /**
     * 홈 집계
     */
    200: HomeSummary;
};

export type HomeGetSummaryResponse = HomeGetSummaryResponses[keyof HomeGetSummaryResponses];

export type JudgeProjectionRebuildData = {
    body?: JudgeRebuildRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/judge-projection/rebuild';
};

export type JudgeProjectionRebuildErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type JudgeProjectionRebuildError = JudgeProjectionRebuildErrors[keyof JudgeProjectionRebuildErrors];

export type JudgeProjectionRebuildResponses = {
    /**
     * 접수됨 — 처리는 502
     */
    202: JudgeRebuildAccepted;
};

export type JudgeProjectionRebuildResponse = JudgeProjectionRebuildResponses[keyof JudgeProjectionRebuildResponses];

export type IamGetMyAccountData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/account';
};

export type IamGetMyAccountErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetMyAccountError = IamGetMyAccountErrors[keyof IamGetMyAccountErrors];

export type IamGetMyAccountResponses = {
    /**
     * 내 계정
     */
    200: MyAccount;
};

export type IamGetMyAccountResponse = IamGetMyAccountResponses[keyof IamGetMyAccountResponses];

export type OrgListMyAdminRequestsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/admin-requests';
};

export type OrgListMyAdminRequestsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgListMyAdminRequestsError = OrgListMyAdminRequestsErrors[keyof OrgListMyAdminRequestsErrors];

export type OrgListMyAdminRequestsResponses = {
    /**
     * 내 요청
     */
    200: AdminRequestList;
};

export type OrgListMyAdminRequestsResponse = OrgListMyAdminRequestsResponses[keyof OrgListMyAdminRequestsResponses];

export type IamGetMyDelegationData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/delegation';
};

export type IamGetMyDelegationErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetMyDelegationError = IamGetMyDelegationErrors[keyof IamGetMyDelegationErrors];

export type IamGetMyDelegationResponses = {
    /**
     * 위임 상태
     */
    200: MyDelegationState;
};

export type IamGetMyDelegationResponse = IamGetMyDelegationResponses[keyof IamGetMyDelegationResponses];

export type IamSetMyDelegationData = {
    body: DelegationBody;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/me/delegation';
};

export type IamSetMyDelegationErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamSetMyDelegationError = IamSetMyDelegationErrors[keyof IamSetMyDelegationErrors];

export type IamSetMyDelegationResponses = {
    /**
     * 저장함
     */
    200: MyDelegationState;
};

export type IamSetMyDelegationResponse = IamSetMyDelegationResponses[keyof IamSetMyDelegationResponses];

export type IamEndMyDelegationData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query: {
        /**
         * 화면에 보인 내 위임 id(iamGetMyDelegation current.id) — If-Match(rev)와 함께 본다
         */
        delegationId: string;
    };
    url: '/api/v1/me/delegation/end';
};

export type IamEndMyDelegationErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamEndMyDelegationError = IamEndMyDelegationErrors[keyof IamEndMyDelegationErrors];

export type IamEndMyDelegationResponses = {
    /**
     * 끝냄
     */
    200: MyDelegationState;
};

export type IamEndMyDelegationResponse = IamEndMyDelegationResponses[keyof IamEndMyDelegationResponses];

export type IamGetMyLoginsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/logins';
};

export type IamGetMyLoginsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetMyLoginsError = IamGetMyLoginsErrors[keyof IamGetMyLoginsErrors];

export type IamGetMyLoginsResponses = {
    /**
     * 최근 로그인
     */
    200: MyLogins;
};

export type IamGetMyLoginsResponse = IamGetMyLoginsResponses[keyof IamGetMyLoginsResponses];

export type IamGetMyPermissionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/permissions';
};

export type IamGetMyPermissionsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetMyPermissionsError = IamGetMyPermissionsErrors[keyof IamGetMyPermissionsErrors];

export type IamGetMyPermissionsResponses = {
    /**
     * 권한표
     */
    200: MyPermTable;
};

export type IamGetMyPermissionsResponse = IamGetMyPermissionsResponses[keyof IamGetMyPermissionsResponses];

export type IamGetMyProfileData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/profile';
};

export type IamGetMyProfileErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetMyProfileError = IamGetMyProfileErrors[keyof IamGetMyProfileErrors];

export type IamGetMyProfileResponses = {
    /**
     * 내 연락처 · 표시 이름
     */
    200: MyProfile;
};

export type IamGetMyProfileResponse = IamGetMyProfileResponses[keyof IamGetMyProfileResponses];

export type IamSetMyProfileData = {
    body: MyProfileBody;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/me/profile';
};

export type IamSetMyProfileErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamSetMyProfileError = IamSetMyProfileErrors[keyof IamSetMyProfileErrors];

export type IamSetMyProfileResponses = {
    /**
     * 저장함
     */
    200: MyProfile;
};

export type IamSetMyProfileResponse = IamSetMyProfileResponses[keyof IamSetMyProfileResponses];

export type OrgGetMyProfileRequestData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/profile-request';
};

export type OrgGetMyProfileRequestErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetMyProfileRequestError = OrgGetMyProfileRequestErrors[keyof OrgGetMyProfileRequestErrors];

export type OrgGetMyProfileRequestResponses = {
    /**
     * 대기 중 요청
     */
    200: AdminRequest;
    /**
     * 대기 중인 요청 없음
     */
    204: void;
};

export type OrgGetMyProfileRequestResponse = OrgGetMyProfileRequestResponses[keyof OrgGetMyProfileRequestResponses];

export type OrgCreateMyProfileRequestData = {
    body: ProfileRequestBody;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/me/profile-request';
};

export type OrgCreateMyProfileRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgCreateMyProfileRequestError = OrgCreateMyProfileRequestErrors[keyof OrgCreateMyProfileRequestErrors];

export type OrgCreateMyProfileRequestResponses = {
    /**
     * 요청함
     */
    201: ProfileRequestResult;
};

export type OrgCreateMyProfileRequestResponse = OrgCreateMyProfileRequestResponses[keyof OrgCreateMyProfileRequestResponses];

export type OrgWithdrawMyProfileRequestData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query: {
        /**
         * 화면에 보인 내 이름 · 부서 수정 요청 id(orgGetMyProfileRequest의 id) — If-Match(rev)와 함께 본다(F11-05)
         */
        requestId: string;
    };
    url: '/api/v1/me/profile-request/withdraw';
};

export type OrgWithdrawMyProfileRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgWithdrawMyProfileRequestError = OrgWithdrawMyProfileRequestErrors[keyof OrgWithdrawMyProfileRequestErrors];

export type OrgWithdrawMyProfileRequestResponses = {
    /**
     * 취소함
     */
    200: AdminRequest;
};

export type OrgWithdrawMyProfileRequestResponse = OrgWithdrawMyProfileRequestResponses[keyof OrgWithdrawMyProfileRequestResponses];

export type IamCheckMyMailData = {
    body?: never;
    path?: never;
    query: {
        /**
         * 검사할 이메일
         */
        mail: string;
    };
    url: '/api/v1/me/profile/mail-check';
};

export type IamCheckMyMailErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamCheckMyMailError = IamCheckMyMailErrors[keyof IamCheckMyMailErrors];

export type IamCheckMyMailResponses = {
    /**
     * 검사 결과
     */
    200: MailCheck;
};

export type IamCheckMyMailResponse = IamCheckMyMailResponses[keyof IamCheckMyMailResponses];

export type OrgGetMyRoleRequestData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/role-request';
};

export type OrgGetMyRoleRequestErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetMyRoleRequestError = OrgGetMyRoleRequestErrors[keyof OrgGetMyRoleRequestErrors];

export type OrgGetMyRoleRequestResponses = {
    /**
     * 요청 상태
     */
    200: MyRoleRequest;
};

export type OrgGetMyRoleRequestResponse = OrgGetMyRoleRequestResponses[keyof OrgGetMyRoleRequestResponses];

export type OrgCreateMyRoleRequestData = {
    body: RoleChangeRequestBody;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/me/role-request';
};

export type OrgCreateMyRoleRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgCreateMyRoleRequestError = OrgCreateMyRoleRequestErrors[keyof OrgCreateMyRoleRequestErrors];

export type OrgCreateMyRoleRequestResponses = {
    /**
     * 요청함
     */
    201: ProfileRequestResult;
};

export type OrgCreateMyRoleRequestResponse = OrgCreateMyRoleRequestResponses[keyof OrgCreateMyRoleRequestResponses];

export type OrgWithdrawMyRoleRequestData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query: {
        /**
         * 화면에 보인 내 역할 · 시스템 변경 요청 id(orgGetMyRoleRequest pending.id) — If-Match(rev)와 함께 본다(rules profileWithdrawCheck와 같은 판정)
         */
        requestId: string;
    };
    url: '/api/v1/me/role-request/withdraw';
};

export type OrgWithdrawMyRoleRequestErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgWithdrawMyRoleRequestError = OrgWithdrawMyRoleRequestErrors[keyof OrgWithdrawMyRoleRequestErrors];

export type OrgWithdrawMyRoleRequestResponses = {
    /**
     * 취소함
     */
    200: AdminRequest;
};

export type OrgWithdrawMyRoleRequestResponse = OrgWithdrawMyRoleRequestResponses[keyof OrgWithdrawMyRoleRequestResponses];

export type IamGetMySessionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/me/sessions';
};

export type IamGetMySessionsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetMySessionsError = IamGetMySessionsErrors[keyof IamGetMySessionsErrors];

export type IamGetMySessionsResponses = {
    /**
     * 내 세션 목록
     */
    200: MySessions;
};

export type IamGetMySessionsResponse = IamGetMySessionsResponses[keyof IamGetMySessionsResponses];

export type IamEndMySessionData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query: {
        /**
         * 끝낼 내 세션(iamGetMySessions items[].id)
         */
        sessionId: string;
    };
    url: '/api/v1/me/sessions/end';
};

export type IamEndMySessionErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamEndMySessionError = IamEndMySessionErrors[keyof IamEndMySessionErrors];

export type IamEndMySessionResponses = {
    /**
     * 끝냄
     */
    200: MySessions;
};

export type IamEndMySessionResponse = IamEndMySessionResponses[keyof IamEndMySessionResponses];

export type ModelImportsGetData = {
    body?: never;
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/model-imports/{id}';
};

export type ModelImportsGetErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsGetError = ModelImportsGetErrors[keyof ModelImportsGetErrors];

export type ModelImportsGetResponses = {
    /**
     * 묶음 상세
     */
    200: ModelImportDetail;
};

export type ModelImportsGetResponse = ModelImportsGetResponses[keyof ModelImportsGetResponses];

export type ModelImportsUpdateChoicesData = {
    body: ModelImportChoicesUpdate;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/model-imports/{id}/choices';
};

export type ModelImportsUpdateChoicesErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsUpdateChoicesError = ModelImportsUpdateChoicesErrors[keyof ModelImportsUpdateChoicesErrors];

export type ModelImportsUpdateChoicesResponses = {
    /**
     * 다시 계획한 묶음
     */
    200: ModelImportDetail;
};

export type ModelImportsUpdateChoicesResponse = ModelImportsUpdateChoicesResponses[keyof ModelImportsUpdateChoicesResponses];

export type ModelImportsCommitData = {
    body: ModelImportCommit;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/model-imports/{id}/commit';
};

export type ModelImportsCommitErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · IMPORT_PLAN_CHANGED · IMPORT_BLOCKED · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ModelImportsCommitError = ModelImportsCommitErrors[keyof ModelImportsCommitErrors];

export type ModelImportsCommitResponses = {
    /**
     * 적용함
     */
    200: ModelImportCommitResult;
};

export type ModelImportsCommitResponse = ModelImportsCommitResponses[keyof ModelImportsCommitResponses];

export type ModelImportsDiscardData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/model-imports/{id}/discard';
};

export type ModelImportsDiscardErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsDiscardError = ModelImportsDiscardErrors[keyof ModelImportsDiscardErrors];

export type ModelImportsDiscardResponses = {
    /**
     * 버린 묶음
     */
    200: ModelImport;
};

export type ModelImportsDiscardResponse = ModelImportsDiscardResponses[keyof ModelImportsDiscardResponses];

export type ModelImportsListIssuesData = {
    body?: never;
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        lv?: ImportIssueLevel;
    };
    url: '/api/v1/model-imports/{id}/issues';
};

export type ModelImportsListIssuesErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsListIssuesError = ModelImportsListIssuesErrors[keyof ModelImportsListIssuesErrors];

export type ModelImportsListIssuesResponses = {
    /**
     * 문제 한 페이지
     */
    200: ImportIssuePage;
};

export type ModelImportsListIssuesResponse = ModelImportsListIssuesResponses[keyof ModelImportsListIssuesResponses];

export type ModelImportsGetPlanData = {
    body?: never;
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/model-imports/{id}/plan';
};

export type ModelImportsGetPlanErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsGetPlanError = ModelImportsGetPlanErrors[keyof ModelImportsGetPlanErrors];

export type ModelImportsGetPlanResponses = {
    /**
     * 초안과 계획(응답 모양 — 열람 범위로 거른 ModelDefPlanView)
     */
    200: ModelImportPlan;
};

export type ModelImportsGetPlanResponse = ModelImportsGetPlanResponses[keyof ModelImportsGetPlanResponses];

export type ModelImportsUndoData = {
    body: ModelImportUndo;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 가져오기 묶음 id(intake.batches.id)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/model-imports/{id}/undo';
};

export type ModelImportsUndoErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE · IMPORT_PLAN_CHANGED · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type ModelImportsUndoError = ModelImportsUndoErrors[keyof ModelImportsUndoErrors];

export type ModelImportsUndoResponses = {
    /**
     * 취소 계획(dryRun) 또는 취소 결과
     */
    200: ModelImportUndoResult;
};

export type ModelImportsUndoResponse = ModelImportsUndoResponses[keyof ModelImportsUndoResponses];

export type NotifyListData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        /**
         * 패널 칩 — appr(결재)은 결재 차례와 내 신청 결과(res)를 함께(domain notifyChipKinds). all은 거르지 않음
         */
        chip?: 'all' | 'appr' | 'cand' | 'job' | 'cc' | 'sys';
    };
    url: '/api/v1/notifications';
};

export type NotifyListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type NotifyListError = NotifyListErrors[keyof NotifyListErrors];

export type NotifyListResponses = {
    /**
     * 알림 한 쪽
     */
    200: NotificationPage;
};

export type NotifyListResponse = NotifyListResponses[keyof NotifyListResponses];

export type NotifyMarkReadData = {
    body: NotifyReadBody;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/notifications/read';
};

export type NotifyMarkReadErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type NotifyMarkReadError = NotifyMarkReadErrors[keyof NotifyMarkReadErrors];

export type NotifyMarkReadResponses = {
    /**
     * 처리함
     */
    200: NotifyReadResult;
};

export type NotifyMarkReadResponse = NotifyMarkReadResponses[keyof NotifyMarkReadResponses];

export type NotifyGetPrefsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/notify-prefs';
};

export type NotifyGetPrefsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type NotifyGetPrefsError = NotifyGetPrefsErrors[keyof NotifyGetPrefsErrors];

export type NotifyGetPrefsResponses = {
    /**
     * 내 설정
     */
    200: NotifyPrefs;
};

export type NotifyGetPrefsResponse = NotifyGetPrefsResponses[keyof NotifyGetPrefsResponses];

export type NotifySetPrefsData = {
    body: NotifyPrefsBody;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 저장한 적이 없으면 "0". 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/notify-prefs';
};

export type NotifySetPrefsErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type NotifySetPrefsError = NotifySetPrefsErrors[keyof NotifySetPrefsErrors];

export type NotifySetPrefsResponses = {
    /**
     * 저장함
     */
    200: NotifyPrefs;
};

export type NotifySetPrefsResponse = NotifySetPrefsResponses[keyof NotifySetPrefsResponses];

export type OpsListAlertsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 한 번에 받을 수(기본 50 · 최대 200 — domain OPS_LIMITS.alertsList)
         */
        limit?: number;
        /**
         * 앞 응답의 nextCursor(첫 쪽은 비움)
         */
        cursor?: string;
        /**
         * open 열린 알림(기본) · resolved 해결된 알림
         */
        state?: 'open' | 'resolved';
    };
    url: '/api/v1/ops/alerts';
};

export type OpsListAlertsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OpsListAlertsError = OpsListAlertsErrors[keyof OpsListAlertsErrors];

export type OpsListAlertsResponses = {
    /**
     * 알림 한 쪽
     */
    200: OpsAlertPage;
};

export type OpsListAlertsResponse = OpsListAlertsResponses[keyof OpsListAlertsResponses];

export type OpsAckAlertData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 알림 rev. 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 알림 발생 id(ops.alerts.id)
         */
        alertId: string;
    };
    query?: never;
    url: '/api/v1/ops/alerts/{alertId}/ack';
};

export type OpsAckAlertErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OpsAckAlertError = OpsAckAlertErrors[keyof OpsAckAlertErrors];

export type OpsAckAlertResponses = {
    /**
     * 확인한 알림
     */
    200: OpsAlert;
};

export type OpsAckAlertResponse = OpsAckAlertResponses[keyof OpsAckAlertResponses];

export type OpsGetStatusData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/ops/status';
};

export type OpsGetStatusErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type OpsGetStatusError = OpsGetStatusErrors[keyof OpsGetStatusErrors];

export type OpsGetStatusResponses = {
    /**
     * 시스템 상태
     */
    200: OpsStatus;
};

export type OpsGetStatusResponse = OpsGetStatusResponses[keyof OpsGetStatusResponses];

export type OrgGetInfoData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/org/info';
};

export type OrgGetInfoErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetInfoError = OrgGetInfoErrors[keyof OrgGetInfoErrors];

export type OrgGetInfoResponses = {
    /**
     * 기관 정보
     */
    200: OrgInfo;
};

export type OrgGetInfoResponse = OrgGetInfoResponses[keyof OrgGetInfoResponses];

export type OrgUpdateInfoData = {
    body: OrgInfoBody;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/org/info';
};

export type OrgUpdateInfoErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgUpdateInfoError = OrgUpdateInfoErrors[keyof OrgUpdateInfoErrors];

export type OrgUpdateInfoResponses = {
    /**
     * 저장함
     */
    200: OrgInfo;
};

export type OrgUpdateInfoResponse = OrgUpdateInfoResponses[keyof OrgUpdateInfoResponses];

export type OrgGetMailData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/org/mail';
};

export type OrgGetMailErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetMailError = OrgGetMailErrors[keyof OrgGetMailErrors];

export type OrgGetMailResponses = {
    /**
     * 메일 설정
     */
    200: OrgMail;
};

export type OrgGetMailResponse = OrgGetMailResponses[keyof OrgGetMailResponses];

export type OrgUpdateMailData = {
    body: OrgMailBody;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/org/mail';
};

export type OrgUpdateMailErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgUpdateMailError = OrgUpdateMailErrors[keyof OrgUpdateMailErrors];

export type OrgUpdateMailResponses = {
    /**
     * 저장함
     */
    200: OrgMail;
};

export type OrgUpdateMailResponse = OrgUpdateMailResponses[keyof OrgUpdateMailResponses];

export type OrgTestMailData = {
    body?: never;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/org/mail/test';
};

export type OrgTestMailErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgTestMailError = OrgTestMailErrors[keyof OrgTestMailErrors];

export type OrgTestMailResponses = {
    /**
     * 보낼 줄에 넣음
     */
    202: MailTestResult;
};

export type OrgTestMailResponse = OrgTestMailResponses[keyof OrgTestMailResponses];

export type OrgListProjectsData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
        /**
         * false = 진행 중만(계정 양식의 사업 고르기)
         */
        ended?: boolean;
    };
    url: '/api/v1/projects';
};

export type OrgListProjectsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgListProjectsError = OrgListProjectsErrors[keyof OrgListProjectsErrors];

export type OrgListProjectsResponses = {
    /**
     * 사업 한 쪽
     */
    200: ProjectPage;
};

export type OrgListProjectsResponse = OrgListProjectsResponses[keyof OrgListProjectsResponses];

export type OrgCreateProjectData = {
    body: ProjectCreate;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/projects';
};

export type OrgCreateProjectErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgCreateProjectError = OrgCreateProjectErrors[keyof OrgCreateProjectErrors];

export type OrgCreateProjectResponses = {
    /**
     * 등록함
     */
    201: Project;
};

export type OrgCreateProjectResponse = OrgCreateProjectResponses[keyof OrgCreateProjectResponses];

export type OrgUpdateProjectData = {
    body: ProjectUpdate;
    headers: {
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사업 ID(PJ-01)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/projects/{id}';
};

export type OrgUpdateProjectErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgUpdateProjectError = OrgUpdateProjectErrors[keyof OrgUpdateProjectErrors];

export type OrgUpdateProjectResponses = {
    /**
     * 바꿈
     */
    200: ProjectUpdateResult;
};

export type OrgUpdateProjectResponse = OrgUpdateProjectResponses[keyof OrgUpdateProjectResponses];

export type OrgCloseProjectData = {
    body: ProjectClose;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사업 ID(PJ-01)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/projects/{id}/close';
};

export type OrgCloseProjectErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgCloseProjectError = OrgCloseProjectErrors[keyof OrgCloseProjectErrors];

export type OrgCloseProjectResponses = {
    /**
     * 종료함
     */
    200: ProjectCloseResult;
};

export type OrgCloseProjectResponse = OrgCloseProjectResponses[keyof OrgCloseProjectResponses];

export type OrgGetProjectClosePlanData = {
    body?: never;
    path: {
        /**
         * 사업 ID(PJ-01)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/projects/{id}/close-plan';
};

export type OrgGetProjectClosePlanErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetProjectClosePlanError = OrgGetProjectClosePlanErrors[keyof OrgGetProjectClosePlanErrors];

export type OrgGetProjectClosePlanResponses = {
    /**
     * 종료 계획
     */
    200: ProjectClosePlan;
};

export type OrgGetProjectClosePlanResponse = OrgGetProjectClosePlanResponses[keyof OrgGetProjectClosePlanResponses];

export type OrgGetProjectPeriodPlanData = {
    body?: never;
    path: {
        /**
         * 사업 ID(PJ-01)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/projects/{id}/period-plan';
};

export type OrgGetProjectPeriodPlanErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type OrgGetProjectPeriodPlanError = OrgGetProjectPeriodPlanErrors[keyof OrgGetProjectPeriodPlanErrors];

export type OrgGetProjectPeriodPlanResponses = {
    /**
     * 미리보기
     */
    200: ProjectPeriodPlan;
};

export type OrgGetProjectPeriodPlanResponse = OrgGetProjectPeriodPlanResponses[keyof OrgGetProjectPeriodPlanResponses];

export type PublicationsGetStateData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/publication-state';
};

export type PublicationsGetStateErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type PublicationsGetStateError = PublicationsGetStateErrors[keyof PublicationsGetStateErrors];

export type PublicationsGetStateResponses = {
    /**
     * 성공
     */
    200: PublicationState;
};

export type PublicationsGetStateResponse = PublicationsGetStateResponses[keyof PublicationsGetStateResponses];

export type PublicationsListData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/publications';
};

export type PublicationsListErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type PublicationsListError = PublicationsListErrors[keyof PublicationsListErrors];

export type PublicationsListResponses = {
    /**
     * 성공
     */
    200: PublicationPage;
};

export type PublicationsListResponse = PublicationsListResponses[keyof PublicationsListResponses];

export type PublicationsCreateData = {
    body: PublishRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/publications';
};

export type PublicationsCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: PublishConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type PublicationsCreateError = PublicationsCreateErrors[keyof PublicationsCreateErrors];

export type PublicationsCreateResponses = {
    /**
     * 성공
     */
    201: Publication;
};

export type PublicationsCreateResponse = PublicationsCreateResponses[keyof PublicationsCreateResponses];

export type PublicationsGetData = {
    body?: never;
    path: {
        round: number;
    };
    query?: {
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/publications/{round}';
};

export type PublicationsGetErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type PublicationsGetError = PublicationsGetErrors[keyof PublicationsGetErrors];

export type PublicationsGetResponses = {
    /**
     * 성공
     */
    200: PublicationDetail;
};

export type PublicationsGetResponse = PublicationsGetResponses[keyof PublicationsGetResponses];

export type OrgGetRoleImpactData = {
    body: RoleImpactRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/role-impact';
};

export type OrgGetRoleImpactErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type OrgGetRoleImpactError = OrgGetRoleImpactErrors[keyof OrgGetRoleImpactErrors];

export type OrgGetRoleImpactResponses = {
    /**
     * 영향
     */
    200: RoleImpact;
};

export type OrgGetRoleImpactResponse = OrgGetRoleImpactResponses[keyof OrgGetRoleImpactResponses];

export type RulePolicyGetData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/rule-policy';
};

export type RulePolicyGetErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type RulePolicyGetError = RulePolicyGetErrors[keyof RulePolicyGetErrors];

export type RulePolicyGetResponses = {
    /**
     * 성공
     */
    200: RulePolicy;
};

export type RulePolicyGetResponse = RulePolicyGetResponses[keyof RulePolicyGetResponses];

export type RulePolicySaveData = {
    body: PolicySaveRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/rule-policy';
};

export type RulePolicySaveErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: PolicySaveConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type RulePolicySaveError = RulePolicySaveErrors[keyof RulePolicySaveErrors];

export type RulePolicySaveResponses = {
    /**
     * 성공
     */
    200: PolicySaved;
};

export type RulePolicySaveResponse = RulePolicySaveResponses[keyof RulePolicySaveResponses];

export type RulePolicyStartImpactData = {
    body: PolicyImpactRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/rule-policy/impacts';
};

export type RulePolicyStartImpactErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: PolicyCreateConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type RulePolicyStartImpactError = RulePolicyStartImpactErrors[keyof RulePolicyStartImpactErrors];

export type RulePolicyStartImpactResponses = {
    /**
     * 작업을 만들었다
     */
    202: PolicyImpact;
};

export type RulePolicyStartImpactResponse = RulePolicyStartImpactResponses[keyof RulePolicyStartImpactResponses];

export type RulePolicyGetImpactData = {
    body?: never;
    path: {
        /**
         * 영향 미리보기 id
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/rule-policy/impacts/{id}';
};

export type RulePolicyGetImpactErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type RulePolicyGetImpactError = RulePolicyGetImpactErrors[keyof RulePolicyGetImpactErrors];

export type RulePolicyGetImpactResponses = {
    /**
     * 성공
     */
    200: PolicyImpact;
};

export type RulePolicyGetImpactResponse = RulePolicyGetImpactResponses[keyof RulePolicyGetImpactResponses];

export type RulePolicyListProposalsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/rule-policy/proposals';
};

export type RulePolicyListProposalsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type RulePolicyListProposalsError = RulePolicyListProposalsErrors[keyof RulePolicyListProposalsErrors];

export type RulePolicyListProposalsResponses = {
    /**
     * 성공
     */
    200: PolicyProposalList;
};

export type RulePolicyListProposalsResponse = RulePolicyListProposalsResponses[keyof RulePolicyListProposalsResponses];

export type RulePolicyProposeData = {
    body: PolicyProposalRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/rule-policy/proposals';
};

export type RulePolicyProposeErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: PolicyCreateConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type RulePolicyProposeError = RulePolicyProposeErrors[keyof RulePolicyProposeErrors];

export type RulePolicyProposeResponses = {
    /**
     * 성공
     */
    201: PolicyProposal;
};

export type RulePolicyProposeResponse = RulePolicyProposeResponses[keyof RulePolicyProposeResponses];

export type RulePolicyDecideProposalData = {
    body: PolicyDecideRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 제안 id(화면 번호 PP-nnn의 수)
         */
        id: number;
    };
    query?: never;
    url: '/api/v1/rule-policy/proposals/{id}/decide';
};

export type RulePolicyDecideProposalErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: PolicyDecideConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type RulePolicyDecideProposalError = RulePolicyDecideProposalErrors[keyof RulePolicyDecideProposalErrors];

export type RulePolicyDecideProposalResponses = {
    /**
     * 성공
     */
    200: PolicyProposal;
};

export type RulePolicyDecideProposalResponse = RulePolicyDecideProposalResponses[keyof RulePolicyDecideProposalResponses];

export type RulePolicyListVersionsData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/rule-policy/versions';
};

export type RulePolicyListVersionsErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type RulePolicyListVersionsError = RulePolicyListVersionsErrors[keyof RulePolicyListVersionsErrors];

export type RulePolicyListVersionsResponses = {
    /**
     * 성공
     */
    200: RulePolicyVersionPage;
};

export type RulePolicyListVersionsResponse = RulePolicyListVersionsResponses[keyof RulePolicyListVersionsResponses];

export type RulePolicyGetVersionData = {
    body?: never;
    path: {
        /**
         * 검수 기준 판
         */
        ver: number;
    };
    query?: never;
    url: '/api/v1/rule-policy/versions/{ver}';
};

export type RulePolicyGetVersionErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type RulePolicyGetVersionError = RulePolicyGetVersionErrors[keyof RulePolicyGetVersionErrors];

export type RulePolicyGetVersionResponses = {
    /**
     * 성공
     */
    200: RulePolicy;
};

export type RulePolicyGetVersionResponse = RulePolicyGetVersionResponses[keyof RulePolicyGetVersionResponses];

export type SearchGlobalData = {
    body?: never;
    path?: never;
    query: {
        cursor?: string;
        limit?: number;
        group?: 'doc' | 'model';
        q: string;
    };
    url: '/api/v1/search';
};

export type SearchGlobalErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type SearchGlobalError = SearchGlobalErrors[keyof SearchGlobalErrors];

export type SearchGlobalResponses = {
    /**
     * 결과
     */
    200: GlobalSearchResult;
};

export type SearchGlobalResponse = SearchGlobalResponses[keyof SearchGlobalResponses];

export type SystemLifeListData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/system-admin/systems';
};

export type SystemLifeListErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type SystemLifeListError = SystemLifeListErrors[keyof SystemLifeListErrors];

export type SystemLifeListResponses = {
    /**
     * 모든 시스템(상태 · 영역 요약)
     */
    200: SystemAdminList;
};

export type SystemLifeListResponse = SystemLifeListResponses[keyof SystemLifeListResponses];

export type SystemLifeListReservedCodesData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/system-codes/reserved';
};

export type SystemLifeListReservedCodesErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type SystemLifeListReservedCodesError = SystemLifeListReservedCodesErrors[keyof SystemLifeListReservedCodesErrors];

export type SystemLifeListReservedCodesResponses = {
    /**
     * 예약된 코드
     */
    200: ReservedSystemCodeList;
};

export type SystemLifeListReservedCodesResponse = SystemLifeListReservedCodesResponses[keyof SystemLifeListReservedCodesResponses];

export type SystemLifeReleaseCodeData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/system-codes/reserved/{code}';
};

export type SystemLifeReleaseCodeErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE · DBCAT_CODE_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeReleaseCodeError = SystemLifeReleaseCodeErrors[keyof SystemLifeReleaseCodeErrors];

export type SystemLifeReleaseCodeResponses = {
    /**
     * 예약을 풀었음
     */
    200: {
        code: string;
    };
};

export type SystemLifeReleaseCodeResponse = SystemLifeReleaseCodeResponses[keyof SystemLifeReleaseCodeResponses];

export type SystemLifeGetColumnsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/system-columns';
};

export type SystemLifeGetColumnsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type SystemLifeGetColumnsError = SystemLifeGetColumnsErrors[keyof SystemLifeGetColumnsErrors];

export type SystemLifeGetColumnsResponses = {
    /**
     * 시스템 컬럼
     */
    200: SystemColumns;
};

export type SystemLifeGetColumnsResponse = SystemLifeGetColumnsResponses[keyof SystemLifeGetColumnsResponses];

export type SystemLifeUpdateColumnsData = {
    body: SystemColumnsUpdate;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/system-columns';
};

export type SystemLifeUpdateColumnsErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeUpdateColumnsError = SystemLifeUpdateColumnsErrors[keyof SystemLifeUpdateColumnsErrors];

export type SystemLifeUpdateColumnsResponses = {
    /**
     * 저장함(바뀐 것이 없으면 지금 값)
     */
    200: SystemColumns;
};

export type SystemLifeUpdateColumnsResponse = SystemLifeUpdateColumnsResponses[keyof SystemLifeUpdateColumnsResponses];

export type SystemLifeListColumnCandidatesData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 검색어(용어 · 물리명)
         */
        q?: string;
    };
    url: '/api/v1/system-columns/candidates';
};

export type SystemLifeListColumnCandidatesErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type SystemLifeListColumnCandidatesError = SystemLifeListColumnCandidatesErrors[keyof SystemLifeListColumnCandidatesErrors];

export type SystemLifeListColumnCandidatesResponses = {
    /**
     * 후보
     */
    200: SystemColumnCandidateList;
};

export type SystemLifeListColumnCandidatesResponse = SystemLifeListColumnCandidatesResponses[keyof SystemLifeListColumnCandidatesResponses];

export type SystemLifeAddColumnData = {
    body: SystemColumnAdd;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/system-columns/cols';
};

export type SystemLifeAddColumnErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeAddColumnError = SystemLifeAddColumnErrors[keyof SystemLifeAddColumnErrors];

export type SystemLifeAddColumnResponses = {
    /**
     * 더함(이미 있으면 지금 값)
     */
    200: SystemColumnsW2;
};

export type SystemLifeAddColumnResponse = SystemLifeAddColumnResponses[keyof SystemLifeAddColumnResponses];

export type SystemLifeRemoveColumnData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 컬럼명(대소문자 무시)
         */
        name: string;
    };
    query?: never;
    url: '/api/v1/system-columns/cols/{name}';
};

export type SystemLifeRemoveColumnErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeRemoveColumnError = SystemLifeRemoveColumnErrors[keyof SystemLifeRemoveColumnErrors];

export type SystemLifeRemoveColumnResponses = {
    /**
     * 뺌(없으면 지금 값)
     */
    200: SystemColumnsW2;
};

export type SystemLifeRemoveColumnResponse = SystemLifeRemoveColumnResponses[keyof SystemLifeRemoveColumnResponses];

export type SystemLifeRestoreColumnData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 컬럼명(대소문자 무시)
         */
        name: string;
    };
    query?: never;
    url: '/api/v1/system-columns/cols/{name}/restore';
};

export type SystemLifeRestoreColumnErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeRestoreColumnError = SystemLifeRestoreColumnErrors[keyof SystemLifeRestoreColumnErrors];

export type SystemLifeRestoreColumnResponses = {
    /**
     * 되살림(이미 있으면 지금 값)
     */
    200: SystemColumnsW2;
};

export type SystemLifeRestoreColumnResponse = SystemLifeRestoreColumnResponses[keyof SystemLifeRestoreColumnResponses];

export type CatalogListSystemsData = {
    body?: never;
    path?: never;
    query?: {
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor(그 페이지 마지막 항목의 키 — 목록 정렬 순서에서 그 다음부터). 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/systems';
};

export type CatalogListSystemsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CatalogListSystemsError = CatalogListSystemsErrors[keyof CatalogListSystemsErrors];

export type CatalogListSystemsResponses = {
    /**
     * 시스템 한 페이지 — 담당 시스템 먼저 → 이름(한국어 순) → 코드(R-18)
     */
    200: SystemPage;
};

export type CatalogListSystemsResponse = CatalogListSystemsResponses[keyof CatalogListSystemsResponses];

export type CatalogCreateSystemData = {
    body: SystemCreate;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/systems';
};

export type CatalogCreateSystemErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CatalogCreateSystemError = CatalogCreateSystemErrors[keyof CatalogCreateSystemErrors];

export type CatalogCreateSystemResponses = {
    /**
     * 등록함
     */
    201: System;
};

export type CatalogCreateSystemResponse = CatalogCreateSystemResponses[keyof CatalogCreateSystemResponses];

export type SystemLifePurgeExpiredData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/systems/purge-expired';
};

export type SystemLifePurgeExpiredErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type SystemLifePurgeExpiredError = SystemLifePurgeExpiredErrors[keyof SystemLifePurgeExpiredErrors];

export type SystemLifePurgeExpiredResponses = {
    /**
     * 이번에 자동 영구 삭제한 시스템(설정 권한 · 조회 범위 안만 — 그 밖은 빈 목록)
     */
    200: SystemPurgeExpired;
};

export type SystemLifePurgeExpiredResponse = SystemLifePurgeExpiredResponses[keyof SystemLifePurgeExpiredResponses];

export type CatalogGetSystemData = {
    body?: never;
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}';
};

export type CatalogGetSystemErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CatalogGetSystemError = CatalogGetSystemErrors[keyof CatalogGetSystemErrors];

export type CatalogGetSystemResponses = {
    /**
     * 시스템
     */
    200: System;
};

export type CatalogGetSystemResponse = CatalogGetSystemResponses[keyof CatalogGetSystemResponses];

export type CatalogUpdateSystemData = {
    body: SystemUpdate;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}';
};

export type CatalogUpdateSystemErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type CatalogUpdateSystemError = CatalogUpdateSystemErrors[keyof CatalogUpdateSystemErrors];

export type CatalogUpdateSystemResponses = {
    /**
     * 저장함(바뀐 것이 없으면 저장 · 감사 없이 지금 값)
     */
    200: System;
};

export type CatalogUpdateSystemResponse = CatalogUpdateSystemResponses[keyof CatalogUpdateSystemResponses];

export type AreasListData = {
    body?: never;
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: {
        /**
         * true면 영역마다 미준수 수(Area.bad)를 함께 센다 — 모델을 모두 읽어 판정하므로 [시스템 전체] 화면만 쓴다(T-P3-052)
         */
        bad?: boolean;
        limit?: number;
        /**
         * 앞 페이지 응답의 nextCursor(그 페이지 마지막 항목의 키 — 목록 정렬 순서에서 그 다음부터). 첫 페이지는 비운다
         */
        cursor?: string;
    };
    url: '/api/v1/systems/{code}/areas';
};

export type AreasListErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasListError = AreasListErrors[keyof AreasListErrors];

export type AreasListResponses = {
    /**
     * 영역 한 페이지 — 이름(한국어 순) → id
     */
    200: AreaPage;
};

export type AreasListResponse = AreasListResponses[keyof AreasListResponses];

export type AreasCreateData = {
    body: AreaCreate;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/areas';
};

export type AreasCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasCreateError = AreasCreateErrors[keyof AreasCreateErrors];

export type AreasCreateResponses = {
    /**
     * 만듦 — 모델 버전 ver 1 · edit
     */
    201: Area;
};

export type AreasCreateResponse = AreasCreateResponses[keyof AreasCreateResponses];

export type AreasArchiveData = {
    body?: never;
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/areas/archive';
};

export type AreasArchiveErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasArchiveError = AreasArchiveErrors[keyof AreasArchiveErrors];

export type AreasArchiveResponses = {
    /**
     * 보관함
     */
    200: AreaArchive;
};

export type AreasArchiveResponse = AreasArchiveResponses[keyof AreasArchiveResponses];

export type AreasBulkRunData = {
    body: AreaBulkBody;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/areas/bulk';
};

export type AreasBulkRunErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
    /**
     * 오류 — SERVER_UNAVAILABLE
     */
    503: ApiError;
};

export type AreasBulkRunError = AreasBulkRunErrors[keyof AreasBulkRunErrors];

export type AreasBulkRunResponses = {
    /**
     * 결과
     */
    200: AreaBulkResult;
};

export type AreasBulkRunResponse = AreasBulkRunResponses[keyof AreasBulkRunResponses];

export type AreasBulkPlanData = {
    body?: never;
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query: {
        /**
         * 대상 시스템 코드
         */
        target: string;
    };
    url: '/api/v1/systems/{code}/areas/bulk-plan';
};

export type AreasBulkPlanErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type AreasBulkPlanError = AreasBulkPlanErrors[keyof AreasBulkPlanErrors];

export type AreasBulkPlanResponses = {
    /**
     * 계획
     */
    200: AreaBulkPlan;
};

export type AreasBulkPlanResponse = AreasBulkPlanResponses[keyof AreasBulkPlanResponses];

export type AreasPurgeExpiredData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/areas/purge-expired';
};

export type AreasPurgeExpiredErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type AreasPurgeExpiredError = AreasPurgeExpiredErrors[keyof AreasPurgeExpiredErrors];

export type AreasPurgeExpiredResponses = {
    /**
     * 정리함(할 것이 없어도 200)
     */
    200: AreaPurgeExpiredResult;
};

export type AreasPurgeExpiredResponse = AreasPurgeExpiredResponses[keyof AreasPurgeExpiredResponses];

export type DbcatListOutputsData = {
    body?: never;
    path: {
        /**
         * 시스템 코드(도메인 SYSTEM_CODE_RE)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/dbcat/outputs';
};

export type DbcatListOutputsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListOutputsError = DbcatListOutputsErrors[keyof DbcatListOutputsErrors];

export type DbcatListOutputsResponses = {
    /**
     * 산출물 2종
     */
    200: DbcatOutputList;
};

export type DbcatListOutputsResponse = DbcatListOutputsResponses[keyof DbcatListOutputsResponses];

export type DbcatListSourcesData = {
    body?: never;
    path: {
        /**
         * 시스템 코드(도메인 SYSTEM_CODE_RE)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/dbcat/sources';
};

export type DbcatListSourcesErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatListSourcesError = DbcatListSourcesErrors[keyof DbcatListSourcesErrors];

export type DbcatListSourcesResponses = {
    /**
     * 원천 목록 · 시스템 상태 · 표시 판정
     */
    200: DbcatSourceList;
};

export type DbcatListSourcesResponse = DbcatListSourcesResponses[keyof DbcatListSourcesResponses];

export type DbcatCreateSourceData = {
    body: DbcatSourceCreate;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(도메인 SYSTEM_CODE_RE)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/dbcat/sources';
};

export type DbcatCreateSourceErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · DBCAT_WRITE_LOCKED
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type DbcatCreateSourceError = DbcatCreateSourceErrors[keyof DbcatCreateSourceErrors];

export type DbcatCreateSourceResponses = {
    /**
     * 등록함
     */
    201: DbcatSource;
};

export type DbcatCreateSourceResponse = DbcatCreateSourceResponses[keyof DbcatCreateSourceResponses];

export type DbcatGetSystemSummaryData = {
    body?: never;
    path: {
        /**
         * 시스템 코드(도메인 SYSTEM_CODE_RE)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/dbcat/summary';
};

export type DbcatGetSystemSummaryErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type DbcatGetSystemSummaryError = DbcatGetSystemSummaryErrors[keyof DbcatGetSystemSummaryErrors];

export type DbcatGetSystemSummaryResponses = {
    /**
     * 시스템 홈 DB 카탈로그 요약
     */
    200: DbcatSystemSummary;
};

export type DbcatGetSystemSummaryResponse = DbcatGetSystemSummaryResponses[keyof DbcatGetSystemSummaryResponses];

export type SystemLifeRemoveData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/delete';
};

export type SystemLifeRemoveErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeRemoveError = SystemLifeRemoveErrors[keyof SystemLifeRemoveErrors];

export type SystemLifeRemoveResponses = {
    /**
     * 삭제함(30일 보관)
     */
    200: SystemAdmin;
};

export type SystemLifeRemoveResponse = SystemLifeRemoveResponses[keyof SystemLifeRemoveResponses];

export type ModelListEntityLibraryData = {
    body?: never;
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/entity-library';
};

export type ModelListEntityLibraryErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelListEntityLibraryError = ModelListEntityLibraryErrors[keyof ModelListEntityLibraryErrors];

export type ModelListEntityLibraryResponses = {
    /**
     * 라이브러리(사용처 많은 순 → 이름)
     */
    200: EntityLibrary;
};

export type ModelListEntityLibraryResponse = ModelListEntityLibraryResponses[keyof ModelListEntityLibraryResponses];

export type ModelImportsUploadData = {
    body: ModelImportUpload;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(도메인 SYSTEM_CODE_RE)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/model-imports';
};

export type ModelImportsUploadErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_FILE_TYPE · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_FILE_TOO_LARGE · VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsUploadError = ModelImportsUploadErrors[keyof ModelImportsUploadErrors];

export type ModelImportsUploadResponses = {
    /**
     * 묶음을 만들었고 읽는 중
     */
    202: ModelImport;
};

export type ModelImportsUploadResponse = ModelImportsUploadResponses[keyof ModelImportsUploadResponses];

export type ModelImportsUploadDdlData = {
    body: ModelImportDdlUpload;
    headers: {
        /**
         * 같은 제출 재시도를 한 번만 처리하는 키(0006)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(도메인 SYSTEM_CODE_RE)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/model-imports/ddl';
};

export type ModelImportsUploadDdlErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE · LOCK_HELD
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_FILE_TOO_LARGE · VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type ModelImportsUploadDdlError = ModelImportsUploadDdlErrors[keyof ModelImportsUploadDdlErrors];

export type ModelImportsUploadDdlResponses = {
    /**
     * 묶음을 만들고 읽었다(ready — 미리보기 가능, failed — 테이블 없음)
     */
    201: ModelImportDdlCreated;
};

export type ModelImportsUploadDdlResponse = ModelImportsUploadDdlResponses[keyof ModelImportsUploadDdlResponses];

export type CatalogPreviewNamingData = {
    body: NamingPreviewRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/naming-preview';
};

export type CatalogPreviewNamingErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type CatalogPreviewNamingError = CatalogPreviewNamingErrors[keyof CatalogPreviewNamingErrors];

export type CatalogPreviewNamingResponses = {
    /**
     * 미리보기(저장 없음)
     */
    200: NamingPreview;
};

export type CatalogPreviewNamingResponse = CatalogPreviewNamingResponses[keyof CatalogPreviewNamingResponses];

export type SystemLifePurgeData = {
    body: SystemPurgeRequest;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/purge';
};

export type SystemLifePurgeErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifePurgeError = SystemLifePurgeErrors[keyof SystemLifePurgeErrors];

export type SystemLifePurgeResponses = {
    /**
     * 영구 삭제함
     */
    200: SystemPurged;
};

export type SystemLifePurgeResponse = SystemLifePurgeResponses[keyof SystemLifePurgeResponses];

export type SystemLifeRestoreData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/restore';
};

export type SystemLifeRestoreErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeRestoreError = SystemLifeRestoreErrors[keyof SystemLifeRestoreErrors];

export type SystemLifeRestoreResponses = {
    /**
     * 되살림
     */
    200: SystemAdmin;
};

export type SystemLifeRestoreResponse = SystemLifeRestoreResponses[keyof SystemLifeRestoreResponses];

export type SystemLifeResumeData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/resume';
};

export type SystemLifeResumeErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeResumeError = SystemLifeResumeErrors[keyof SystemLifeResumeErrors];

export type SystemLifeResumeResponses = {
    /**
     * 다시 사용함
     */
    200: SystemAdmin;
};

export type SystemLifeResumeResponse = SystemLifeResumeResponses[keyof SystemLifeResumeResponses];

export type SystemLifeStopData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/stop';
};

export type SystemLifeStopErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type SystemLifeStopError = SystemLifeStopErrors[keyof SystemLifeStopErrors];

export type SystemLifeStopResponses = {
    /**
     * 사용 중지함
     */
    200: SystemAdmin;
};

export type SystemLifeStopResponse = SystemLifeStopResponses[keyof SystemLifeStopResponses];

export type TypesGetSystemMapData = {
    body?: never;
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/type-map';
};

export type TypesGetSystemMapErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TypesGetSystemMapError = TypesGetSystemMapErrors[keyof TypesGetSystemMapErrors];

export type TypesGetSystemMapResponses = {
    /**
     * 시스템 타입 매핑
     */
    200: SystemTypeMap;
};

export type TypesGetSystemMapResponse = TypesGetSystemMapResponses[keyof TypesGetSystemMapResponses];

export type TypesUpdateSystemMapData = {
    body: TypeMapUpdate;
    headers: {
        /**
         * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)
         */
        code: string;
    };
    query?: never;
    url: '/api/v1/systems/{code}/type-map';
};

export type TypesUpdateSystemMapErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypesUpdateSystemMapError = TypesUpdateSystemMapErrors[keyof TypesUpdateSystemMapErrors];

export type TypesUpdateSystemMapResponses = {
    /**
     * 저장함
     */
    200: SystemTypeMap;
};

export type TypesUpdateSystemMapResponse = TypesUpdateSystemMapResponses[keyof TypesUpdateSystemMapResponses];

export type TypesPreviewImpactData = {
    body: TypeImpactRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/type-impacts';
};

export type TypesPreviewImpactErrors = {
    /**
     * 오류 — VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH
     */
    409: SessionActorMismatchError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TypesPreviewImpactError = TypesPreviewImpactErrors[keyof TypesPreviewImpactErrors];

export type TypesPreviewImpactResponses = {
    /**
     * 성공
     */
    200: TypeImpact;
};

export type TypesPreviewImpactResponse = TypesPreviewImpactResponses[keyof TypesPreviewImpactResponses];

export type TypesListLogData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 앞 응답의 nextCursor. 첫 쪽은 비운다
         */
        cursor?: string;
        limit?: number;
    };
    url: '/api/v1/type-log';
};

export type TypesListLogErrors = {
    /**
     * 오류 — VALIDATION_FORMAT
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TypesListLogError = TypesListLogErrors[keyof TypesListLogErrors];

export type TypesListLogResponses = {
    /**
     * 성공
     */
    200: TypeLogPage;
};

export type TypesListLogResponse = TypesListLogResponses[keyof TypesListLogResponses];

export type TypeRequestsListData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/type-requests';
};

export type TypeRequestsListErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TypeRequestsListError = TypeRequestsListErrors[keyof TypeRequestsListErrors];

export type TypeRequestsListResponses = {
    /**
     * 성공
     */
    200: TypeRequestList;
};

export type TypeRequestsListResponse = TypeRequestsListResponses[keyof TypeRequestsListResponses];

export type TypeRequestsCreateData = {
    body: TypeRequestCreate;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/type-requests';
};

export type TypeRequestsCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE
     */
    409: TypeIdempotencyConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypeRequestsCreateError = TypeRequestsCreateErrors[keyof TypeRequestsCreateErrors];

export type TypeRequestsCreateResponses = {
    /**
     * 성공
     */
    201: TypeRequest;
};

export type TypeRequestsCreateResponse = TypeRequestsCreateResponses[keyof TypeRequestsCreateResponses];

export type TypeRequestsRejectData = {
    body: TypeRejectRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 요청 번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/type-requests/{id}/reject';
};

export type TypeRequestsRejectErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: TypeRequestConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypeRequestsRejectError = TypeRequestsRejectErrors[keyof TypeRequestsRejectErrors];

export type TypeRequestsRejectResponses = {
    /**
     * 성공
     */
    200: TypeRequest;
};

export type TypeRequestsRejectResponse = TypeRequestsRejectResponses[keyof TypeRequestsRejectResponses];

export type TypeRequestsWithdrawData = {
    body?: never;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 요청 번호
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/type-requests/{id}/withdraw';
};

export type TypeRequestsWithdrawErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_STATE
     */
    409: TypeRequestConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypeRequestsWithdrawError = TypeRequestsWithdrawErrors[keyof TypeRequestsWithdrawErrors];

export type TypeRequestsWithdrawResponses = {
    /**
     * 성공
     */
    200: TypeRequest;
};

export type TypeRequestsWithdrawResponse = TypeRequestsWithdrawResponses[keyof TypeRequestsWithdrawResponses];

export type TypesListData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/types';
};

export type TypesListErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TypesListError = TypesListErrors[keyof TypesListErrors];

export type TypesListResponses = {
    /**
     * 성공
     */
    200: TypeList;
};

export type TypesListResponse = TypesListResponses[keyof TypesListResponses];

export type TypesCreateData = {
    body: TypeCreateRequest;
    headers: {
        /**
         * 같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)
         */
        'Idempotency-Key': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/types';
};

export type TypesCreateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: TypeCreateConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypesCreateError = TypesCreateErrors[keyof TypesCreateErrors];

export type TypesCreateResponses = {
    /**
     * 성공
     */
    201: TypeSaved;
};

export type TypesCreateResponse = TypesCreateResponses[keyof TypesCreateResponses];

export type TypesGetData = {
    body?: never;
    path: {
        /**
         * 축약명
         */
        ab: string;
    };
    query?: never;
    url: '/api/v1/types/{ab}';
};

export type TypesGetErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type TypesGetError = TypesGetErrors[keyof TypesGetErrors];

export type TypesGetResponses = {
    /**
     * 성공
     */
    200: TypeDetail;
};

export type TypesGetResponse = TypesGetResponses[keyof TypesGetResponses];

export type TypesUpdateData = {
    body: TypeUpdateRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 축약명
         */
        ab: string;
    };
    query?: never;
    url: '/api/v1/types/{ab}';
};

export type TypesUpdateErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: TypeEditConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypesUpdateError = TypesUpdateErrors[keyof TypesUpdateErrors];

export type TypesUpdateResponses = {
    /**
     * 성공
     */
    200: TypeSaved;
};

export type TypesUpdateResponse = TypesUpdateResponses[keyof TypesUpdateResponses];

export type TypesMoveData = {
    body: TypeMoveRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 축약명
         */
        ab: string;
    };
    query?: never;
    url: '/api/v1/types/{ab}/move';
};

export type TypesMoveErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: TypeEditConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypesMoveError = TypesMoveErrors[keyof TypesMoveErrors];

export type TypesMoveResponses = {
    /**
     * 성공
     */
    200: TypeMoved;
};

export type TypesMoveResponse = TypesMoveResponses[keyof TypesMoveResponses];

export type TypesPromoteData = {
    body: TypeMoveRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 축약명
         */
        ab: string;
    };
    query?: never;
    url: '/api/v1/types/{ab}/promote';
};

export type TypesPromoteErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: TypeEditConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypesPromoteError = TypesPromoteErrors[keyof TypesPromoteErrors];

export type TypesPromoteResponses = {
    /**
     * 성공
     */
    200: TypeMoved;
};

export type TypesPromoteResponse = TypesPromoteResponses[keyof TypesPromoteResponses];

export type TypesSetStatusData = {
    body: TypeStatusRequest;
    headers: {
        /**
         * 읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)
         */
        'If-Match': string;
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 축약명
         */
        ab: string;
    };
    query?: never;
    url: '/api/v1/types/{ab}/status';
};

export type TypesSetStatusErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_SCOPE · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: TypeEditConflict;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type TypesSetStatusError = TypesSetStatusErrors[keyof TypesSetStatusErrors];

export type TypesSetStatusResponses = {
    /**
     * 성공
     */
    200: TypeSaved;
};

export type TypesSetStatusResponse = TypesSetStatusResponses[keyof TypesSetStatusResponses];

export type IamListUserSystemOptionsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/user-system-options';
};

export type IamListUserSystemOptionsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamListUserSystemOptionsError = IamListUserSystemOptionsErrors[keyof IamListUserSystemOptionsErrors];

export type IamListUserSystemOptionsResponses = {
    /**
     * 시스템 목록
     */
    200: UserSystemOptions;
};

export type IamListUserSystemOptionsResponse = IamListUserSystemOptionsResponses[keyof IamListUserSystemOptionsResponses];

export type IamListUsersData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 한 번에 받을 수(기본 50 · 최대 200)
         */
        limit?: number;
        /**
         * 앞 응답의 nextCursor(첫 페이지는 비움) — 같은 찾기 · 상태에서만(다르거나 깨지면 400)
         */
        cursor?: string;
        /**
         * 상태 칩 — 사용 · 중지 · 잠김 · 7일 안 만료(사용 기한까지 7일 이하, 지난 기한 포함). 비우면 전체
         */
        status?: 'active' | 'stopped' | 'locked' | 'soon';
        /**
         * 이름 · ID · 회사 · 부서 부분 일치(대소문자 무시 · 앞뒤 공백 제거 · 50자까지). NUL 글자는 400
         */
        q?: string;
    };
    url: '/api/v1/users';
};

export type IamListUsersErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamListUsersError = IamListUsersErrors[keyof IamListUsersErrors];

export type IamListUsersResponses = {
    /**
     * 사용자 한 페이지 — ID 순(키셋)
     */
    200: UserPage;
};

export type IamListUsersResponse = IamListUsersResponses[keyof IamListUsersResponses];

export type IamCreateUserData = {
    body: CreateUserRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path?: never;
    query?: never;
    url: '/api/v1/users';
};

export type IamCreateUserErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION
     */
    403: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamCreateUserError = IamCreateUserErrors[keyof IamCreateUserErrors];

export type IamCreateUserResponses = {
    /**
     * 등록함 — 임시 비밀번호(12자 · 24시간)는 이 응답에만 한 번 실린다(Cache-Control: no-store). 높은 역할 부여(기관 담당자 확인 필요)는 빼고 저장하고 그 부분은 관리 변경 확인 요청으로 — adminRequest(T-P4-102). 확인할 기관 담당자가 없으면 409 CONFLICT_STATE(detail.reason no_confirmer — 아무것도 저장하지 않음)
     */
    201: TempPasswordResult;
};

export type IamCreateUserResponse = IamCreateUserResponses[keyof IamCreateUserResponses];

export type IamGetUserData = {
    body?: never;
    path: {
        /**
         * 사용자 ID(로그인 ID)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}';
};

export type IamGetUserErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetUserError = IamGetUserErrors[keyof IamGetUserErrors];

export type IamGetUserResponses = {
    /**
     * 사용자 한 명
     */
    200: UserItem;
};

export type IamGetUserResponse = IamGetUserResponses[keyof IamGetUserResponses];

export type IamUpdateUserData = {
    body: UpdateUserRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사용자 ID(로그인 ID)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}';
};

export type IamUpdateUserErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_DUPLICATE · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamUpdateUserError = IamUpdateUserErrors[keyof IamUpdateUserErrors];

export type IamUpdateUserResponses = {
    /**
     * 저장함(바뀐 것이 없으면 changed: false — 쓰기 · 감사 없음). 역할을 빼거나 담당 시스템을 줄이면 그 사람의 열린 세션이 끝난다
     */
    200: UpdateUserResult;
};

export type IamUpdateUserResponse = IamUpdateUserResponses[keyof IamUpdateUserResponses];

export type IamChangeUserAuthData = {
    body: UserAuthChangeRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 로그인 ID(소문자)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/auth';
};

export type IamChangeUserAuthErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_REQUIRED_SELECT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamChangeUserAuthError = IamChangeUserAuthErrors[keyof IamChangeUserAuthErrors];

export type IamChangeUserAuthResponses = {
    /**
     * 바꿈(같은 값이면 changed false) — 임시 비밀번호는 SSO → ID · 비밀번호일 때만 이 응답에 한 번
     */
    200: UserAuthChangeResult;
};

export type IamChangeUserAuthResponse = IamChangeUserAuthResponses[keyof IamChangeUserAuthResponses];

export type IamDeleteUserData = {
    body: UserDeleteRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 로그인 ID(소문자)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/delete';
};

export type IamDeleteUserErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamDeleteUserError = IamDeleteUserErrors[keyof IamDeleteUserErrors];

export type IamDeleteUserResponses = {
    /**
     * 지움 — ID는 예약됐다
     */
    200: UserDeleteResult;
};

export type IamDeleteUserResponse = IamDeleteUserResponses[keyof IamDeleteUserResponses];

export type IamGetUserDeleteCheckData = {
    body?: never;
    path: {
        /**
         * 로그인 ID(소문자)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/delete-check';
};

export type IamGetUserDeleteCheckErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · FORBIDDEN
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SERVER_INTERNAL
     */
    500: ApiError;
};

export type IamGetUserDeleteCheckError = IamGetUserDeleteCheckErrors[keyof IamGetUserDeleteCheckErrors];

export type IamGetUserDeleteCheckResponses = {
    /**
     * 삭제 판정
     */
    200: UserDeleteCheck;
};

export type IamGetUserDeleteCheckResponse = IamGetUserDeleteCheckResponses[keyof IamGetUserDeleteCheckResponses];

export type IamResetUserPasswordData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사용자 ID(로그인 ID)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/password-reset';
};

export type IamResetUserPasswordErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamResetUserPasswordError = IamResetUserPasswordErrors[keyof IamResetUserPasswordErrors];

export type IamResetUserPasswordResponses = {
    /**
     * 비밀번호를 초기화함 — 새 임시 비밀번호는 이 응답에만 한 번(Cache-Control: no-store). 잠김이면 풀리고, 열린 세션은 모두 끝난다. SSO 계정은 409(detail.reason sso_account)
     */
    200: TempPasswordResult;
};

export type IamResetUserPasswordResponse = IamResetUserPasswordResponses[keyof IamResetUserPasswordResponses];

export type IamResumeUserData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사용자 ID(로그인 ID)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/resume';
};

export type IamResumeUserErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamResumeUserError = IamResumeUserErrors[keyof IamResumeUserErrors];

export type IamResumeUserResponses = {
    /**
     * 다시 사용함 — 중지된 계정이 아니면 409(detail.reason not_stopped)
     */
    200: UserItem;
};

export type IamResumeUserResponse = IamResumeUserResponses[keyof IamResumeUserResponses];

export type IamStopUserData = {
    body: StopUserRequest;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사용자 ID(로그인 ID)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/stop';
};

export type IamStopUserErrors = {
    /**
     * 오류 — VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT · VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamStopUserError = IamStopUserErrors[keyof IamStopUserErrors];

export type IamStopUserResponses = {
    /**
     * 사용을 중지함 — 열린 세션은 바로 끝난다. 마지막 Admin이면 409(detail.reason last_admin)
     */
    200: UserItem;
};

export type IamStopUserResponse = IamStopUserResponses[keyof IamStopUserResponses];

export type IamUnlockUserData = {
    body?: never;
    headers: {
        /**
         * 행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다
         */
        'X-NeoDB-Actor': string;
    };
    path: {
        /**
         * 사용자 ID(로그인 ID)
         */
        id: string;
    };
    query?: never;
    url: '/api/v1/users/{id}/unlock';
};

export type IamUnlockUserErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · SESSION_PASSWORD_EXPIRED · SESSION_ORIGIN_MISMATCH · FORBIDDEN · FORBIDDEN_STALE_PERMISSION · FORBIDDEN_SELF_ROLE_CHANGE
     */
    403: ApiError;
    /**
     * 오류 — NOT_FOUND
     */
    404: ApiError;
    /**
     * 오류 — SESSION_ACTOR_MISMATCH · CONFLICT_STATE
     */
    409: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    413: ApiError;
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    415: ApiError;
    /**
     * 오류 — SERVER_INTERNAL · SERVER_AUDIT_FAILED
     */
    500: ApiError;
};

export type IamUnlockUserError = IamUnlockUserErrors[keyof IamUnlockUserErrors];

export type IamUnlockUserResponses = {
    /**
     * 잠금을 풀었음 — 잠긴 계정이 아니면 409(detail.reason not_locked)
     */
    200: UserItem;
};

export type IamUnlockUserResponse = IamUnlockUserResponses[keyof IamUnlockUserResponses];
