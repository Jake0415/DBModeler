// 시스템 홈 업무 영역 정리(T-P6-402 · D-094) 순수 함수 — 목업 system.html 문구 · 오류 갈래 · 권한(숨김 · 흐리게 + 이유)
import { describe, expect, it } from 'vitest';
import type { Area, AreaBulkResult, ModelVersion } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { meOf, TODAY } from './fixtures';
import {
  ADMIN_ONLY,
  ARCH_EMPTY,
  LIFE_FAIL,
  LIFE_ROLE_CHANGED,
  NOT_SCOPE_REQ,
  REVIEW_BLOCK,
  REVIEW_REQ_BLOCK,
  archNext,
  archStamp,
  archSummary,
  autoPurgedText,
  blockedTypeLine,
  bulkActionText,
  bulkHead,
  bulkLeftText,
  bulkOwnersText,
  bulkRefText,
  bulkRenameText,
  bulkWarn,
  cloneDoneText,
  cloneDupText,
  cloneWhyText,
  daysUntil,
  deleteDoneText,
  docPendingText,
  docUnsettledText,
  DOC_NOT_STARTED_MSG,
  guessHistory,
  historyFacts,
  lifeFail,
  moveDoneText,
  moveTitle,
  offDoneText,
  offItemText,
  offTitle,
  purgeBody,
  purgeDoneText,
  refLines,
  reqBody,
  reqDoneText,
  reqItemText,
  reqTitle,
  restoreDoneText,
  reviveDoneText,
  sysGoneNote,
  sysRedirectText,
  targetsInOrder,
  typeLine,
  versionLine,
} from '../src/pages/system/areaLife';
import { bulkVisible, lifeRole, reqWhyOf } from '../src/pages/system/AreaLifeDialogs';

const err = (status: number, code: string, message = '', detail?: unknown) => ({ status, error: { code, message, detail } as ApiError });
const ver = (v: Partial<ModelVersion> = {}): ModelVersion => ({ ver: 1, state: 'edit', baseVer: null, rev: 1, work: null, ...v }) as ModelVersion;
const area = (o: Partial<Area> = {}): Area =>
  ({ id: 'a1', name: '산출물', description: '', off: false, owner: null, ownerName: null, rev: 3, reviewStep: null, submittedAt: null, systemCode: 'ERP', tables: 0, version: ver(), ...o }) as Area;
const SYS = { code: 'ERP', name: '통합ERP' } as never;

