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

// 제목과 상태 판별 요소. 각 배열의 순서는 screen-manifest의 상태 순서다.
const screens = {
  home: ['홈', [['오늘 할 일'], ['내 신청'], ['내 결재']]],
  dictionary: ['표준 사전', [['최근 변경'], ['도메인'], ['편집용 내려받기'], ['산출']]],
  'dict-history': ['표준 사전 변경 내역', [['전체'], ['미공표만']]],
  'excel-import': ['사전 엑셀 일괄', [['가져오는 방식 · 종류 고르기'], ['신청'], ['UP-2026-0007'], ['반영본']]],
  'dict-grid': ['직접 등록', [['단어'], ['바구니']]],
  'domain-groups': ['도메인 그룹 · 분류', [['도메인 그룹 추가'], ['도메인분류']]],
  rules: ['검수 기준', [['현재 기준', '사전 규칙'], ['현재 기준', '조회 전용']]],
  datatypes: ['데이터 타입 · 축약명', [['타입 등록'], ['타입 추가 요청'], ['요청 처리']]],
  'std-common': ['공통표준 · 행정표준코드', [['행정표준코드']]],
  uploads: ['업로드 이력', [['전체'], ['UP-2026-0007']]],
  candidates: ['후보 큐', [['상태는 연결된 결재 문서를 따릅니다'], ['상태는 연결된 결재 문서를 따릅니다']]],
  approvals: ['결재함', [['대기함'], ['REQ-2026-0016'], ['REQ-2026-0011'], ['REQ-2026-0010', '최종 승인'], ['REQ-2026-0007', '완료']]],
  'db-catalog': ['DB 카탈로그', [['추출 SQL 내려받기'], ['수집 이력'], ['테이블 · 컬럼'], ['수집 원천 관리'], ['테이블 · 컬럼'], ['아직 수집한 판이 없습니다'], ['모델 비교', '확정본'], ['모델 비교', '작업본', '다름만'], ['표준 준수']]],
  system: ['요구사항관리', [['업무 영역']]],
  model: ['업무 영역 요약', [['인사관리', '모델 검증'], ['리스크', '검토 중'], ['확정본'], ['조회 전용']]],
  standardize: ['표준 맞추기', [['인사관리'], ['예외만'], ['가져오기'], ['대상 없음']]],
  'term-wizard': ['용어 자동분석', [['대상 선택', '인사관리'], ['대상 선택', '인사관리']]],
  'import-excel': ['모델 엑셀 가져오기(정의서)', [['엑셀 파일을 올립니다'], ['검사 · 미리보기', '막는 오류가 있는 테이블']]],
  import: ['가져오기', [['DDL']]],
  ddl: ['DDL 출력', [['출력 전 점검', 'DBMS 비교']]],
  outputs: ['산출물', [['테이블 정의서']]],
  settings: ['설정', [['기관 정보'], ['시스템 등록'], ['Admin', '역할 변경 요청']]],
  audit: ['감사 로그', [[['combobox', '기간']]]],
  'ops-status': ['시스템 상태', [['정상', '서비스'], ['주의', '열린 알림'], ['장애', '서비스'], ['확인 안 됨'], ['다시 시도']]],
  mypage: ['마이페이지', [['계정'], ['신청번호'], ['알림 받기']]],
  login: ['로그인', [['ID와 비밀번호를 입력하세요.'], ['세션이 만료됐습니다.'], ['SSO']]],
  error: ['', [
    ['403 · 권한 없음', 'Admin', '역할 변경 요청'], ['404 · 찾을 수 없음', '검색으로 찾기'],
    ['500 · 일시적인 오류', '다시 시도'], ['점검 중', '다시 시도'], ['공동 편집 중이던 업무 영역'],
    ['세션 만료', '다시 로그인하고 이어서 작업'], ['500 · 일시적인 오류', '오류 ID:', '오류 ID 복사'],
  ]],
};

const errorHeadings = [
  '이 화면을 볼 권한이 없습니다', '찾는 화면이나 문서가 없습니다', '요청을 처리하지 못했습니다',
  '서비스 점검 중입니다', '로그아웃되었습니다', '30분 동안 입력이 없어 세션이 만료됐습니다',
  '요청을 처리하지 못했습니다',
];

