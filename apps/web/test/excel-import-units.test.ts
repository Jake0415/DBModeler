// 사전 엑셀 일괄(SC-13) 1 ~ 4단계 순수 규칙 — 목업 docs/ux/mockups/excel-import.html 그대로의 문구 · 단계 · 상태.
import { describe, expect, it } from 'vitest';
import { DICT_BATCH_HEADER_SPECS } from '@neodb/domain';
import { mapHeaders, pickRow, type HeaderSpec } from '@neodb/rules';
import {
  STEP_NAMES,
  batchFail,
  blankFormName,
  blText,
  crumbText,
  fileProblem,
  fmtSize,
  hintText,
  kindFromParam,
  KINDS,
  mapNote,
  missingText,
  mapOk,
  mapRows,
  mappingOverrides,
  overridesBody,
  modeFromParam,
  nextDisabled,
  nextLabel,
  prevDisabled,
  progressText,
  recentRow,
  roBanner,
  savedText,
  stageOf,
  stepItems,
  type BatchLite,
} from '../src/pages/excel-import/excelRules';

describe('단계 막대 · 하단 바', () => {
  it('[SC-13][BH-excel-import-001] 6단계 이름 · 지금 단계 cur · 지난 단계 done', () => {
    expect(STEP_NAMES).toEqual(['방식·종류', '업로드', '열 매핑', '검증·비교', '결과 검토·보정', '신청']);
    const s = stepItems(3);
    expect(s.map((x) => x.state)).toEqual(['done', 'done', 'cur', '', '', '']);
  });

  it('[BH-excel-import-002] 지난 단계만 돌아가기 — 검증·비교(4) 단계와 검증 중(4단계)에는 돌아가기 없음', () => {
    expect(stepItems(3).map((x) => x.back)).toEqual([true, true, false, false, false, false]);
    expect(stepItems(4).map((x) => x.back)).toEqual([false, false, false, false, false, false]);
    expect(stepItems(5).map((x) => x.back)).toEqual([true, true, true, false, false, false]);
  });

  it('[BH-excel-import-019][BH-excel-import-031][BH-excel-import-035][BH-excel-import-039] 단추 글자 · 흐리게 · 안내', () => {
    expect(nextLabel(1)).toBe('파일 올리기');
    expect(nextLabel(2)).toBe('열 매핑 확인');
    expect(nextLabel(3)).toBe('검증 시작');
    expect(nextLabel(4)).toBe('다음');
    expect(nextLabel(5)).toBe('신청 준비');
    expect(prevDisabled(1)).toBe(true);
    expect(prevDisabled(2)).toBe(false);
    expect(prevDisabled(4)).toBe(true);
    expect(nextDisabled(2, false)).toBe(true);
    expect(nextDisabled(2, true)).toBe(false);
    expect(nextDisabled(4, true)).toBe(true);
    expect(hintText(2, false)).toBe('파일을 선택하세요');
    expect(hintText(2, true)).toBe('');
    expect(hintText(4, true)).toBe('검증이 끝나면 결과 검토로 넘어갑니다');
  });
});