describe('[BH-system-041][BH-system-044][BH-system-047][BH-system-050][BH-system-069][BH-system-070] 정리 응답 오류 갈래', () => {
  it('세션 · 행위자 거절은 화면 문구 없이 공용 처리', () => {
    expect(lifeFail(err(401, 'AUTH_REQUIRED'), 'move')).toEqual({ kind: 'session' });
    expect(lifeFail(err(403, 'SESSION_PASSWORD_CHANGE_REQUIRED'), 'off')).toEqual({ kind: 'session' });
    expect(lifeFail(err(409, 'SESSION_ACTOR_MISMATCH'), 'revive')).toEqual({ kind: 'actor' });
    expect(lifeFail(undefined, 'clone')).toEqual({ kind: 'toast', text: LIFE_FAIL.clone });
  });
  it('503 area_doc_pending(D-185) — 실행 전 막힘(포트 미구성 문구)만 ‘아무것도 바꾸지 않았음’', () => {
    const f = lifeFail(err(503, 'SERVER_UNAVAILABLE', DOC_NOT_STARTED_MSG, { reason: 'area_doc_pending' }), 'move');
    expect(DOC_NOT_STARTED_MSG).toBe('작업본 변경 준비 중 — 잠시 뒤 다시 시도하세요');
    expect(f).toEqual({ kind: 'toast', text: '옮기지 못했습니다 — 작업본을 바꾸는 기능이 아직 준비되지 않았습니다 · 아무것도 바꾸지 않았습니다' });
    expect(docPendingText('bulk')).toBe('처리하지 못했습니다 — 작업본을 바꾸는 기능이 아직 준비되지 않았습니다 · 아무것도 바꾸지 않았습니다');
  });
  it('(TP6402-04) 503 area_doc_pending — 결과 확인 대기(TP6303-02) · 근거 없음은 결과 불명: ‘결과를 확인해 주세요’', () => {
    const unsettled = err(503, 'SERVER_UNAVAILABLE', '작업본 반영 결과를 아직 확인하지 못했습니다 — 잠시 뒤 다시 확인하세요', { reason: 'area_doc_pending' });
    expect(lifeFail(unsettled, 'move')).toEqual({ kind: 'unsettled', text: '옮기기 결과를 아직 확인하지 못했습니다 — 바뀌었을 수 있으니 잠시 뒤 목록에서 결과를 확인해 주세요' });
    expect(lifeFail(unsettled, 'clone')).toEqual({ kind: 'unsettled', text: docUnsettledText('clone') });
    expect(docUnsettledText('clone')).toBe('복제 결과를 아직 확인하지 못했습니다 — 바뀌었을 수 있으니 잠시 뒤 목록에서 결과를 확인해 주세요');
    expect(docUnsettledText('bulk')).toBe('모두 처리 결과를 아직 확인하지 못했습니다 — 바뀌었을 수 있으니 잠시 뒤 목록에서 결과를 확인해 주세요');
    // 문구가 없거나 다르면(근거 없음) 바뀌지 않았다고 단정하지 않는다
    expect(lifeFail(err(503, 'SERVER_UNAVAILABLE', '', { reason: 'area_doc_pending' }), 'bulk')).toEqual({ kind: 'unsettled', text: docUnsettledText('bulk') });
    // 다른 503은 목업 실패 알림
    expect(lifeFail(err(503, 'SERVER_UNAVAILABLE', 'x'), 'clone')).toEqual({ kind: 'toast', text: LIFE_FAIL.clone });
  });
  it('결재 중 → 창 안 배너(버튼 비활성), 권한 바뀜 → 토스트', () => {
    expect(lifeFail(err(423, 'LOCK_HELD', REVIEW_BLOCK, { reason: 'review' }), 'delete')).toEqual({ kind: 'blocked', text: REVIEW_BLOCK });
    expect(lifeFail(err(423, 'LOCK_HELD', '', { reason: 'review_request' }), 'request')).toEqual({ kind: 'blocked', text: REVIEW_REQ_BLOCK });
    expect(lifeFail(err(403, 'FORBIDDEN_STALE_PERMISSION'), 'purge')).toEqual({ kind: 'toast', text: LIFE_ROLE_CHANGED });
  });
  it('입력 칸 오류(사유 · 확인 · 복제 이름)', () => {
    expect(lifeFail(err(400, 'VALIDATION_REQUIRED_INPUT', '사유를 입력하세요', { reason: 'why_required' }), 'off')).toEqual({ kind: 'field', text: '사유를 입력하세요' });
    expect(lifeFail(err(400, 'VALIDATION_REQUIRED_SELECT', '되돌릴 수 없다는 것을 확인해 주세요', { reason: 'confirm_required' }), 'purge')).toEqual({ kind: 'field', text: '되돌릴 수 없다는 것을 확인해 주세요' });
  });
  it('옮기기 · 복제 · 삭제 실행 중 실패 = 목업 실패 알림 하나', () => {
    expect(lifeFail(err(409, 'CONFLICT_DUPLICATE', 'x', { reason: 'name_taken_move' }), 'move')).toEqual({ kind: 'toast', text: '옮기지 못했습니다 — 이름이 겹치거나 상태가 바뀌었습니다' });
    expect(lifeFail(err(409, 'CONFLICT_DUPLICATE', 'x', { reason: 'name_taken_clone' }), 'clone')).toEqual({ kind: 'toast', text: '복제하지 못했습니다 — 새로고침한 뒤 다시 하세요' });
    expect(lifeFail(err(409, 'CONFLICT_STATE', 'x', { reason: 'has_history' }), 'delete')).toEqual({ kind: 'toast', text: '삭제하지 못했습니다 — 상태가 바뀌었습니다' });
    expect(lifeFail(err(409, 'CONFLICT_STATE', 'x'), 'off').kind).toBe('toast');
  });
  it('보관함 — 이미 처리됨(rev 바뀜 · not_deleted) · 이름 겹침은 서버 문구', () => {
    const gone = '이미 되살렸거나 영구 삭제한 영역입니다 — 새로고침하세요';
    expect(lifeFail(err(409, 'CONFLICT_STALE_REVISION'), 'revive')).toEqual({ kind: 'toast', text: gone });
    expect(lifeFail(err(409, 'CONFLICT_STALE_REVISION'), 'purge')).toEqual({ kind: 'toast', text: gone });
    expect(lifeFail(err(409, 'CONFLICT_STATE', gone, { reason: 'not_deleted' }), 'revive')).toEqual({ kind: 'toast', text: gone });
    expect(lifeFail(err(409, 'CONFLICT_STALE_REVISION'), 'restore')).toEqual({ kind: 'toast', text: '사용 중지한 업무 영역이 아닙니다 — 새로고침하세요' });
    const dup = '같은 이름 ‘A’의 업무 영역이 있어 다시 쓸 수 없습니다 — 그 영역 이름을 먼저 바꾸세요';
    expect(lifeFail(err(409, 'CONFLICT_DUPLICATE', dup, { reason: 'name_taken_restore' }), 'restore')).toEqual({ kind: 'toast', text: dup });
    expect(lifeFail(err(409, 'CONFLICT_STATE', '', { reason: 'expired' }), 'revive').kind).toBe('toast');
    expect(lifeFail(err(500, 'SERVER_INTERNAL'), 'purge')).toEqual({ kind: 'toast', text: LIFE_FAIL.purge });
  });
  it('[BH-system-065] 모두 처리 — 403은 ‘Admin만 할 수 있습니다’, 계획 바뀜은 서버 문구', () => {
    expect(lifeFail(err(403, 'FORBIDDEN'), 'bulk')).toEqual({ kind: 'toast', text: ADMIN_ONLY });
    expect(lifeFail(err(409, 'CONFLICT_STALE_REVISION', '계획을 만든 뒤 영역이 바뀌었습니다'), 'bulk')).toEqual({ kind: 'toast', text: '계획을 만든 뒤 영역이 바뀌었습니다' });
    expect(lifeFail(err(409, 'CONFLICT_STALE_REVISION', ''), 'bulk')).toEqual({ kind: 'toast', text: LIFE_FAIL.bulk });
  });
});

