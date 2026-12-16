import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const routes = {
  home: '/', dictionary: '/dictionary', 'dict-history': '/dict-history',
  'excel-import': '/excel-import', 'dict-grid': '/dict-grid', 'domain-groups': '/domain-groups',
  rules: '/rules', datatypes: '/datatypes', 'std-common': '/std-common', uploads: '/uploads',
  candidates: '/candidates', approvals: '/approvals', 'db-catalog': '/db-catalog',
  system: '/system', model: '/model', standardize: '/standardize', 'term-wizard': '/term-wizard',
  'import-excel': '/import-excel', import: '/import', ddl: '/ddl', outputs: '/outputs',
  settings: '/settings', audit: '/audit', 'ops-status': '/ops-status',
  maintenance: '/maintenance', mypage: '/mypage', login: '/login', error: '/error',
};

// 목업 예시 이름 — e2e/states/mock-data.ts가 같은 파일로 API 데이터를 만든다(T-P2-G6F13)
const here0 = dirname(fileURLToPath(import.meta.url));
export const MOCK = JSON.parse(readFileSync(resolve(here0, '../e2e/states/mock-names.json'), 'utf8'));

// 제목과 상태 판별 요소. 각 배열의 순서는 screen-manifest의 상태 순서다.
// 문자열 안 {doc} · {snap}은 준비한 문서 id로 바뀐다(state-check.ts fill).
const screens = {
  home: ['홈', [['오늘 할 일'], ['내 신청'], ['내 결재']]],
  dictionary: ['표준 사전', [['최근 변경', MOCK.doneWord], [], [], ['‘산출’ 검색', MOCK.doneWord]]],
  // 2 = ?unpub=1(목업 51 · 70줄): 기간이 ‘직전 공표 이후’로 바뀌고 목록 머리에 그 글이 나온다
  'dict-history': ['표준 사전 변경 내역', [['전체'], ['직전 공표 이후 · 최근 순']]],
  // 3 · 4는 준비한 신청된 묶음(DA 차례) — 3 신청된 묶음 열람 · 4 반영본 확인은 최종 승인 전이라 ‘아직 반영 완료 아님’(목업 예시 문서 REQ-2026-0016도 DA 차례, 519줄)
  'excel-import': ['사전 엑셀 일괄', [['가져오는 방식 · 종류 고르기'], ['신청'], [`{resume} · ${MOCK.excelFile}`, '신청된 묶음은 조회 전용'],
    ['{verify}는 아직 반영 완료된 묶음이 아닙니다', '반영본 확인은 최종 승인 뒤에 할 수 있습니다']]],
  'dict-grid': ['직접 등록', [['단어'], ['바구니']]],
  'domain-groups': ['도메인 그룹 · 분류', [['그룹 추가', '분류 추가 신청'], ['분류 추가 신청']]],
  rules: ['검수 기준', [['현재 기준', '사전 규칙'], ['현재 기준', '조회 전용']]],
  datatypes: ['데이터 타입 · 축약명', [['타입 등록'], ['타입 추가 요청'], ['요청 내용으로 채운 등록 창이 열립니다']]],
  'std-common': ['공통표준 · 행정표준코드', [['행정표준코드']]],
  uploads: ['업로드 이력', [['전체'], []]],
  candidates: ['후보 큐', [['상태는 연결된 결재 문서를 따릅니다'], ['상태는 연결된 결재 문서를 따릅니다']]],
  // 2 ~ 5는 문서 상세 패널 안에서 확인한다(stateOptions.scoped — TPG6B15-07)
  approvals: ['결재함', [['대기함'], [], [], [], []]],
  'db-catalog': ['DB 카탈로그', [[['button', '추출 SQL 내려받기']], [], [], ['수집 원천 관리'], [], [], ['모델 비교', '확정본'], ['모델 비교', '작업본'], [],
    // C3(12-c3-contract §6, T-P5-201 수정 1): 10 DDL 미리보기 · 11 모델로 가져오기 창 · 12 가져오기 숨김 · 13 보관 · 14 보관 권한 없음
    ['미리보기 — 아직 저장하지 않았습니다', 'DDL 파일'], [['heading', '모델로 가져오기'], '대상 업무 영역'],
    ['DB에만 있는 테이블', '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람'], ['삭제한 시스템 보관 · 읽기 전용'], ['삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다']]],
  system: ['요구사항관리', [['업무 영역', MOCK.rq, MOCK.risk]]],
  model: ['업무 영역 요약', [
    [MOCK.rq, '모델 검증'], [MOCK.risk, '검토 중'], ['{snap} · v4 확정본'],
    ['미준수 해결 후', '저장·확정 신청·판정 기록이 되지 않습니다'],
  ]],
  // 4 리스크(대상 없음): 목업 standardize.html 304줄 — v2 확정 결재 중이라 조회 전용(‘대상 없음’은 상태 이름일 뿐 화면 글이 아니다)
  standardize: ['표준 맞추기', [[MOCK.rq], [MOCK.exAttr], [], ['확정 결재 중이라 고칠 수 없습니다']]],
  'term-wizard': ['용어 자동분석', [['대상 선택'], ['대상 선택']]],
  'import-excel': ['모델 엑셀 가져오기(정의서)', [['엑셀 파일을 올립니다'], ['검사 · 미리보기', '막는 오류가 있는 테이블']]],
  import: ['가져오기', [['DDL']]],
  // DBMS 비교(BH-ddl-028 ~ 031)는 P5 — 화면이 버튼을 두지 않는다(apps/web DdlPage.tsx 5줄 · D-091 덧붙임 8)
  ddl: ['DDL 출력', [['출력 전 점검']]],
  outputs: ['산출물', [['테이블 정의서']]],
  settings: ['설정', [['기관 정보'], ['시스템 등록'], ['Admin', '역할 변경 요청']]],
  audit: ['감사 로그', [[['combobox', '기간']]]],
  'ops-status': ['시스템 상태', [['정상', '서비스'], ['주의', '열린 알림'], ['장애', '서비스'], ['확인 안 됨'], ['다시 시도']]],
  mypage: ['마이페이지', [['계정'], ['신청번호', '{doc}'], ['알림 받기']]],
  login: ['로그인', [['ID와 비밀번호를 입력하세요.'], ['세션이 만료됐습니다.'], ['SSO']]],
  error: ['', [
    ['403 · 권한 없음', 'Admin'], ['404 · 찾을 수 없음', ['button', '검색으로 찾기'], ['button', '이전 화면']],
    ['500 · 일시적인 오류'], ['점검 중', ['button', '다시 시도']], ['공동 편집 중이던 업무 영역'],
    ['세션 만료'], ['500 · 일시적인 오류', '오류 ID:', '오류 ID 복사'],
  ]],
};