describe('방식 · 종류', () => {
  it('[BH-excel-import-006][BH-excel-import-010] 종류 4개 · 기본 표준용어 · ?kind= 로 열기', () => {
    expect(KINDS.map((k) => k.label)).toEqual(['표준단어', '표준도메인', '표준용어', '코드값']);
    expect(KINDS.find((k) => k.kind === 'term')?.desc).toBe('용어명·도메인·설명 (약어는 계산)');
    expect(kindFromParam(null)).toBe('term');
    expect(kindFromParam('단어')).toBe('word');
    expect(kindFromParam('도메인')).toBe('domain');
    expect(kindFromParam('코드')).toBe('code');
    expect(kindFromParam('엉터리')).toBe('term');
    expect(crumbText('term')).toBe('기관 사전 · 표준용어');
    expect(crumbText('code', 'UP-2026-0007')).toBe('기관 사전 · 코드값 · UP-2026-0007');
  });

  it('[BH-excel-import-007] 단어 · 도메인 · 코드값만 추가 검사 안내', () => {
    expect(KINDS.find((k) => k.kind === 'term')?.note).toBe('');
    expect(KINDS.find((k) => k.kind === 'word')?.note).toContain('영문약어명 중복(W-DUPABBR)·비슷한 약어(W-SIMABBR, 경고)·약어 길이(W-ABBRLEN)');
    expect(KINDS.find((k) => k.kind === 'domain')?.note).toContain('데이터 타입(D-BADTYPE: N·C·V·D·T)');
    expect(KINDS.find((k) => k.kind === 'code')?.note).toContain('코드 그룹별로 한 결재 항목');
    expect(KINDS.find((k) => k.kind === 'code')?.note).toContain('CV-DUP');
  });

  it('[BH-excel-import-004] ?mode=init → 초기 적재 · 기준본 배너', () => {
    expect(modeFromParam('init')).toBe('init');
    expect(modeFromParam(null)).toBe('roundtrip');
    expect(blText('init', null)).toBe('<b>초기 적재</b> — 기준본 없이 새 항목만 등록합니다. 빠짐·충돌 판정은 하지 않습니다.');
  });

  it('[BH-excel-import-003] 왕복 방식 기준본 배너 — 기준본 ID가 있으면 그 기준', () => {
    expect(blText('roundtrip', { baselineId: 'BL-20261116-0905' })).toBe('<b>기준본 BL-20261116-0905</b> — 이 묶음이 고정한 편집용 파일 기준입니다. 이 서버 기록으로 바뀐 것과 빠진 것을 판정합니다.');
    expect(blText('roundtrip', null, null)).toContain('편집용 파일의 숨김 열(항목 ID·버전·기준본)');
  });

  it('[BH-excel-import-014] 빈 양식 파일 이름 = 서버 규칙 KDA표준사전_{종류}_{yyyymmdd-hhmm}_빈양식.xlsx(T-P4-010 F-1267 — 응답에 이름이 없을 때)', () => {
    const at = new Date(2026, 10, 18, 9, 30);
    expect(blankFormName('term', at)).toBe('KDA표준사전_용어_20261118-0930_빈양식.xlsx');
    expect(blankFormName('code', at)).toBe('KDA표준사전_코드값_20261118-0930_빈양식.xlsx');
  });
});

describe('파일 검사', () => {
  it('[BH-excel-import-021] XLSX · XLS · CSV가 아니면 형식 오류', () => {
    const p = fileProblem({ name: '용어.hwp', size: 10 });
    expect(p).toEqual({ kind: 'type', head: '올릴 수 없습니다 — ‘용어.hwp’', tail: 'XLSX · XLS · CSV 파일만 올릴 수 있습니다. 사전에서 내려받은 편집용 엑셀이나 빈 양식을 쓰세요.' });
    expect(fileProblem({ name: 'a.CSV', size: 10 })).toBeNull();
    expect(fileProblem({ name: 'a.xls', size: 10 })).toBeNull();
  });

  it('[BH-excel-import-022] 20MB를 넘으면 크기 오류(문구 = domain dictUploadLimitMessage)', () => {
    const p = fileProblem({ name: 'a.xlsx', size: 21 * 1024 * 1024 });
    expect(p?.kind).toBe('limit');
    expect(p?.head).toBe('올릴 수 없습니다 — 21.0MB');
    expect(p?.tail).toBe('상한 20MB를 넘었습니다. 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.');
    expect(fileProblem({ name: 'a.xlsx', size: 20 * 1024 * 1024 })).toBeNull();
  });

  it('[BH-excel-import-023] 서버가 읽다가 10만 행을 넘으면(FILE_TOO_MANY_ROWS) 상한 배너', () => {
    const msg = '올릴 수 없습니다 — 120,000행 · 상한 10만 행을 넘었습니다(파일 6.1MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.';
    expect(batchFail({ errorCode: 'FILE_TOO_MANY_ROWS', errorMsg: msg })).toEqual({
      kind: 'limit',
      head: '올릴 수 없습니다 — 120,000행',
      tail: '상한 10만 행을 넘었습니다(파일 6.1MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.',
    });
    // 문구가 없으면 IMPORT_ISSUE_CODES 문구
    expect(batchFail({ errorCode: 'CSV_ENCODING_BROKEN', errorMsg: null })).toEqual({ kind: 'file', head: '글자가 깨졌습니다 — CSV를 UTF-8로 저장해 다시 올리세요', tail: '' });
    expect(batchFail({ errorCode: null, errorMsg: null }).head).toBe('파일을 읽을 수 없습니다 — .xlsx로 저장해 다시 올리세요');
  });

  it('[BH-excel-import-024] 크기 표시(KB · MB)', () => {
    expect(fmtSize(38 * 1024)).toBe('38KB');
    expect(fmtSize(100)).toBe('1KB');
    expect(fmtSize(6.1 * 1024 * 1024)).toBe('6.1MB');
  });
});