describe('[BH-system-025][BH-system-045][BH-system-067][BH-system-068] ⋯ 메뉴 — 역할 · 항목 이름 · 흐리게 이유', () => {
  it('Admin = 직접 정리, 모델러(Admin 아님) = 요청, DA · 업무 담당 = 없음(숨김)', () => {
    expect(lifeRole(meOf('tadm'), TODAY)).toEqual({ admin: true, req: false });
    expect(lifeRole(meOf('tmod'), TODAY)).toEqual({ admin: false, req: true });
    expect(lifeRole(meOf('tda'), TODAY)).toEqual({ admin: false, req: false });
    expect(lifeRole(meOf('tbiz'), TODAY)).toEqual({ admin: false, req: false });
  });
  it('이력 짐작 · 항목 이름', () => {
    expect(guessHistory(area())).toBe(false);
    expect(guessHistory(area({ version: ver({ state: 'review' }) }))).toBe(true);
    expect(guessHistory(area({ version: ver({ ver: 2 }) }))).toBe(true);
    expect(guessHistory(area({ version: ver({ baseVer: 1 }) }))).toBe(true);
    expect(guessHistory(area({ submittedAt: '2026-12-01T00:00:00Z' }))).toBe(true);
    expect(offItemText(true)).toBe('사용 중지…');
    expect(offItemText(false)).toBe('삭제(30일 보관)…');
    expect(reqItemText(false)).toBe('Admin에게 삭제 요청…');
    expect(reqItemText(true)).toBe('Admin에게 사용 중지 요청…');
  });
  it('요청 흐리게 — 담당 밖 · 결재 중', () => {
    const mod = meOf('tmod');
    const own = mod.systems[0] ?? 'ERP';
    expect(reqWhyOf(mod, TODAY, area(), { code: 'NOPE_SYS', name: 'x' } as never)).toBe(NOT_SCOPE_REQ);
    expect(reqWhyOf(mod, TODAY, area(), { code: own, name: 'x' } as never)).toBe('');
    expect(reqWhyOf(mod, TODAY, area({ version: ver({ state: 'review' }) }), { code: own, name: 'x' } as never)).toBe(REVIEW_REQ_BLOCK);
  });
  it('[BH-system-008] 모두 옮기기 버튼 — 설정 Admin + 사용 중 영역 + 다른 사용 시스템', () => {
    const two = [{ code: 'ERP' }, { code: 'RQMS' }];
    expect(bulkVisible(meOf('tadm'), TODAY, 2, two, 'ERP')).toBe(true);
    expect(bulkVisible(meOf('tadm'), TODAY, 0, two, 'ERP')).toBe(false);
    expect(bulkVisible(meOf('tadm'), TODAY, 2, [{ code: 'ERP' }], 'ERP')).toBe(false);
    expect(bulkVisible(meOf('tadm'), TODAY, 2, undefined, 'ERP')).toBe(false);
    expect(bulkVisible(meOf('tmod'), TODAY, 2, two, 'ERP')).toBe(false);
  });
});

