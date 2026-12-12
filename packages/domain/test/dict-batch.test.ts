import { describe, expect, it } from 'vitest';
import {
  DICT_BATCH_FILE_EXTS, DICT_BATCH_HEADER_SPECS, DICT_BATCH_HELD_STATES, DICT_BATCH_KINDS, DICT_BATCH_LIMITS, DICT_BATCH_MODES, DICT_BATCH_ROWS_LIMIT,
  DICT_BATCH_RULES, DICT_BATCH_STATUSES, DICT_ROW_STATES, DICT_ROW_STATE_META, DICT_BATCH_DRAFT_DAYS, DICT_BATCH_POLL_MS, ERRORS, IMPORT_ISSUE_CODES, IMPORT_NOREL,
  DICT_BATCH_NO_RE, MESSAGES, MODEL_DEF_LIMITS, apprDocKey, baselineId, dictBatchDocTitle, dictBatchGuideRows, dictBatchHoldLeft, dictBatchNo, dictBatchProgress, dictBatchStale,
  dictBatchState, dictBatchStateLabel, dictBatchTokenBody, dictBatchUploadFingerprintBody, dictRowSigBody, dictUploadLimitMessage, decodeRowsCursor, encodeRowsCursor,
  importIssueParams, isDictBatchRule, isOverRowLimit, emptyDictBatchCounts,
} from '../src/index.js';

/**
 * T-P3-101 사전 엑셀 일괄 계약(domain) — 목업 excel-import.html(SC-13) · uploads.html(SC-15) · app.js 1008 ~ 1016 · 1434 ~ 1445 · 07-dict-excel-roundtrip.
 * 추적: ST-R04 · MD-08 · MD-09 · MD-38(계약 부분 — 화면 단언은 104 ~ 107).
 */