describe('열 매핑', () => {
  const hm = {
    columns: [
      { index: 0, header: '용어명', key: 'name', status: 'auto' as const },
      { index: 1, header: '표준도메인', key: 'dom', status: 'auto' as const },
      { index: 2, header: '영문약어', key: 'abbr', status: 'auto' as const },
      { index: 3, header: '항목ID', key: '_id', status: 'auto' as const },
      { index: 4, header: '담당자', key: null, status: 'ignored' as const },
    ],
    missing: [],
    req: '2/2',
    legacy: false,
  };

  it('[BH-excel-import-032] 머리글 이름 기준 연결 표 — 자동 · 조회 전용(계산) · 왕복 식별 · 확인 필요 · 구 양식 별칭', () => {
    const rows = mapRows('term', hm, { name: '산출물제출일자', dom: '연월일C8', abbr: 'DLVRBL_SBMT_DATE' });
    expect(rows.map((r) => [r.header, r.example, r.to, r.badge])).toEqual([
      ['용어명', '산출물제출일자', '용어명 *', '자동'],
      ['표준도메인', '연월일C8', '도메인명 *', '자동'],
      ['영문약어', 'DLVRBL_SBMT_DATE', '용어 영문약어명', '조회 전용'],
      ['항목ID', '', '왕복 식별', '왕복 식별'],
      ['담당자', '', '', '확인 필요'],
    ]);
    expect(rows[1]!.alias).toBe(true);
    expect(rows[0]!.alias).toBe(false);
    expect(rows[2]!.calc).toBe(true);
    expect(rows[4]!.pick).toBe(true);
  });

  it('[BH-excel-import-032] 도메인 소수점 길이 열은 ‘합침’', () => {
    const rows = mapRows('domain', { columns: [{ index: 0, header: '소수점길이', key: 'scale', status: 'auto' }], missing: [], req: '3/3', legacy: false }, {});
    expect(rows[0]!.badge).toBe('합침');
  });

  it('[BH-excel-import-032] 요약 안내 — 확인 필요 열 수 · 종류별 안내 · 성공 배너', () => {
    const rows = mapRows('term', hm, {});
    expect(mapNote('term', rows)).toEqual({ badge: '확인 필요 1', text: '담당자 열은 가져오지 않음으로 둡니다' });
    expect(mapNote('code', [])).toEqual({ badge: '묶음 1', text: '코드 그룹 하나가 결재 항목 하나가 됩니다' });
    expect(mapNote('domain', [])).toEqual({ badge: '계산 열 1', text: '파일의 도메인명은 분류+타입+길이와 맞는지만 확인합니다' });
    expect(mapNote('word', [])).toBeNull();
    expect(mapOk('word', 'roundtrip', true)).toBe('필수 항목(단어명·영문약어명·영문명)이 모두 연결됐습니다. 숨김 열(항목 ID)로 사전과 짝을 찾고, 숨김 열이 없는 행은 <b>단어명</b>으로 짝을 찾습니다.');
    expect(mapOk('term', 'init', false)).toBe('필수 항목이 모두 연결됐습니다.');
  });
});