describe('[BH-system-045][BH-system-046][BH-system-048][BH-system-049][BH-system-043] 사용 중지 · 삭제 창 문구', () => {
  it('제목 · 이력 사실 · 완료 알림', () => {
    expect(offTitle('중지', true)).toBe('‘중지’ 사용 중지');
    expect(offTitle('삭제', false)).toBe('‘삭제’ 삭제(30일 보관)');
    expect(historyFacts({ confirmed: true, docs: 1, review: false, refBy: [], ents: 0 }, 1)).toBe('확정본 v1 · 결재 문서 1건');
    expect(historyFacts({ confirmed: true, docs: 0, review: false, refBy: ['인사', '급여'], ents: 0 }, null)).toBe('확정본 v1 · 참조하는 영역 인사, 급여');
    expect(historyFacts({ confirmed: false, docs: 0, review: false, refBy: [], ents: 0 }, null)).toBe('');
    expect(offDoneText('중지')).toBe('‘중지’을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다');
    expect(deleteDoneText('삭제', '2027-01-17')).toBe('‘삭제’을(를) 삭제했습니다 — 보관함 › 삭제된 영역에서 2027-01-17까지 되살릴 수 있습니다 · 감사 로그에 기록');
    expect(deleteDoneText('삭제', null)).toContain('삭제된 영역에서 까지');
    expect(cloneWhyText('요구사항관리', '복제본')).toBe('‘요구사항관리’ 시스템으로 복제함 — 복제본 ‘복제본’');
  });
});