const errorHeadings = [
  '이 화면을 볼 권한이 없습니다', '찾는 화면이나 문서가 없습니다', '요청을 처리하지 못했습니다',
  '서비스 점검 중입니다', '로그아웃되었습니다', '30분 동안 입력이 없어 세션이 만료됐습니다',
  '요청을 처리하지 못했습니다',
];

// 권한 ID, 목업 액션 이름, 거부 시 표시 방식, 범위 순서다.
export const actions = {
  dictionary: [['dict.request', '등록 신청', 'hidden'], ['dict.publish', '제정차수 공표', 'hidden']],
  // 이름이 ‘공표 (미공표 n건)’으로 바뀌고 변경 종류 칩에도 ‘공표’가 있어 목업과 같은 id로 본다
  'dict-history': [['dict.publish', '#b-pub', 'hidden']],
  'domain-groups': [['dict.group', '#b-gadd', 'hidden']],
  rules: [['rules.edit', '저장 영향 확인', 'hidden']],
  datatypes: [['type.add', '타입 등록', 'hidden'], ['type.request', '타입 추가 요청', 'hidden']],
  'std-common': [['dict.common', '코드값 보완', 'hidden']],
  candidates: [['cand.decide', '반려', 'hidden']],
  'db-catalog': [
    ['dbcat.collect', '추출 SQL 내려받기', 'disabled', 'system'],
    ['dbcat.collect', '파일 고르기', 'disabled', 'system'],
    ['dbcat.source', '원천 관리', 'hidden'],
  ],
  system: [['area.create', '새 업무 영역', 'hidden', 'system'], ['area.manage', '사용 중지 · 삭제', 'hidden']],
  model: [['model.edit', '모델 편집', 'hidden', 'system'], ['model.submit', '모델 확정 신청', 'hidden', 'system']],
  standardize: [['model.edit', '표준 맞추기 적용', 'hidden', 'system']],
  settings: [['users', '사용자 등록', 'hidden'], ['settings', '시스템 등록', 'hidden']],
};

// db-catalog.html의 탭 ID 대신 접근성 이름과 각 패널의 고유 열/동작을 사용한다.
const catalogPanels = {
  '수집': 'DBA가 실행해 CSV 3개로 저장',
  '수집 이력': ['columnheader', '수집 시각'],
  '테이블 · 컬럼': ['columnheader', '행 수(추정)'],
  '모델 비교': ['columnheader', '다른 항목 · 사유'],
  '표준 준수': ['columnheader', '표준 용어 · 도메인 타입'],
};