describe('검증 진행', () => {
  it('[BH-excel-import-036] 진행 막대 문구 · 단계 표시(25%마다)', () => {
    expect(stageOf(0)).toBe(0);
    expect(stageOf(30)).toBe(1);
    expect(stageOf(99)).toBe(3);
    expect(progressText(40, 128, 31)).toBe('40 / 128행 확인 · 31% · 업무 규칙');
    expect(progressText(100000, 100000, 100)).toBe('100,000 / 100,000행 확인 · 100% · 완료');
  });

  it('[BH-excel-import-040] 저장 표시 — 묶음 번호 · 임시 저장 시각, 조회 전용이면 ‘조회 전용’', () => {
    expect(savedText({ no: 'UP-2026-0007', updatedAt: '2026-11-16T00:19:00Z' }, true, (iso) => iso.slice(11, 16))).toBe('UP-2026-0007 · 임시 저장 00:19');
    expect(savedText({ no: 'UP-2026-0007', updatedAt: '2026-11-16T00:19:00Z' }, false)).toBe('조회 전용');
    expect(savedText(null, true)).toBe('');
  });
});

describe('최근 업로드 · 조회 전용', () => {
  const b = (o: Partial<BatchLite>): BatchLite => ({
    id: 'b1',
    no: 'UP-2026-0007',
    kind: 'term',
    state: '임시 저장',
    by: 'tmod',
    createdAt: '2026-11-16T00:12:00Z',
    fileName: '용어.xlsx',
    rowsTotal: 128,
    holdLeft: 0,
    docs: [],
    ...o,
  });

  it('[BH-excel-import-015][BH-excel-import-016] 상태 배지 · 보류 배지 · 연결 신청 · 이어서 작업(내 임시 저장 · 보완) / 보기', () => {
    const mine = recentRow(b({}), 'tmod');
    expect(mine.action).toEqual({ label: '이어서 작업', href: '/excel-import?resume=b1' });
    expect(mine.badge).toEqual({ text: '임시 저장', cls: 'b-info' });
    expect(mine.file).toBe('용어 · 128행');
    const other = recentRow(b({ by: 'tda' }), 'tmod');
    expect(other.action).toEqual({ label: '보기', href: '/uploads?b=b1' });
    const fix = recentRow(b({ state: '보완', holdLeft: 2, docs: [{ id: 'REQ-2026-0016' }] }), 'tmod');
    expect(fix.badge).toEqual({ text: '반려·회수 — 보완 필요', cls: 'b-danger' });
    expect(fix.hold).toBe('보류 2 남음');
    expect(fix.doc).toBe('REQ-2026-0016');
    expect(fix.action.label).toBe('이어서 작업');
    expect(recentRow(b({ state: '반영됨' }), 'tmod').badge.cls).toBe('b-success');
    expect(recentRow(b({ state: '취소' }), 'tmod').badge.cls).toBe('');
    expect(recentRow(b({ state: '신청됨' }), 'tmod').action.label).toBe('보기');
  });

  it('[BH-excel-import-040] 조회 전용 배너 문구', () => {
    expect(roBanner('시험 기관 담당자', '사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다')).toBe(
      '<b>조회 전용</b> — 시험 기관 담당자님 역할은 사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다. 파일을 올려 오류를 확인하고 가이드를 내려받을 수는 있지만, 고치기와 신청은 할 수 없습니다. 신청은 DA·모델러에게 요청하세요.',
    );
  });
});