describe('[BH-system-033][BH-system-034][BH-system-037][BH-system-040][BH-system-042][BH-system-043] 옮기기 · 복제 창 문구', () => {
  it('제목 · 타입 줄 · 버전 줄 · 완료', () => {
    expect(moveTitle('move')).toBe('다른 시스템으로 옮기기');
    expect(moveTitle('clone')).toBe('다른 시스템으로 복제');
    expect(typeLine(3, 'PostgreSQL 16')).toBe('컬럼 타입 3개를 PostgreSQL에 맞게 바꿉니다(예: VARCHAR2 → VARCHAR)');
    expect(typeLine(0, 'Oracle')).toBe('컬럼 타입은 그대로입니다(같은 DBMS)');
    expect(versionLine('move')).toBe('버전 · 작업 내용은 그대로입니다 · 감사 로그에 남습니다');
    expect(versionLine('clone')).toBe('복제본은 v1 작업 중으로 시작하고 확정 결재를 다시 받습니다 · 감사 로그에 남습니다');
    expect(moveDoneText('타입', '요구사항관리', 4)).toBe('‘타입’을(를) 요구사항관리(으)로 옮겼습니다 · 컬럼 타입 4개 변환 · 감사 로그에 기록');
    expect(moveDoneText('빈', 'X', 0)).toBe('‘빈’을(를) X(으)로 옮겼습니다 · 감사 로그에 기록');
    expect(cloneDoneText('요구사항관리', '복제본', 0, 0)).toBe('요구사항관리에 ‘복제본’을(를) 복제했습니다 — v1 작업 중');
    expect(cloneDoneText('S', 'N', 2, 1)).toBe('S에 ‘N’을(를) 복제했습니다 — v1 작업 중 · 컬럼 타입 2개 변환 · 참조 1개 제외');
    expect(cloneDupText('요구사항관리')).toBe('요구사항관리에 같은 이름의 업무 영역이 있습니다');
    expect(targetsInOrder(['new', 'mid', 'old'])).toEqual(['old', 'mid', 'new']);
  });
  it('참조 줄 — 옮기기는 방향별, 복제는 이음 · 빠짐', () => {
    const base = { refsIn: [], refsOut: [], refsRelink: [], refsKeep: 0, refsLost: 0 };
    expect(refLines({ ...base, mode: 'move' })).toEqual([]);
    expect(refLines({ ...base, mode: 'move', refsIn: ['인사'], refsOut: ['급여'], refsRelink: ['공통'] })).toEqual([
      { text: '이 영역을 참조하는 영역 인사 — 시스템이 달라져 참조가 끊깁니다', danger: true },
      { text: '이 영역이 참조하던 급여 — 원래 시스템에 남아 참조가 끊깁니다', danger: true },
      { text: '이 영역이 참조하던 공통 — 대상 시스템의 복제본으로 다시 잇습니다', danger: false },
    ]);
    expect(refLines({ ...base, mode: 'clone', refsKeep: 2, refsLost: 1 })).toEqual([{ text: '참조 2개는 먼저 복제한 영역으로 다시 잇고, 1개는 빠집니다 — 참조하던 영역을 먼저 복제하면 이어집니다', danger: true }]);
    expect(refLines({ ...base, mode: 'clone', refsKeep: 2 })).toEqual([{ text: '참조 2개는 먼저 복제한 영역으로 다시 잇고', danger: false }]);
    expect(refLines({ ...base, mode: 'clone' })).toEqual([]);
    expect(blockedTypeLine(['A.b X', 'C.d Y', 'E.f Z', 'G.h W'], 'RQ')).toBe('변환 불가 4개 — A.b X, C.d Y, E.f Z 외: RQ에 없는 타입(DBMS 전용 · 시스템 전용 · 매핑 없음)이라 그대로 남습니다. 옮긴 뒤 대상 타입을 고르거나 대용량 문자(L)로 바꾸세요 — ');
  });
});