const docPanel =['complementary', '결재 문서'];
const docGone = '문서를 찾을 수 없습니다';
const selectedTab = '[role=tab][aria-selected=true]';
const AUDIT_HEADS = ['일시', '사용자', '종류', '대상', '내용 (전 → 후)', '사유', 'IP'];
/** 감사 표(#ab)에서 열마다 칸 글(칸 자체 또는 칸 안 배지)이 정확히 같은 첫 행 — { 열 머리: 글 } (F-1521) */
const auditRow = (cells) => `#ab > tr${Object.entries(cells).map(([head, text]) => {
  const n = AUDIT_HEADS.indexOf(head) + 1;
  if (!n) throw new Error(`감사 표에 없는 열: ${head}`);
  const t = `:text-is(${JSON.stringify(text)})`;
  return `:has(td:nth-child(${n})${t}, td:nth-child(${n}) ${t})`;
}).join('')} >> nth=0`;
const NOTIFY_KINDS = ['결재 요청 (내 차례)', '내 신청 결과 (승인·반려·회수)', '참조', '후보 등록·처리 결과', '긴 작업 완료 (엑셀 검증·산출물)', '표준 재검토 가능 · 공동 편집 충돌'];
const stateOptions = {
  'MS-db-catalog-1': { setup: 'catalog-with-snapshot', history: ['button', '테이블 보기'] },
  // T-P5-G6F2: 시드에는 원천 · 판이 없다 — 목업처럼 판이 있는 상태는 관리자가 원천 · 판을 준비한다(catalog-setup)
  'MS-db-catalog-2': { setup: 'catalog-with-snapshot', tab: '수집 이력' },
  'MS-db-catalog-3': { setup: 'catalog-with-snapshot', tab: '테이블 · 컬럼' },
  'MS-db-catalog-5': { setup: 'catalog-without-snapshot', tab: '수집' },
  'MS-db-catalog-6': { setup: 'catalog-without-snapshot', history: '아직 수집한 판이 없습니다' },
  'MS-db-catalog-7': { setup: 'catalog-with-snapshot' },
  // ‘다름만’은 목업 상태 이름(app.js 상태 목록) — 화면에서는 구분 필터의 [다름] 칩이 눌림(목업 db-catalog.html 212줄 MK.diff ‘다름’ · mf=diff)
  'MS-db-catalog-8': { setup: 'catalog-with-snapshot', pressed: [['구분 필터', '다름']] },
  'MS-db-catalog-9': { setup: 'catalog-with-snapshot', tab: '표준 준수' },
  // C3 — 목업 demo=ddl(예시 DDL 채우기는 목업 데모, BH-db-catalog-057 제외)의 실제 경로: 원천에 .sql을 올려 미리보기
  'MS-db-catalog-10': { setup: 'catalog-without-snapshot' },
  // C3 — 목업 imp=RQMS.CD_M(주소로 창 열기)의 실제 경로: 판의 ‘DB에만 있는 테이블’에서 고르고 [모델로 가져오기]
  'MS-db-catalog-11': { setup: 'catalog-with-snapshot', pick: ['QA_TABLE 고르기'] },
  'MS-db-catalog-12': { setup: 'catalog-with-snapshot' },
  // 보관 화면 제목(목업 db-catalog.html 89줄 ‘DB 카탈로그 보관’)
  'MS-db-catalog-13': { heading: 'DB 카탈로그 보관' },
  'MS-db-catalog-14': { heading: 'DB 카탈로그 보관' },
  // F-238 — 두 상태는 화면 경로의 영역 이름으로 가른다(준비한 두 영역 · 담당 ERP)
  'MS-term-wizard-1': { scoped: [['#crumb-area', [MOCK.rq]]] },
  'MS-term-wizard-2': { scoped: [['#crumb-area', [MOCK.hr]]] },
  'MS-login-2': { loginReturn: { screen: '모델', url: '/model?area=rq' } },
  'MS-error-1': { links: [['역할 변경 요청', `/mypage?${new URLSearchParams({ req: 'Admin', what: '설정' })}#profile`], ['홈으로', '/']] },
  'MS-error-2': { links: [['홈으로', '/']] },
  'MS-error-3': { links: [['다시 시도', '/']] },
  'MS-error-5': { links: [['다시 로그인', '/login']] },
  'MS-error-6': { links: [['다시 로그인하고 이어서 작업', `/login?${new URLSearchParams({ expired: '1', from: '/model?area=rq' })}`]] },
  // 500으로 실패한 요청이 넘긴 요청 ID(rid) — 목업 표본 값(error.html 40줄). 값이 없으면 앱은 오류 ID 줄을 그리지 않는다(T-P1-16f)
  'MS-error-7': { query: { rid: 'E-20261118-7F3A' } },
  // ── 목업 예시 데이터 상태(T-P2-G6F13 — e2e/states/mock-data.ts가 API로 만든다) ──
  // 결재 문서는 상세 패널(aside ‘결재 문서’) 안에서 종류 · 단계 · 상태를 본다. 없는 문서 안내에도 번호가 나오므로 그 안내가 없음도 본다(TPG6B15-07)
  // D-091 덧붙임 13 — P3 배정 기능을 보는 상태(사전 엑셀 일괄 · 편집용 내려받기)는 fixme — 최근 변경(MS-dictionary-1)은 T-P3-009 병합으로 실행(F-970)
  'MS-approvals-2': { scoped: [[docPanel, ['{doc}', '사전 신청', '엑셀 일괄']]], absent: [docGone] },
  // #download로 열린 내려받기 메뉴(목업 dictionary.html 50 ~ 52 · 445줄)
  'MS-dictionary-3': { scoped: [['#dl-menu', ['편집용 엑셀 — 현재 검색 결과', '편집용 엑셀 — 기관 사전 전체', '빈 양식']]] },
  // 준비한 묶음의 상세 패널 — 번호 · 파일 이름
  'MS-uploads-2': { scoped: [['#pn-up', ['{b}', MOCK.excelFile]]] },
  'MS-excel-import-3': { absent: ['업로드를 찾을 수 없거나'] },
  'MS-excel-import-4': { absent: ['업로드를 찾을 수 없거나'] },
  // 결재선의 현재 단계(aria-current="step")가 3은 DA 승인, 4는 최종 승인(TPG6F13-01)
  'MS-approvals-3': { scoped: [[docPanel, ['{doc}', '모델 확정', MOCK.risk, 'v2 모델 보기', '내 차례']]], currentStep: [docPanel, 'DA 승인'], absent: [docGone] },
  'MS-approvals-4': { scoped: [[docPanel, ['{doc}', '사전 신청', MOCK.finalDomain, '내 차례']]], currentStep: [docPanel, '최종 승인'], absent: [docGone] },
  'MS-approvals-5': { scoped: [[docPanel, ['{doc}', '사전 신청', MOCK.doneWord, '완료']]], absent: [docGone] },
  // 미준수 해결 후 예시는 조회 전용 — 모델 머리의 [확정 신청](목업 model.html 45 · 487줄)이 보이고 흐림이다(TPG6F13-02)
  'MS-model-4': { blocked: [['#confirm-btn', 'dim'], ['모델 편집', 'hidden-or-dim']] },
  // 예외 필터가 눌려 있고 결과 표의 모든 행 상태가 ‘예외’(TPG6F13-04)
  'MS-standardize-2': { pressed: [['판정 상태', '예외']], rows: { table: '진단', has: [MOCK.exAttr], every: ['상태', '예외'] }, absent: [MOCK.keepAttr] },
  // 가져오기 완료 문구는 가져오기 띠(목업 standardize.html 42줄 #from-import) 안에서(TPG6F13-04)
  'MS-standardize-3': { scoped: [['#from-import', ['가져오기가 끝나 열었습니다', `가져온 구조를 ‘${MOCK.rq}’ 영역`]]] },
  // ‘산출’ 검색 결과 표에 검색 대상이 있고, 모든 행의 이름 또는 영문약어가 ‘산출’로 시작한다(목업 두 글자 접두 검색 — TPG6F13-04)
  'MS-dictionary-4': { rows: { table: '영문명·설명', has: [MOCK.doneWord], prefix: [['이름', '영문약어'], '산출'] } },
  // 열린 도메인 신청 폼 — 바구니 안에 도메인 폼 고유 입력란(목업 dictionary.html 137 · 141줄, TPG6F13-03)
  'MS-dictionary-2': {
    scoped: [[['complementary', '바구니 · 신청하기'], [['group', '새 항목 종류'], ['combobox', '도메인 그룹 *'], ['combobox', '논리 타입 *']]]],
    pressed: [['새 항목 종류', '도메인']],
  },
  // 시험 계정(tmulti)의 기본 시스템은 담당 ERP — 목업 kim의 기본 RQMS 자리(README)
  'MS-system-1': { heading: '통합ERP', system: 'ERP' },
  // ── 각 상태 영역 전부를 단언(TP4G6S6-01 · D-094 §6) — 대표 문구만으로 통과하지 않게 ──
  // DA 감사 표: 열 머리 7개(목업 audit.html 37줄) · 목록 머리 · 기록 행. 목록은 50건씩 이어 받아 앞 시험의 기록에 밀리지 않는
  // 방금 한 DA 로그인 기록(맨 위 행)으로 본다 — 결재 기록 행은 다른 시험의 로그인 기록에 밀려 첫 50건 밖으로 나갈 수 있다
  // 사용자 · 종류는 같은 행의 각 열 칸(F-1521 — tbody 전체에서 따로 찾으면 다른 행끼리도 통과). 열 번호는 AUDIT_HEADS 순서
  'MS-audit-1': {
    scoped: [
      ['#content table', AUDIT_HEADS.map((h) => ['columnheader', h])], ['#alh', ['최근 30일 · 최근 순']],
      [auditRow({ 사용자: '시험 DA', 종류: '로그인' }), [['cell', '시험 DA'], ['cell', '로그인']]],
    ],
    rows: { table: '내용 (전 → 후)', has: ['시험 DA'] },
  },
  // SSO 실패 배너와 오류 ID(목업 login.html 58줄 표본 값 — 앱은 IdP가 넘긴 err가 있을 때만 그린다, MS-error-7과 같은 방식)
  'MS-login-3': { query: { err: 'E-20261118-SSO1' }, scoped: [['.banner.danger', ['SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.', '오류 ID E-20261118-SSO1']]] },
  // 프로필 읽기 전용 칸(목업 mypage.html 37 ~ 49줄)
  'MS-mypage-1': {
    scoped: [
      [selectedTab, ['프로필']],
      [['tabpanel', '프로필'], [['heading', '계정'], '조회 전용', ['textbox', '회사명'], ['textbox', '부서명'], ['textbox', '이름'], ['textbox', 'ID'], ['heading', '역할'], ['button', '역할 변경 요청']]],
      ...['company', 'org', 'name', 'id'].map((f) => [`#p-${f}[readonly]`, []]),
    ],
  },
  // 내 신청 요약과 행(목업 mypage.html 53 ~ 54 · 153줄)
  'MS-mypage-2': {
    scoped: [
      [selectedTab, ['내 신청']],
      ['#mine-sum', ['내 신청', '진행 중', '보완 필요', '완료', '최근 신청 순']],
      [['tabpanel', '내 신청'], ['신청번호', '유형', '제목', '현재 단계', '신청일'].map((h) => ['columnheader', h])],
      ['#mine-body', ['{doc}', MOCK.doneTitle, ['link', '{doc} 열기']]],
    ],
    rows: { table: '신청번호', has: [MOCK.doneTitle] },
  },
  // 알림 설정 표 — 종류 6개 · 앱 알림 · 메일(목업 mypage.html 71 ~ 72줄, app.js NOTIFY_KINDS)
  'MS-mypage-3': {
    scoped: [
      [selectedTab, ['알림 설정']],
      [['tabpanel', '알림 설정'], [
        '알림 받기', ...['종류', '앱 알림', '메일'].map((h) => ['columnheader', h]),
        ['checkbox', `${NOTIFY_KINDS[0]} 앱 알림`], ['checkbox', `${NOTIFY_KINDS[0]} 메일(정책상 필수)`],
        ['checkbox', `${NOTIFY_KINDS[1]} 앱 알림`], ['checkbox', `${NOTIFY_KINDS[1]} 메일`],
        ...NOTIFY_KINDS.slice(2).map((k) => ['checkbox', `${k} 앱 알림`]),
      ]],
    ],
    rows: { table: '앱 알림', has: NOTIFY_KINDS },
  },
  // 활성 시스템 탭과 내용(목업 settings.html 98줄 ~ — DBMS · 명명 · 타입 · 컬럼 · 결재 · 업무 영역, 시스템 컬럼 4개)
  'MS-settings-2': {
    scoped: [
      [selectedTab, ['시스템']],
      [['tabpanel', '시스템'], [
        ['combobox', '설정할 시스템 고르기'], ['button', '시스템 정보'], ['button', '시스템 등록'], ['heading', 'DBMS · 명명'],
        ['combobox', 'DBMS'], ['textbox', '테이블'], ['textbox', 'PK'], ['textbox', 'FK'], ['heading', '타입 · 컬럼'], ['heading', '결재 · 업무 영역'],
        // 결재 · 업무 영역 내용(F-1522 — 목업 settings.html 121 ~ 123줄): 제목만 남고 승인 설정 · 영역 목록이 사라지면 실패
        '모델 확정 최종 승인', '이 시스템의 업무 영역별 모델 확정에 기관 담당자 승인 추가', '새 영역은 시스템 홈에서 만듭니다',
      ]],
      ['#fin-model input[type=checkbox]', []],
      // 영역 목록 칸이 그려짐(배지 또는 ‘업무 영역이 없습니다’ — 빈 칸이면 보이지 않아 실패) + [추가]. 준비 영역은 ERP에만 있어(mock-data.ts) 기본 RQMS의 배지 수는 보지 않는다
      ['#sys-areas', []], ['#sys-area-add', []],
    ],
    rows: { table: '컬럼명', has: ['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID'] },
  },
  // Admin 아님 → 403 화면의 링크(MS-error-1과 같은 주소)
  'MS-settings-3': { links: [['역할 변경 요청', `/mypage?${new URLSearchParams({ req: 'Admin', what: '설정' })}#profile`], ['홈으로', '/']] },
};