describe('사전 엑셀 일괄 — 종류 · 상태 · 분류', () => {
  it('[ST-R04][MD-38] 엑셀 종류는 단어 · 도메인 · 용어 · 코드값 넷(목업 KC) · 방식은 왕복 · 초기 적재', () => {
    expect(DICT_BATCH_KINDS).toEqual(['word', 'domain', 'term', 'code']);
    expect(DICT_BATCH_MODES).toEqual(['roundtrip', 'init']);
  });

  it('[MD-08] 행 분류 10가지 — 목업 ST 키 · 라벨 · 색 · 처리 그대로', () => {
    expect(DICT_ROW_STATES).toEqual(['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing']);
    expect(DICT_ROW_STATE_META.new).toEqual({ label: '신규', tone: 'success', action: '등록 신청' });
    expect(DICT_ROW_STATE_META.same).toEqual({ label: '동일', tone: 'mute', action: '제외' });
    expect(DICT_ROW_STATE_META.waitSame).toEqual({ label: '같은 내용 결재 중', tone: 'info', action: '제외' });
    expect(DICT_ROW_STATE_META.waitDiff).toEqual({ label: '다른 내용 결재 중', tone: 'warning', action: '보류' });
    expect(DICT_ROW_STATE_META.conflict.label).toBe('버전 충돌');
    expect(DICT_ROW_STATE_META.pick).toEqual({ label: '후보 선택', tone: 'warning', action: '선택' });
    expect(DICT_ROW_STATE_META.pre.action).toBe('보류');
    expect(DICT_ROW_STATE_META.err).toEqual({ label: '오류', tone: 'danger', action: '보정' });
    expect(DICT_ROW_STATE_META.missing).toEqual({ label: '파일에서 빠짐', tone: 'mute', action: '무시' });
    expect(DICT_BATCH_HELD_STATES).toEqual(['waitDiff', 'pre']);
    expect(Object.keys(emptyDictBatchCounts())).toEqual([...DICT_ROW_STATES]);
  });

  it('[ST-R04] 저장 상태 → 화면 상태 — 마지막 문서가 이긴다(목업 batchState)', () => {
    expect(DICT_BATCH_STATUSES).toEqual(['reading', 'ready', 'failed', 'submitted', 'discarded']);
    expect(dictBatchState({ status: 'reading', docs: [] })).toBe('검증 중');
    expect(dictBatchState({ status: 'ready', docs: [] })).toBe('임시 저장');
    expect(dictBatchState({ status: 'failed', docs: [] })).toBe('취소');
    expect(dictBatchState({ status: 'discarded', docs: [] })).toBe('취소');
    expect(dictBatchState({ status: 'submitted', docs: [{ step: 'da' }] })).toBe('신청됨');
    expect(dictBatchState({ status: 'submitted', docs: [{ step: 'done' }] })).toBe('반영됨');
    expect(dictBatchState({ status: 'submitted', docs: [{ step: 'done' }, { step: 'rejected' }] })).toBe('보완');
    expect(dictBatchState({ status: 'ready', docs: [{ step: 'withdrawn' }] })).toBe('보완');
    expect(dictBatchStateLabel('보완')).toBe('반려·회수 — 보완 필요');
    expect(dictBatchStateLabel('신청됨')).toBe('신청됨');
  });

  it('[ST-R04] 보류 남음 — 다른 내용 결재 중 + 선행 승인, 이어서 묶음을 만들었거나 임시 저장 · 취소면 0(목업 batchHoldLeft)', () => {
    const counts = { ...emptyDictBatchCounts(), waitDiff: 2, pre: 1 };
    expect(dictBatchHoldLeft({ counts, holdNext: null, state: '신청됨' })).toBe(3);
    expect(dictBatchHoldLeft({ counts, holdNext: 'x', state: '신청됨' })).toBe(0);
    expect(dictBatchHoldLeft({ counts, holdNext: null, state: '임시 저장' })).toBe(0);
    expect(dictBatchHoldLeft({ counts: null, holdNext: null, state: '반영됨' })).toBe(0);
  });

  it('[ST-R04] 진행률 — 묶음 한 행(rows_done / rows_total) · 0 ~ 100 내림, 폴링 1초', () => {
    expect(dictBatchProgress(0, 0)).toBe(0);
    expect(dictBatchProgress(33_333, 100_000)).toBe(33);
    expect(dictBatchProgress(100_000, 100_000)).toBe(100);
    expect(dictBatchProgress(5, 3)).toBe(100);
    expect(DICT_BATCH_POLL_MS).toBe(1000);
    expect(DICT_BATCH_DRAFT_DAYS).toBe(30);
  });
});