describe('3단계 필수 열 경고(TP3104-02)', () => {
  it('[BH-excel-import-032] 빠진 필수 항목 이름 · 조사(이/가) · 별표 떼기', () => {
    expect(missingText({ dom: '도메인명 *' }, ['dom'])).toBe('필수 항목 ‘도메인명’이 연결되지 않았습니다 — 표에서 그 열을 고르세요');
    expect(missingText({ dg: '분류', len: '길이' }, ['len', 'dg'])).toBe('필수 항목 ‘길이’·‘분류’가 연결되지 않았습니다 — 표에서 그 열을 고르세요');
    expect(missingText({}, ['grp'])).toBe('필수 항목 ‘grp’이 연결되지 않았습니다 — 표에서 그 열을 고르세요');
  });
});

describe('열 매핑 전체 overrides(TP3104-R2-01)', () => {
  const hm = {
    columns: [
      { index: 0, header: '용어명', key: 'name', status: 'auto' as const },
      { index: 1, header: '용어설명', key: null, status: 'ignored' as const },
      { index: 2, header: '담당자', key: 'dom', status: 'override' as const },
      { index: 3, header: '비고', key: null, status: 'ignored' as const },
    ],
    missing: [],
    req: '2/2',
    legacy: false,
  };
  it('서버가 확정한 매핑(머리글만으로 정해지는 연결과 다른 열) + 지금 고른 열 — 지금 고른 값이 앞선다', () => {
    expect(mappingOverrides('term', hm, {})).toEqual({ 1: null, 2: 'dom' });
    expect(mappingOverrides('term', hm, { 3: 'abbr' })).toEqual({ 1: null, 2: 'dom', 3: 'abbr' });
    expect(mappingOverrides('term', hm, { 2: null })).toEqual({ 1: null, 2: null });
    expect(overridesBody({ 2: 'dom', 3: null })).toEqual({ '2': 'dom', '3': null });
  });

  it('같은 키 후보 열이 둘(도메인명 · 표준도메인) — 뒤 열을 직접 고른 확정 매핑은 키가 아니라 열 기준으로 남는다(TP3104-R3-01)', () => {
    const spec = DICT_BATCH_HEADER_SPECS.term as unknown as HeaderSpec;
    const headers = ['용어명', '도메인명', '표준도메인', '비고'];
    const cells = ['용어A', '앞도메인', '뒤도메인', 'ABBR'];
    const lite = (ov: Record<number, string | null>) => {
      const m = mapHeaders(headers, spec, ov);
      return { columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy };
    };
    // 서버가 확정한 매핑: 뒤 열 = dom(override), 앞 열은 duplicate
    const back = lite({ 2: 'dom' });
    expect(back.columns.map((c) => c.status)).toEqual(['auto', 'duplicate', 'override', 'ignored']);
    expect(mappingOverrides('term', back, {})).toEqual({ 2: 'dom' });
    // 다른 열(비고)을 고쳐도 뒤 열 = dom — 미리보기(같은 overrides로 mapHeaders)도 뒤 열 값을 읽는다
    const ov = mappingOverrides('term', back, { 3: 'abbr' });
    expect(ov).toEqual({ 2: 'dom', 3: 'abbr' });
    expect(pickRow(cells, mapHeaders(headers, spec, ov))).toMatchObject({ name: '용어A', dom: '뒤도메인', abbr: 'ABBR' });
    // 지금 앞 열을 dom으로 고르면 지금 고른 열이 앞선다(뒤 열의 확정 연결은 풀림)
    expect(pickRow(cells, mapHeaders(headers, spec, mappingOverrides('term', back, { 1: 'dom' })))).toMatchObject({ dom: '앞도메인' });
    // 거꾸로 — 앞 열을 직접 고른 확정 매핑에서 뒤 열을 고르면 뒤 열(수동 연결 우선 · 지금 고른 값이 앞섬)
    const front = lite({ 1: 'dom' });
    expect(mappingOverrides('term', front, { 2: 'dom' })).toEqual({ 2: 'dom' });
    expect(pickRow(cells, mapHeaders(headers, spec, mappingOverrides('term', front, { 2: 'dom' })))).toMatchObject({ dom: '뒤도메인' });
  });
});