describe('[BH-system-054][BH-system-055][BH-system-069][BH-system-070][BH-system-072] 보관함 문구', () => {
  it('요약 · 빈 상태 · 다음 행동', () => {
    expect(archSummary(2)).toBe('보관함 2 — 사용 중지 · 삭제한 업무 영역');
    expect(ARCH_EMPTY.all[0]).toBe('보관함이 비어 있습니다');
    expect(ARCH_EMPTY.del).toEqual(['삭제된 업무 영역이 없습니다', '이력 없는 영역을 삭제하면 여기에 30일 동안 남고, 그 뒤 자동으로 영구 삭제됩니다.']);
    expect(archNext(true, false)).toBe('영역 정리는 업무 영역 행 끝 ⋯에서 합니다.');
    expect(archNext(false, true)).toBe('정리가 필요한 영역은 행 끝 ⋯ › [Admin에게 요청]으로 부탁합니다.');
    expect(archNext(false, false)).toBe('');
  });
  it('처리 시각 KST · 남은 날 · 영구 삭제 본문', () => {
    expect(archStamp('2026-12-18T05:03:00Z')).toBe('12/18 14:03');
    expect(archStamp('2026-12-31T16:00:00Z')).toBe('1/1 01:00');
    expect(archStamp('nope')).toBe('');
    expect(daysUntil('2027-01-17', '2026-12-18')).toBe(30);
    expect(daysUntil('2026-12-17', '2026-12-18')).toBe(0);
    expect(daysUntil(null, '2026-12-18')).toBeNull();
    expect(daysUntil('x', '2026-12-18')).toBeNull();
    const b = purgeBody(0, '2027-01-17', 30);
    expect(b.head + b.rest).toBe('지금 영구 삭제하면 되돌릴 수 없습니다. 엔터티 0개와 작업 내용이 모두 지워집니다. 기다리면 2027-01-17(30일 뒤)에 자동으로 영구 삭제됩니다. 감사 로그에는 남습니다.');
    expect(purgeBody(null, '2027-01-17', 0).rest).toBe(' 엔터티와 작업 내용이 모두 지워집니다. 기다리면 2027-01-17(오늘)에 자동으로 영구 삭제됩니다. 감사 로그에는 남습니다.');
    expect(purgeBody(2, null, null).rest).toBe(' 엔터티 2개와 작업 내용이 모두 지워집니다. 감사 로그에는 남습니다.');
  });
  it('완료 알림', () => {
    expect(restoreDoneText('A')).toBe('‘A’을(를) 다시 씁니다');
    expect(reviveDoneText('A')).toBe('‘A’을(를) 되살렸습니다 — 삭제하기 전 그대로입니다 · 감사 로그에 기록');
    expect(purgeDoneText('A')).toBe('‘A’을(를) 영구 삭제했습니다 · 감사 로그에 기록');
    expect(autoPurgedText(['A', 'B'])).toBe('보관 기간(30일)이 지난 삭제 영역 2개를 자동으로 영구 삭제했습니다 — A, B · 감사 로그에 기록');
  });
});

describe('[BH-system-068] Admin에게 정리 요청', () => {
  it('제목 · 안내 · 완료', () => {
    expect(reqTitle('요청', false)).toBe('‘요청’ 삭제 요청');
    expect(reqTitle('요청', true)).toBe('‘요청’ 사용 중지 요청');
    expect(reqBody(false)).toBe('업무 영역 삭제는 Admin만 할 수 있습니다. 요청을 보내면 Admin에게 알림이 가고, Admin이 이 화면에서 확인한 뒤 처리합니다. 삭제한 영역은 30일 동안 보관함에 남아 되살릴 수 있습니다.');
    expect(reqBody(true)).toBe('업무 영역 사용 중지는 Admin만 할 수 있습니다. 요청을 보내면 Admin에게 알림이 가고, Admin이 이 화면에서 확인한 뒤 처리합니다.');
    expect(reqDoneText('요청', 'delete')).toBe('Admin에게 ‘요청’ 삭제 요청을 보냈습니다 · 감사 로그에 기록');
    expect(reqDoneText('요청', 'off')).toBe('Admin에게 ‘요청’ 사용 중지 요청을 보냈습니다 · 감사 로그에 기록');
  });
});