/**
 * 준비 데이터가 필요한 상태와 주소 자리 — 값은 e2e/states/mock-data.ts MockIds의 열쇠(area · doc · snap).
 * 목업 주소에 같은 이름의 값(area=rq · doc=REQ-… · snap=REQ-…)이 있으면 지우고 실행 때 준비한 id를 넣는다.
 * 빈 객체 = 주소 자리는 없지만 준비한 데이터(기관 사전 · 영역)를 본다.
 */
export const mockIds = {
  'MS-approvals-2': { doc: 'excel' }, 'MS-approvals-3': { doc: 'risk-v2' },
  'MS-approvals-4': { doc: 'final-turn' }, 'MS-approvals-5': { doc: 'done' },
  'MS-model-1': { area: 'rq' }, 'MS-model-2': { area: 'risk' }, 'MS-model-3': { area: 'rq', snap: 'rq-v4' }, 'MS-model-4': { area: 'rq' },
  'MS-standardize-1': { area: 'rq' }, 'MS-standardize-2': { area: 'rq' }, 'MS-standardize-3': { area: 'rq' }, 'MS-standardize-4': { area: 'risk' },
  'MS-term-wizard-1': { area: 'rq' }, 'MS-term-wizard-2': { area: 'hr' },
  'MS-system-1': {}, 'MS-dictionary-1': {}, 'MS-dictionary-4': {},
  // 모델 엑셀 가져오기 — 담당 시스템(ERP)이 준비된 뒤에 연다(앞 상태 시험이 만든 시스템에 기대지 않음, D-091 덧붙임 21)
  'MS-import-excel-1': {}, 'MS-import-excel-2': {},
  // 목업 예시 자료(rq 영역)를 스스로 준비 — 앞 상태가 만든 영역에 기대지 않게(D-091 덧붙임 8)
  'MS-ddl-1': { area: 'rq' }, 'MS-outputs-1': { area: 'rq' },
  // 신청된 엑셀 일괄 묶음의 업로드 번호(UP-…)
  'MS-excel-import-3': { resume: 'excel' }, 'MS-excel-import-4': { verify: 'excel' }, 'MS-uploads-2': { b: 'excel' },
  // 내 신청 행 — 준비한 완료 문서(신청자 tmulti, a5dd62ac)
  'MS-mypage-2': { doc: 'done' },
};