// 이름은 목업 액션, ID는 docs/impl/rbac-matrix.md의 권한이다.
const actions = {
  dictionary: [['dict.request', '등록 신청'], ['dict.publish', '제정차수 공표']],
  'dict-history': [['dict.publish', '공표']],
  'domain-groups': [['dict.group', '도메인 그룹 추가']],
  rules: [['rules.edit', '저장 영향 확인']],
  datatypes: [['type.add', '타입 등록'], ['type.request', '타입 추가 요청']],
  'std-common': [['dict.common', '코드값 보완']],
  candidates: [['cand.decide', '반려']],
  'db-catalog': [['dbcat.collect', '추출 SQL 내려받기', 'system'], ['dbcat.source', '원천 관리']],
  system: [['area.create', '새 업무 영역', 'system'], ['area.manage', '사용 중지 · 삭제']],
  model: [['model.edit', '모델 편집', 'system'], ['model.submit', '모델 확정 신청', 'system']],
  standardize: [['model.edit', '표준 맞추기 적용', 'system']],
  settings: [['settings', '사용자 등록'], ['settings', '시스템 등록']],
};

const entry = {
  'MS-import-excel-2': ['오류가 있는 예시', '다음: 검사 · 미리보기'],
  'MS-db-catalog-4': ['원천 관리'],
};

const erpEquivalent = new Set([
  'MS-model-1', 'MS-standardize-1', 'MS-standardize-2', 'MS-standardize-3', 'MS-term-wizard-1',
  'MS-db-catalog-1', 'MS-db-catalog-2', 'MS-db-catalog-3', 'MS-db-catalog-7', 'MS-db-catalog-8', 'MS-db-catalog-9',
]);

function appUrl(mockUrl, account, equivalent) {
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
  return `${path}${url.search}${url.hash}`;
}

export function renderStateSpec(row, accounts, baseline) {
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
  const system = equivalent ? 'ERP' : url.searchParams.get('system')
    ?? (url.searchParams.get('area') === 'e_hr' || url.searchParams.get('area') === 'risk' ? 'ERP' : 'RQMS');
  const checks = states[ordinal - 1];
  if (!checks) throw new Error(`상태 확인 요소 미등록: ${row.id}`);

  return [...accounts].sort().map((account) => {
    const title = JSON.stringify(`[${row.id}] ${row.title} @${account}`);
    const data = JSON.stringify({
      account, anonymous, url: appUrl(row.url, account, equivalent), baseline,
      heading, accountHeading: screen === 'mypage', checks, error: screen === 'error' || forbidden, forbidden,
      login: screen === 'login', entry: entry[row.id] ?? [], actions: actions[screen] ?? [], system,
    });
    const body = `async ({ accountAuth, baseURL, browser, page }, info) => verifyState({ accountAuth, baseURL, browser, page }, info, ${data})`;
    if (row.phase === 'P1') return `test(${title}, ${body});`;
    const reason = `${row.phase} 배정 · ${row.tasks.join(' · ')}`;
    return `test.fixme(${title}, { annotation: { type: 'fixme', description: ${JSON.stringify(reason)} } }, ${body});`;
  }).join('\n');
}

export function generateStates(rows, manifest, roles) {
  const states = rows.filter((row) => row.kind === 'MS');
  const count = manifest.screens.reduce((total, screen) => total + screen.states.length, 0);
  if (states.length !== count || Object.keys(roles).length !== count) throw new Error('MS · 목업 상태 · 기대 계정의 수가 다릅니다.');
  const declarations = states.map((row) => {
    const screen = manifest.screens.find(({ file }) => file === row.screen);
    const ordinal = Number(row.id.split('-').at(-1));
    const state = screen?.states[ordinal - 1];
    if (!state || state.url !== row.url || `${screen.name} — ${state.label}` !== row.title) {
      throw new Error(`목업 상태와 추적표가 다릅니다: ${row.id}`);
    }
    const accounts = roles[row.id];
    if (!accounts?.length || new Set(accounts).size !== accounts.length) throw new Error(`기대 계정 확인 필요: ${row.id}`);
    return renderStateSpec(row, accounts, `${row.screen.slice(0, -5)}__s${ordinal}`);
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
