/**
 * 화면 목록 — 목업 SCREENS(assets/app.js 2832줄)의 파일 · 이름을 제품 경로로 옮긴 것.
 * family = 상단 메뉴에서 켜지는 묶음(목업 buildShell TAB 표, app.js 3519줄), tree = 왼쪽 모델 트리를 보이는 화면(3547줄: home · system · model).
 * 화면 내용은 뒤 작업이 채운다 — 지금은 제목만 있는 빈 자리.
 */
export type Family = 'home' | 'dict' | 'model' | 'appr' | 'admin' | 'user';

export interface Screen {
  path: string;
  /** 목업 파일 */
  mockup: string;
  /** 페이지 헤더 제목 */
  title: string;
  family: Family;
  tree?: boolean;
}

export const SCREENS: readonly Screen[] = [
  { path: '/', mockup: 'home.html', title: '홈', family: 'home', tree: true },
  { path: '/dictionary', mockup: 'dictionary.html', title: '표준 사전 통합 검색', family: 'dict' },
  { path: '/excel-import', mockup: 'excel-import.html', title: '사전 엑셀 일괄', family: 'dict' },
  { path: '/uploads', mockup: 'uploads.html', title: '업로드 이력', family: 'dict' },
  { path: '/dict-grid', mockup: 'dict-grid.html', title: '직접 등록', family: 'dict' },
  { path: '/candidates', mockup: 'candidates.html', title: '후보 큐', family: 'dict' },
  { path: '/dict-history', mockup: 'dict-history.html', title: '변경 내역', family: 'dict' },
  { path: '/domain-groups', mockup: 'domain-groups.html', title: '도메인 그룹 · 분류', family: 'dict' },
  { path: '/datatypes', mockup: 'datatypes.html', title: '데이터 타입 · 축약명', family: 'dict' },
  { path: '/std-common', mockup: 'std-common.html', title: '공통표준 · 행정표준코드', family: 'dict' },
  { path: '/rules', mockup: 'rules.html', title: '검수 기준', family: 'dict' },
  { path: '/system', mockup: 'system.html', title: '시스템 홈', family: 'model', tree: true },
  { path: '/model', mockup: 'model.html', title: '모델', family: 'model', tree: true },
  { path: '/standardize', mockup: 'standardize.html', title: '표준 맞추기', family: 'model', tree: true },
  { path: '/term-wizard', mockup: 'term-wizard.html', title: '용어 자동분석', family: 'model', tree: true },
  { path: '/ddl', mockup: 'ddl.html', title: 'DDL 출력', family: 'model', tree: true },
  { path: '/outputs', mockup: 'outputs.html', title: '산출물', family: 'model', tree: true },
  { path: '/db-catalog', mockup: 'db-catalog.html', title: 'DB 카탈로그', family: 'model' },
  { path: '/import-excel', mockup: 'import-excel.html', title: '모델 엑셀 가져오기(정의서)', family: 'model' },
  { path: '/import', mockup: 'import.html', title: 'DDL 가져오기', family: 'model' },
  { path: '/approvals', mockup: 'approvals.html', title: '결재함', family: 'appr' },
  { path: '/settings', mockup: 'settings.html', title: '설정', family: 'admin' },
  { path: '/audit', mockup: 'audit.html', title: '감사 로그', family: 'admin' },
  { path: '/ops-status', mockup: 'ops-status.html', title: '시스템 상태', family: 'admin' },
  { path: '/mypage', mockup: 'mypage.html', title: '마이페이지', family: 'user' },
];

export const screenOf = (pathname: string): Screen | undefined => SCREENS.find((s) => s.path === pathname);