const entry = {
  // D-091 덧붙임 21: 목업 [오류가 있는 예시]는 데모 전용(BH-import-excel-013 exempt) — 실제 경로로 막는 오류가 있는 파일을 올린 뒤(upload) [다음]
  'MS-import-excel-2': ['다음: 검사 · 미리보기'],
  'MS-db-catalog-4': ['원천 관리'],
  'MS-db-catalog-11': ['모델로 가져오기 (1)'],
};

// 진입 전에 올릴 시험 파일(e2e/states/state-check.ts UPLOADS) — 막는 오류가 있는 정의서(e2e/fixtures/model-def-data.ts badRows)
const upload = { 'MS-import-excel-2': 'bad-def', 'MS-db-catalog-10': 'catalog-ddl' };

// 목업 RQMS 상태를 ERP로 바꿔 여는 행(모델 · 표준 맞추기는 mockIds가 준비한 같은 이름 영역을 연다 — TPG6B15-08)
const erpEquivalent = new Set([
  'MS-db-catalog-1', 'MS-db-catalog-2', 'MS-db-catalog-3', 'MS-db-catalog-7', 'MS-db-catalog-8', 'MS-db-catalog-9',
  // C3 수집 · 가져오기 상태 — 목업 RQMS는 시험 겸임(tmulti)의 담당 밖이라 수집 · 가져오기가 흐려진다 → 담당 ERP에서(T-P5-G6F2)
  'MS-db-catalog-10', 'MS-db-catalog-11',
]);