describe('[BH-system-057][BH-system-059][BH-system-060][BH-system-061][BH-system-062][BH-system-063] 모두 옮기기 · 복제', () => {
  it('처리 칸 · 참조 칸 · 확인 경고', () => {
    expect(bulkActionText({ action: 'move', skipWhy: null, why: null })).toEqual({ text: '옮기기' });
    expect(bulkActionText({ action: 'clone', skipWhy: null, why: '확정본' })).toEqual({ text: '복제', sub: '— 확정본 있음 · 확정 결재 다시 받음' });
    expect(bulkActionText({ action: 'skip', skipWhy: REVIEW_BLOCK, why: null })).toEqual({ text: `건너뜀 — ${REVIEW_BLOCK}`, danger: true });
    expect(bulkRefText(0, 0)).toBe('—');
    expect(bulkRefText(2, 1)).toBe('이음 2 · 빠짐 1');
    expect(bulkRefText(2, 0)).toBe('이음 2');
    expect(bulkWarn([{ action: 'move' }, { action: 'clone' }, { action: 'skip' }], '요구사항관리')).toEqual({ n: 2, text: '한 번 더 누르면 2개 영역을 요구사항관리(으)로 처리합니다 — 복제한 1개는 확정 결재를 다시 받습니다.' });
    expect(bulkWarn([{ action: 'move' }], 'X').text).toBe('한 번 더 누르면 1개 영역을 X(으)로 처리합니다.');
    expect(bulkOwnersText(['시험 모델러(외주)', '김모델'])).toBe('담당 시스템도 함께 옮기기 — 시험 모델러(외주), 김모델에게 대상 시스템 담당을 더합니다');
  });
  it('결과 머리 · 남은 영역 · 이름 안내', () => {
    const res = { left: 0, relinked: 0, rows: [{ result: 'ok' }, { result: 'ok' }, { result: 'fail' }, { result: 'skip' }] } as unknown as AreaBulkResult;
    expect(bulkHead(res)).toBe('처리 결과 — 완료 2 · 실패 1 · 건너뜀 1');
    expect(bulkLeftText('일괄원본', 2)).toBe('일괄원본에 남은 업무 영역 2개 — 행 끝 ⋯에서 하나씩 정리한 뒤 시스템을 정리합니다.');
    expect(bulkRenameText('일괄원본', '요구사항관리')).toBe('원래 이름 ‘일괄원본’을 새 시스템에 쓰려면: 이 시스템을 사용 중지한 뒤 [시스템 정보]에서 ‘요구사항관리’의 이름을 바꿉니다(코드는 바꾸지 않습니다).');
  });
});

describe('[BH-system-073] 삭제 · 사용 중지한 시스템', () => {
  it('설정 권한자 안내 · 그 밖 역할 대체 시스템 알림(이름을 모르면 이름만 뺌)', () => {
    expect(sysGoneNote('deleted')).toBe('삭제된 시스템(30일 보관)입니다 — 업무 영역을 열거나 만들 수 없습니다.');
    expect(sysGoneNote('stopped')).toBe('사용 중지한 시스템입니다 — 업무 영역을 열거나 만들 수 없습니다.');
    expect(sysRedirectText('삭제될시스템', 'deleted', '통합ERP')).toBe('요청한 시스템 ‘삭제될시스템’은(는) 삭제됨(30일 보관) — 지금은 ‘통합ERP’을(를) 엽니다');
    expect(sysRedirectText(null, 'deleted', '통합ERP')).toBe('요청한 시스템은 삭제됨(30일 보관) — 지금은 ‘통합ERP’을(를) 엽니다');
    expect(sysRedirectText('X', 'stopped', 'Y')).toBe('요청한 시스템 ‘X’은(는) 사용 중지됨 — 지금은 ‘Y’을(를) 엽니다');
  });
});

void SYS;