describe('사전 엑셀 일괄 — 상한 · 업로드', () => {
  it('[MD-08][F-418] 20MB 그리고 10만 행(데이터 행 — 머리글 제외) · XLSX · XLS · CSV', () => {
    expect(DICT_BATCH_LIMITS.fileBytes).toBe(20 * 1024 * 1024);
    expect(DICT_BATCH_LIMITS.rows).toBe(100_000);
    expect(DICT_BATCH_FILE_EXTS).toEqual(['.xlsx', '.xls', '.csv']);
    // F-418: 읽은 줄 수에서 머리글 줄을 빼고 비교 — 머리글 + 데이터 100,000행은 통과, 100,001행은 막음
    expect(isOverRowLimit({ readRows: 100_001, headerRows: 1 }, DICT_BATCH_LIMITS.rows)).toBe(false);
    expect(isOverRowLimit({ readRows: 100_002, headerRows: 1 }, DICT_BATCH_LIMITS.rows)).toBe(true);
    expect(isOverRowLimit({ readRows: 100_001, headerRows: 1 }, MODEL_DEF_LIMITS.rows)).toBe(false);
  });

  it('[MD-08] 상한 초과 문구 — 목업 576 · 585줄 그대로', () => {
    expect(dictUploadLimitMessage({ rows: 120_000, bytes: 6.1 * 1024 * 1024 })).toBe('올릴 수 없습니다 — 120,000행 · 상한 10만 행을 넘었습니다(파일 6.1MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.');
    expect(dictUploadLimitMessage({ bytes: 21 * 1024 * 1024 })).toBe('올릴 수 없습니다 — 21.0MB · 상한 20MB를 넘었습니다. 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.');
    expect(dictUploadLimitMessage({ bytes: 1024, rows: 10 })).toBeNull();
  });

  it('[MD-08] 업로드 멱등 지문 — 서버가 계산한 해시 + 정규화한 종류 · 방식 · 기준본', () => {
    expect(dictBatchUploadFingerprintBody({ fileSha256: 'AB'.repeat(32), kind: 'term' })).toEqual({ fileSha256: 'ab'.repeat(32), kind: 'term', mode: 'roundtrip', baselineId: null });
    expect(dictBatchUploadFingerprintBody({ fileSha256: 'ab'.repeat(32), kind: 'word', mode: 'init', baselineId: ' BL-20261116-0905 ' })).toEqual({ fileSha256: 'ab'.repeat(32), kind: 'word', mode: 'init', baselineId: 'BL-20261116-0905' });
  });

  it('[ST-R04] 업로드 번호 UP-연도-4자리 · 기준본 BL-날짜-시각', () => {
    expect(dictBatchNo(2026, 7)).toBe('UP-2026-0007');
    expect(dictBatchNo(2026, 12345)).toBe('UP-2026-12345');
    expect(baselineId(new Date(Date.UTC(2026, 10, 16, 0, 5)))).toBe('BL-20261116-0905');
    expect(baselineId(new Date(Date.UTC(2026, 10, 16, 0, 5)), 'a1')).toBe('BL-20261116-0905-a1');
  });
});

describe('사전 엑셀 일괄 — 입력 지문 · 행 서명 · 쪽', () => {
  const t = { fileSha256: 'ab'.repeat(32), kind: 'term' as const, mode: 'roundtrip' as const, baselineId: 'BL-20261116-0905', checkVer: 3, dictRev: 120, fixRev: 4 };
  it('[MD-08] 검증 토큰 본문 — 파일 + 기준본 + 사전 세대 + 검수 기준 판 + 보정 판(07 §4), 키 순서 고정', () => {
    expect(dictBatchTokenBody(t)).toBe('{"baselineId":"BL-20261116-0905","checkVer":3,"dictRev":120,"fileSha256":"' + 'ab'.repeat(32) + '","fixRev":4,"kind":"term","mode":"roundtrip"}');
    expect(dictBatchTokenBody({ ...t, fixRev: 5 })).not.toBe(dictBatchTokenBody(t));
  });

  it('[MD-08] 낡은 제출 — 검수 기준 · 사전이 바뀌면 막고 목업 문구로 알린다', () => {
    expect(dictBatchStale({ checkVer: 3, dictRev: 120 }, { checkVer: 3, dictRev: 120 })).toBeNull();
    expect(dictBatchStale({ checkVer: 3, dictRev: 120 }, { checkVer: 4, dictRev: 121 })).toEqual({ what: 'policy', msg: '검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요' });
    expect(dictBatchStale({ checkVer: 3, dictRev: 120 }, { checkVer: 3, dictRev: 121 })).toEqual({ what: 'dict', msg: '검증한 뒤 사전이 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요' });
    expect(ERRORS.DICT_BATCH_CHANGED.status).toBe(409);
    expect(MESSAGES[ERRORS.DICT_BATCH_CHANGED.key].text).toContain('다시 검증');
  });

  it('[MD-08] 행 서명 본문 — 기준본 · 항목 ID · 버전(서버가 HMAC)', () => {
    expect(dictRowSigBody({ baselineId: 'BL-20261116-0905', itemId: 'T-0412', ver: 2 })).toBe('BL-20261116-0905|T-0412|2');
  });

  it('[ST-R04] 행 쪽 커서 — 순번 키셋 · 깨진 값은 null', () => {
    expect(DICT_BATCH_ROWS_LIMIT).toEqual({ default: 200, max: 1000 });
    expect(decodeRowsCursor(encodeRowsCursor(40))).toBe(40);
    expect(decodeRowsCursor('zz')).toBeNull();
    expect(decodeRowsCursor('-1')).toBeNull();
  });
});