function appUrl(mockUrl, account, equivalent, ids) {
  const url = new URL(mockUrl, 'http://localhost');
  const path = routes[url.pathname.slice(1, -5)];
  if (!path) throw new Error(`앱 경로 미등록: ${url.pathname}`);
  for (const key of ['from', 'returnTo']) {
    const target = url.searchParams.get(key);
    if (target && /^[\w-]+\.html(?:[?#]|$)/.test(target)) url.searchParams.set(key, appUrl(target));
  }
  if (url.searchParams.has('as') && account) url.searchParams.set('as', account);
  if (equivalent) {
    if (url.pathname === '/db-catalog.html') url.searchParams.set('system', 'ERP');
    else url.searchParams.set('area', 'e_hr');
  }
  // 준비한 id가 들어갈 자리 — 목업 값은 지우고 실행 때 채운다(state-check.ts)
  for (const key of Object.keys(ids ?? {})) url.searchParams.delete(key);
  return `${path}${url.search}${url.hash}`;
}

/** 앱 주소에 덧붙일 값(stateOptions.query) */
function withQuery(path, query) {
  if (!query) return path;
  const url = new URL(path, 'http://localhost');
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return `${url.pathname}${url.search}${url.hash}`;
}

export const activePhases = new Set(['P1', 'P2']);
// 활성 단계가 아니어도 배정 작업(그 단계 작업)이 모두 main에 병합된 상태는 실행한다(F-970 · T-P3-038).
// main에 병합된 P3 작업만 적는다 — 새 P3 작업이 병합되면 여기에 더하고 `npm run e2e:states:gen`으로 다시 만든다.
export const mergedTasks = new Set([
  'T-P3-001', 'T-P3-002', 'T-P3-003', 'T-P3-004', 'T-P3-005', 'T-P3-006', 'T-P3-007', 'T-P3-008',
  'T-P3-009', 'T-P3-010', 'T-P3-011', 'T-P3-012', 'T-P3-013', 'T-P3-014a', 'T-P3-014b', 'T-P3-015a',
  'T-P3-015b', 'T-P3-016', 'T-P3-017', 'T-P3-018', 'T-P3-019', 'T-P3-020', 'T-P3-021', 'T-P3-022',
  'T-P3-023', 'T-P3-024', 'T-P3-025', 'T-P3-027', 'T-P3-029', 'T-P3-030', 'T-P3-031', 'T-P3-032',
  'T-P3-033', 'T-P3-035', 'T-P3-036', 'T-P3-037', 'T-P3-038', 'T-P3-039', 'T-P3-040', 'T-P3-041',
  'T-P3-101', 'T-P3-102', 'T-P3-103', 'T-P3-104', 'T-P3-105', 'T-P3-106', 'T-P3-107', 'T-P3-108',
  'T-P3-109', 'T-P3-110', 'T-P3-111', 'T-P3-112', 'T-P3-113', 'T-P3-114', 'T-P3-115',
  'T-P3-201', 'T-P3-202a', 'T-P3-202b', 'T-P3-203', 'T-P3-204', 'T-P3-301', 'T-P3-303', 'T-P3-304',
  'T-P3-402', 'T-P3-403',
  'T-P3-502', 'T-P3-503', 'T-P3-504', 'T-P3-505', 'T-P3-506',
  'T-P3-603', 'T-P3-604',
  'T-P3-701', 'T-P3-702', 'T-P3-703', 'T-P3-705', 'T-P3-707', 'T-P3-708',
  // P4 — 홈(MS-home-1 · 2 · 3, TP4107-05: 이 작업 병합과 함께 실행)
  'T-P4-107',
  // P4 — 감사 로그 · 로그인 SSO · 마이페이지 · 설정(TP4G6S6-01: a5dd62ac에서 손으로 푼 fixme를 생성기에 반영 — 모두 main 병합)
  'T-P4-103', 'T-P4-104', 'T-P4-105', 'T-P4-203', 'T-P4-204', 'T-P4-206', 'T-P4-304',
  // P5 — DB 카탈로그 C1 ~ C3 · DDL 가져오기(T-P5-G6F2: G6 1회차 — 모두 main 병합)
  'T-P5-101', 'T-P5-102', 'T-P5-104',
  'T-P5-202', 'T-P5-203', 'T-P5-204', 'T-P5-205', 'T-P5-206', 'T-P5-208', 'T-P5-209', 'T-P5-210',
]);
/**
 * 배정표(docs/impl/trace/assign.json)가 아직 묶음 이름('P5:묶음')으로 둔 화면 → 그 묶음을 이룬 작업(단계 작업 목록 p5-task-list.md).
 * 조정자가 assign.json의 묶음 이름을 작업 ID로 바꾸면 이 표는 필요 없다. 여기 없는 묶음(예: P6)은 작업으로 보지 않아 fixme 그대로.
 */
export const taskGroups = {
  'P5:DB 카탈로그': ['T-P5-202', 'T-P5-203', 'T-P5-204', 'T-P5-205', 'T-P5-206', 'T-P5-208', 'T-P5-209', 'T-P5-210'],
  'P5:DDL 가져오기': ['T-P5-101', 'T-P5-102', 'T-P5-104'],
};
/** 상태 행의 배정 단계 작업이 하나 이상 있고 모두 병합됐는가(앞 단계 작업 — 예: T-P1-16 — 은 이미 끝난 단계라 보지 않는다) */
export function phaseTasksMerged(row) {
  const own = row.tasks.flatMap((t) => taskGroups[t] ?? [t]).filter((t) => t.startsWith(`T-${row.phase}-`));
  return own.length > 0 && own.every((t) => mergedTasks.has(t));
}

export function stateCases(row, accounts, baseline) {
  const screen = row.screen.slice(0, -5);
  const ordinal = Number(row.id.split('-').at(-1));
  const [screenHeading, states] = screens[screen];
  const forbidden = ['MS-error-1', 'MS-settings-3'].includes(row.id);
  const heading = screen === 'error' ? errorHeadings[ordinal - 1]
    : forbidden ? errorHeadings[0]
      : row.id === 'MS-ops-status-5' ? errorHeadings[3] : screenHeading;
  const anonymous = screen === 'login' || ['MS-error-5', 'MS-error-6', 'MS-ops-status-5'].includes(row.id);
  const url = new URL(row.url, 'http://localhost');
  const equivalent = erpEquivalent.has(row.id);
  const ids = mockIds[row.id];
  const options = stateOptions[row.id] ?? {};
  // 준비한 영역은 모두 ERP에 있다(mock-data.ts — 시험 계정 담당)
  const system = options.system ?? (equivalent || ids?.area ? 'ERP' : url.searchParams.get('system')
    ?? (url.searchParams.get('area') === 'e_hr' || url.searchParams.get('area') === 'risk' ? 'ERP' : 'RQMS'));
  const checks = states[ordinal - 1];
  if (!checks) throw new Error(`상태 확인 요소 미등록: ${row.id}`);
  const { tab, setup, history, links, loginReturn, query, scoped, pressed, absent, blocked, currentStep, rows, pick } = options;
  const catalogTab = url.searchParams.get('tab') ?? 'collect';
  // 수집 버튼은 수집 탭 안에 있고, 원천 관리는 탭 바깥에 있다.
  // 보관 화면(?archive=1 — C3 §4)은 수집 탭이 없는 읽기 전용(목업 76줄 ‘수집 이력 · 테이블 · 컬럼 탭만’)
  const archive = url.searchParams.has('archive');
  const screenActions = (actions[screen] ?? []).filter(([perm]) => perm !== 'dbcat.collect' || (catalogTab === 'collect' && !archive));

  return [...accounts].sort().map((account) => ({
    account, anonymous, url: withQuery(appUrl(row.url, account, equivalent, ids), query), baseline,
    heading: options.heading ?? heading, accountHeading: screen === 'mypage', checks, error: screen === 'error' || forbidden, forbidden,
    login: screen === 'login', entry: entry[row.id] ?? [], upload: upload[row.id], actions: screenActions, system,
    tab, panel: tab && catalogPanels[tab], setup, history, links, loginReturn,
    ids, scoped, pressed, absent, blocked, currentStep, rows, pick,
  }));
}

export function renderStateSpec(row, accounts, baseline, seen = new Map()) {
  return stateCases(row, accounts, baseline).map((state) => {
    const { baseline: _image, checks, ...conditions } = state;
    const url = new URL(conditions.url, 'http://localhost');
    url.searchParams.sort();
    const signature = JSON.stringify({ ...conditions, url: url.href, checks: checks.map((check) => JSON.stringify(check)).sort() });
    const peers = seen.get(signature) ?? [];
    for (const peer of peers) {
      if (!stateOptions[row.id]?.distinctBy?.[peer] && !stateOptions[peer]?.distinctBy?.[row.id]) {
        throw new Error(`상태 겹침: ${peer} · ${row.id} @${state.account}`);
      }
    }
    seen.set(signature, [...peers, row.id]);

    const title = JSON.stringify(`[${row.id}] ${row.title} @${state.account}`);
    const data = JSON.stringify(state);
    const body = `async ({ accountAuth, baseURL, browser, page, mockData }, info) => verifyState({ accountAuth, baseURL, browser, page, mockData }, info, ${data})`;
    const fixme = stateOptions[row.id]?.fixme;
    // P1 · P2 상태는 실행한다(P2는 T-P2-G6F13 — 목업 예시 데이터를 API로 준비). 뒤 단계는 배정 단계 · 작업을 적어 fixme
    // 뒤 단계라도 배정 작업이 모두 main에 병합됐으면 실행한다(F-970)
    if ((activePhases.has(row.phase) || phaseTasksMerged(row)) && !fixme) return `test(${title}, ${body});`;
    const reason = [`${row.phase} 배정`, ...row.tasks, fixme].filter(Boolean).join(' · ');
    return `test.fixme(${title}, { annotation: { type: 'fixme', description: ${JSON.stringify(reason)} } }, ${body});`;
  }).join('\n');
}

export function generateStates(rows, manifest, roles) {
  const states = rows.filter((row) => row.kind === 'MS');
  const count = manifest.screens.reduce((total, screen) => total + screen.states.length, 0);
  if (states.length !== count || Object.keys(roles).length !== count) throw new Error('MS · 목업 상태 · 기대 계정의 수가 다릅니다.');
  const seen = new Map();
  const declarations = states.map((row) => {
    const screen = manifest.screens.find(({ file }) => file === row.screen);
    const ordinal = Number(row.id.split('-').at(-1));
    const state = screen?.states[ordinal - 1];
    if (!state || state.url !== row.url || `${screen.name} — ${state.label}` !== row.title) {
      throw new Error(`목업 상태와 추적표가 다릅니다: ${row.id}`);
    }
    const accounts = roles[row.id];
    if (!accounts?.length || new Set(accounts).size !== accounts.length) throw new Error(`기대 계정 확인 필요: ${row.id}`);
    return renderStateSpec(row, accounts, `${row.screen.slice(0, -5)}__s${ordinal}`, seen);
  });
  return [
    '// 자동 생성. npm run e2e:states:gen',
    "import { test, verifyState } from './state-check';",
    '', ...declarations, '',
  ].join('\n');
}

const here = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === here) {
  const root = resolve(dirname(here), '..');
  const read = (file) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
  const source = generateStates(read('docs/impl/trace/requirements.json').rows,
    read('docs/impl/screen-manifest.json'), read('e2e/states/expected-roles.json'));
  writeFileSync(resolve(root, 'e2e/states/mockup-states.spec.ts'), source);
}
