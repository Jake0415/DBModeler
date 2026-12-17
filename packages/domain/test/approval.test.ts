import { describe, expect, it } from 'vitest';
import {
  APPR_ACTS, APPR_APPROVE_BLOCKS, APPR_COMMENT_MAX, APPR_HIST_ACTS, APPR_NOTE_ACTS, APPR_PART_ACTS, APPR_SYS_ACTS, APPR_DENY_ERROR, APPR_DENY_REASONS, APPR_HIDDEN_ERROR, APPR_STEPS, DEFAULT_APPROVAL_POLICY, OUTBOX_MAX_ATTEMPTS, OUTBOX_TOPICS,
  apprActLabel, apprCommentText, apprDocKey, isApprPartAct, isErrorCode, outboxRetryDelaySec,
} from '../src/index.js';

// T-P2-201 결재 계약 상수 · 문구(설계 §13.4 · §13.5).
describe('결재 계약 상수', () => {
  it('[ARCH-13.4] outbox 주제 — 결재 알림 · 사전 반영 · 엑셀 가져오기 읽기(T-P2-301 수정 2)', () => {
    // T-P4-301: 비상 로그인 공지 · 관리 변경 확인 요청 메일. T-P5-404: 공통 엔터티 원본 새 확정본(model.lib_changed — 발행 · 처리기와 함께, TP5402-01)
    // T-P6-103: 운영 알림 통지(ops.alert — worker 알림 전이, 201)
    expect(OUTBOX_TOPICS).toEqual(['appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed', 'ops.alert']);
  });

  it('[ARCH-13.4] 단계 · 행위 · 거부 이유 → 오류 코드(모두 domain 코드)', () => {
    expect(APPR_STEPS).toEqual(['da', 'biz', 'final', 'done', 'rejected', 'withdrawn']);
    expect(APPR_ACTS).toEqual(['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail']);
    for (const r of APPR_DENY_REASONS) expect(isErrorCode(APPR_DENY_ERROR[r]), r).toBe(true);
    for (const c of Object.values(APPR_HIDDEN_ERROR)) expect(c).toBe('NOT_FOUND');
  });

  it('[ARCH-13.4][F-1439] 이력 문구 — 단계별 승인(rules daIds · bizIds가 ‘승인’으로 찾는다), 반려는 목업 approvals.html 940줄 그대로 단계 없이 ‘반려’, 그 밖은 단계 무관', () => {
    expect(apprActLabel('da', 'approve')).toBe('DA 승인');
    expect(apprActLabel('biz', 'approve')).toBe('업무 담당자 승인'); // 목업 STEP_ROLE.biz(F-1509 · D-159 ⑭)
    expect(apprActLabel('final', 'approve')).toBe('기관 담당자 승인'); // 목업 approvals.html 905줄 `${stepRole(d.step)} 승인` · app.js 49줄 STEP_ROLE.final(F-1465)
    for (const s of ['da', 'biz', 'final', undefined] as const) expect(apprActLabel(s, 'reject'), String(s)).toBe('반려');
    expect(apprActLabel('da', 'reject_items')).toBe('항목 반려');
    expect(apprActLabel('final', 'withdraw')).toBe('회수');
    // [BH-approvals-115] 목업 approvals.html 898 ~ 899줄 글자 그대로 — ‘승인’이 들어가지만 rules NOT_STEP_APPROVAL(취소 · 실패)이 단계 승인에서 거른다
    expect(apprActLabel('final', 'recheck_fail')).toBe('재검사 실패. 승인 취소');
    expect(apprActLabel('da', 'recheck_fail')).toMatch(/취소|실패/);
    for (const act of APPR_ACTS.filter((a) => a !== 'approve' && a !== 'recheck_fail')) expect(apprActLabel('da', act)).not.toMatch(/승인/);
    // 서버 이력 act 중 attach_final만 ‘승인’이 들어간다(목업 903줄) — rules daIds가 ‘단계 추가’로 거른다
    expect(apprActLabel('biz', 'biz_unassigned')).not.toMatch(/승인/);
  });

  it('[F-438][FB-7][R-02] 서버가 남기는 이력 act는 사용자 요청 행위와 나뉜다 — 전이표 · 요청 act에 없다', () => {
    expect(APPR_SYS_ACTS).toEqual(['attach_final', 'biz_unassigned', 'final_unassigned']);
    expect(APPR_NOTE_ACTS).toEqual(['comment', 'handover']); // handover = T-P4-201 사업 종료 인계(F-1372)
    expect(APPR_HIST_ACTS).toEqual([...APPR_ACTS, ...APPR_SYS_ACTS, ...APPR_NOTE_ACTS, 'undo']); // T-P3-004 처리 [실행 취소] 이력
    for (const a of APPR_NOTE_ACTS) expect((APPR_ACTS as readonly string[]).includes(a), a).toBe(false);
    for (const a of APPR_SYS_ACTS) expect((APPR_ACTS as readonly string[]).includes(a), a).toBe(false);
  });

  it('[F-438][R-02] attach_final 문구 = 목업 903줄(단계와 상관없음)', () => {
    expect(apprActLabel('da', 'attach_final')).toBe('자기 승인 — 최종 승인 단계 추가');
    expect(apprActLabel(undefined, 'attach_final')).toBe('자기 승인 — 최종 승인 단계 추가');
  });

  it('[FB-7] biz_unassigned 문구 = 목업 910줄', () => {
    expect(apprActLabel('biz', 'biz_unassigned')).toBe('업무 검토 담당자 없음 — 할당 필요');
  });

  it('[BH-approvals-118] final_unassigned 문구 = 목업 approvals.html 917줄(단계와 상관없음) — 서버 이력이라 요청 act가 아니다', () => {
    expect(apprActLabel('final', 'final_unassigned')).toBe('최종 승인 담당자 없음 — 담당 지정 필요');
    expect(apprActLabel(undefined, 'final_unassigned')).toBe('최종 승인 담당자 없음 — 담당 지정 필요');
    expect((APPR_ACTS as readonly string[]).includes('final_unassigned')).toBe(false);
  });

  it('[BH-approvals-090] 의견 이력 문구 = 목업 699 · 731줄 ‘의견’ — ‘승인’이 없어 단계 승인자로 세지 않는다', () => {
    expect(apprActLabel('da', 'comment')).toBe('의견');
    expect(apprActLabel('final', 'comment')).toBe('의견');
    expect(apprActLabel('da', 'comment')).not.toMatch(/승인/);
  });

  it('[BH-approvals-090] 의견 글 — 받은 글 200자 이하 · 앞뒤 공백을 뺀 1자 이상만(목업 732줄 maxlength 200 · 768줄 trim), 아니면 null', () => {
    expect(APPR_COMMENT_MAX).toBe(200);
    expect(apprCommentText('  확인했습니다  ')).toBe('확인했습니다');
    expect(apprCommentText('')).toBeNull();
    expect(apprCommentText('   \n\t ')).toBeNull();
    expect(apprCommentText('가'.repeat(200))).toBe('가'.repeat(200));
    expect(apprCommentText('가'.repeat(201))).toBeNull();
    expect(apprCommentText(` ${'가'.repeat(198)} `)).toBe('가'.repeat(198));
    expect(apprCommentText(` ${'가'.repeat(200)} `)).toBeNull(); // 받은 글 기준 200자(입력 칸 maxlength와 같음)
    for (const v of [undefined, null, 3, {}, ['a']]) expect(apprCommentText(v), String(v)).toBeNull();
  });

  it('[TPG6F15-01][BH-approvals-027] 결재 참여로 세는 이력 act — 사용자 요청 행위만(의견 comment · 신청 submit · 서버 이력은 세지 않는다)', () => {
    expect(APPR_PART_ACTS).toEqual(['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail']);
    for (const a of APPR_PART_ACTS) expect(isApprPartAct(a), a).toBe(true);
    for (const a of [...APPR_NOTE_ACTS, ...APPR_SYS_ACTS, 'submit', '', 'approved']) expect(isApprPartAct(a), a).toBe(false);
    for (const a of APPR_PART_ACTS) expect((APPR_HIST_ACTS as readonly string[]).includes(a), a).toBe(true);
  });

  it('[BH-approvals-108] 승인 버튼이 막힌 이유 값 — self(자기 승인 비허용) · no_final(신청자가 아닌 최종 승인 담당자 없음)', () => {
    expect(APPR_APPROVE_BLOCKS).toEqual(['self', 'no_final']);
  });

  it('[ARCH-13.4] 문서 key — 모델 = 영역마다, 사전 = 바구니마다 · 기본 정책', () => {
    expect(apprDocKey({ type: 'model', area: 'e_hr' })).toBe('model:e_hr');
    expect(apprDocKey({ type: 'dict', basket: 'dr1' })).toBe('dict:dr1');
    expect(DEFAULT_APPROVAL_POLICY).toEqual({ ver: 0, finalDict: true, selfAppr: true });
  });

  it('[ARCH-13.5] outbox 재시도 지연 — 30초 × 2^(n−1), 최대 1시간 · 상한 5회', () => {
    expect([0, 1, 2, 3, 4, 7, 8, 30].map(outboxRetryDelaySec)).toEqual([30, 30, 60, 120, 240, 1920, 3600, 3600]);
    expect(OUTBOX_MAX_ATTEMPTS).toBe(5);
  });
});