describe('사전 엑셀 일괄 — 머리글 명세(공용 매핑 입력)', () => {
  it('[MD-08] 종류마다 필수 · 구 양식 별칭 · 숨김 왕복 열(항목 ID · 버전 · 기준본 · 행 서명)', () => {
    const { term, word, domain, code } = DICT_BATCH_HEADER_SPECS;
    expect(term.required).toEqual(['name', 'dom']);
    expect(term.aliases['표준도메인']).toBe('dom');
    expect(term.aliases['용어설명']).toBe('desc');
    expect(term.aliases['영문약어']).toBe('abbr');
    expect(word.required).toEqual(['name', 'abbr', 'eng']);
    expect(word.aliases['단어설명']).toBe('desc');
    expect(domain.required).toEqual(['dg', 'type', 'len']);
    expect(domain.aliases['도메인분류명']).toBe('dg');
    expect(domain.aliases['데이터길이']).toBe('len');
    expect(domain.aliases['소수점길이']).toBe('scale');
    expect(code.required).toEqual(['grp', 'v', 'nm']);
    expect(code.aliases['정렬순서']).toBe('ord');
    for (const s of Object.values(DICT_BATCH_HEADER_SPECS)) {
      for (const k of ['_id', '_ver', '_bl', '_sig']) expect(s.keys).toContain(k);
      expect(s.aliases['항목ID']).toBe('_id');
      for (const k of s.required) expect(s.keys).toContain(k);
      for (const k of Object.values(s.aliases)) expect([...s.keys, ...s.legacyKeys, ...Object.keys(s.inverted)]).toContain(k);
    }
  });
});

describe('사전 엑셀 일괄 — 규칙 ID · 오류 가이드(MD-38)', () => {
  it('[MD-38] 규칙 ID 체계 W- · D- · T- · CV- · X- · P- 와 목업 RULES · GUIDE 문구', () => {
    expect(Object.keys(DICT_BATCH_RULES).every(isDictBatchRule)).toBe(true);
    expect(isDictBatchRule('Q-ZZ')).toBe(false);
    expect(DICT_BATCH_RULES['D-NOTFOUND']).toEqual({ label: '도메인 없음', guide: '사전에 있는 도메인명으로 바꾸세요(예: 연월일C8). 새 도메인이면 도메인 양식으로 먼저 신청합니다', field: 'dom' });
    expect(DICT_BATCH_RULES['X-ZERO'].label).toBe('엑셀이 앞자리 0 제거');
    expect(DICT_BATCH_RULES['W-SIMABBR'].guide).toContain('경고(신청 가능)');
    expect(DICT_BATCH_RULES['T-ABBRLEN'].field).toBe('name');
    for (const [id, r] of Object.entries(DICT_BATCH_RULES)) {
      expect(r.label, id).not.toBe('');
      expect(r.guide, id).not.toBe('');
    }
  });

  it('[MD-38] 오류 · 수정 가이드 행 — 원본 행 번호 · 오류 칸 · 규칙 · 사유 · 고치는 법(오류 행만, 행 순서)', () => {
    const rows = [
      { r: 12, st: 'err' as const, rule: 'D-NOTFOUND', bad: 'dom', why: "도메인 '연월일C9' 없음" },
      { r: 3, st: 'new' as const, rule: null, bad: null, why: '신규' },
      { r: 4, st: 'err' as const, rule: 'T-SPACE', bad: 'name', why: '용어명에 공백' },
    ];
    expect(dictBatchGuideRows('term', rows)).toEqual([
      { row: 4, col: '용어명', rule: 'T-SPACE', label: '이름 공백', why: '용어명에 공백', guide: DICT_BATCH_RULES['T-SPACE'].guide },
      { row: 12, col: '도메인명', rule: 'D-NOTFOUND', label: '도메인 없음', why: "도메인 '연월일C9' 없음", guide: DICT_BATCH_RULES['D-NOTFOUND'].guide },
    ]);
  });
});

describe('가져오기 문제 코드 — F-396 · 사전 파일 오류', () => {
  it('[F-396] 정의서 참조 경고 9종 + PK 없음이 domain IMPORT_ISSUE_CODES에 있다(문구 · 코드 그대로)', () => {
    expect(IMPORT_ISSUE_CODES.NO_PK_TABLE).toMatchObject({ lv: 'warn', whole: false, msg: '{table}에 PK가 없습니다' });
    for (const c of ['REF_PAIR_INCOMPLETE', 'REF_TABLE_NOT_FOUND', 'REF_COLUMN_NOT_FOUND', 'REF_NOT_PK', 'REF_TYPE_MISMATCH', 'REF_TYPE_UNKNOWN', 'REF_PARTIAL_PK', 'REF_OTHER_UNAVAILABLE', 'REF_OTHER_NOT_TAKEN'] as const) {
      expect(IMPORT_ISSUE_CODES[c].lv, c).toBe('warn');
      expect(IMPORT_ISSUE_CODES[c].msg.endsWith(IMPORT_NOREL), c).toBe(true);
    }
    expect(importIssueParams('REF_PARTIAL_PK')).toEqual(['parent', 'count', 'missing']);
  });

  it('[MD-08] 사전 파일 오류 — 행 상한 · CSV 글자 깨짐(파일 전체 막음)', () => {
    expect(IMPORT_ISSUE_CODES.FILE_TOO_MANY_ROWS).toMatchObject({ lv: 'err', whole: true });
    expect(importIssueParams('FILE_TOO_MANY_ROWS')).toEqual(['rows', 'size']);
    expect(IMPORT_ISSUE_CODES.CSV_ENCODING_BROKEN).toMatchObject({ lv: 'err', whole: true });
  });
});

describe('엑셀 일괄 결재 문서 종류', () => {
  it('[MD-08] 업무 키 dict:batch:<묶음>:<부분> — 같은 묶음 두 번 제출 막음(바구니 키와 겹치지 않음)', () => {
    expect(apprDocKey({ type: 'dict', batch: 'UP-2026-0007', part: 0 })).toBe('dict:batch:UP-2026-0007:0');
    expect(apprDocKey({ type: 'dict', basket: 'b1' })).toBe('dict:b1');
  });
  it('[MD-08] 문서 제목 — 파일 이름이 아니라 묶음 번호(목업 excel-import 1026 · T-P4-010 정정 · F-1294)', () => {
    expect(dictBatchDocTitle('term', 120, 'UP-2026-0012')).toBe('엑셀 일괄 — 용어 120건 (UP-2026-0012)');
    expect(dictBatchDocTitle('code', 5, 'UP-2026-0013', 2)).toBe('엑셀 일괄 — 코드값 5건(항목 2) (UP-2026-0013)');
    // 원본 열람 권한 없는 결재자에게 파일명(개인정보가 들 수 있음)을 드러내지 않게 — 괄호 안은 묶음 번호 꼴
    expect(dictBatchDocTitle('word', 2, dictBatchNo(2026, 7))).toMatch(/\(UP-2026-0007\)$/);
    expect(dictBatchDocTitle('word', 2, dictBatchNo(2026, 7)).match(/\(([^)]+)\)$/)![1]).toMatch(DICT_BATCH_NO_RE);
  });
  it('[TP3101-04] 코드값은 한 문서 안에서 코드 그룹 하나 = 결재 항목 하나 — 행 수와 항목 수가 다르면 제목에 (항목 m)(목업 1025)', () => {
    expect(dictBatchDocTitle('code', 5, 'a.csv', 2)).toBe('엑셀 일괄 — 코드값 5건(항목 2) (a.csv)');
    expect(dictBatchDocTitle('term', 3, 'a.csv', 3)).toBe('엑셀 일괄 — 용어 3건 (a.csv)');
  });
});
