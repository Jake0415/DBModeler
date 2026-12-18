/**
 * 앱 뿌리 — 공급자(API · Query · 오늘) + 경로.
 * /login · /error 는 세션 없이, 나머지는 SessionGate(authGetMe) 뒤 셸 안에서 그린다.
 */
import { useContext, type ReactNode } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Navigate, Route, Routes } from 'react-router';
import type { ApiClient } from '@neodb/api-client';
import { ApiContext, ApprTodayContext, TodayContext, localToday, orgToday } from './context';
import { ErrorPage } from './pages/ErrorPage';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/home/HomePage';
import { MyPage } from './pages/mypage/MyPage';
import { ScreenPlaceholder } from './pages/Placeholders';
import { AuditPage } from './pages/audit/AuditPage';
import { OPS_NEED, OPS_WHAT, OpsStatusPage } from './pages/ops-status/OpsStatusPage';
import { DictHistoryPage, HISTORY_WHAT } from './pages/dict-history/DictHistoryPage';
import { CAND_WHAT, CandidatesPage } from './pages/candidates/CandidatesPage';
import { DG_WHAT, DomainGroupsPage } from './pages/domain-groups/DomainGroupsPage';
import { RULES_WHAT, RulesPage } from './pages/rules/RulesPage';
import { UPLOADS_WHAT, UploadsPage } from './pages/uploads/UploadsPage';
import { ApprovalsPage } from './pages/approvals/ApprovalsPage';
import { DICT_NEED, DICT_WHAT, DictionaryPage } from './pages/dictionary/DictionaryPage';
import { DictGridPage, GRID_WHAT } from './pages/dict-grid/DictGridPage';
import { DatatypesPage, TYPES_WHAT } from './pages/datatypes/DatatypesPage';
import { DbCatalogPage } from './pages/db-catalog/DbCatalogPage';
import { STD_WHAT, StdCommonPage } from './pages/std-common/StdCommonPage';
import { AUDIT_NEED, AUDIT_WHAT } from './pages/audit/filters';
import { SettingsPage } from './pages/settings/SettingsPage';
import { SystemPage } from './pages/system/SystemPage';
import { ImportExcelPage } from './pages/import-excel/ImportExcelPage';
import { ImportPage } from './pages/import/ImportPage';
import { ExcelImportPage } from './pages/excel-import/ExcelImportPage';
import { DdlPage } from './pages/ddl/DdlPage';
import { OutputsPage } from './pages/outputs/OutputsPage';
import { PrintErdPage } from './pages/print-erd/PrintErdPage';
import { ERD_PRINT_PATH } from '@neodb/domain';
import { ModelPage } from './pages/model/ModelPage';
import { StandardizePage } from './pages/standardize/StandardizePage';
import { TermWizardPage } from './pages/term-wizard/TermWizardPage';
import { SETTINGS_NEED, SETTINGS_WHAT } from './pages/settings/userRules';
import { SCREENS, type Screen } from './screens';
import { RequirePerm } from './session/RequirePerm';
import { SessionEndContext, SessionEndWatch } from './session/SessionEndWatch';
import { SessionGate } from './session/SessionGate';
import { ForeignDraftSweep } from './session/ForeignDraftSweep';

/** today = 공용 오늘(권한 · 사용 기한, 기본 브라우저 날짜) · apprToday = 결재 머문 일 · 기한(기본 KST — 시험이 today만 주면 그 값, TP4107-R05) */
export function AppProviders(props: { api: ApiClient; queryClient: QueryClient; today?: () => string; apprToday?: () => string; children: ReactNode }) {
  return (
    <ApiContext.Provider value={props.api}>
      <TodayContext.Provider value={props.today ?? (() => localToday())}>
        <ApprTodayContext.Provider value={props.apprToday ?? props.today ?? (() => orgToday())}>
          <QueryClientProvider client={props.queryClient}>
            <SessionEndWatch>{props.children}</SessionEndWatch>
          </QueryClientProvider>
        </ApprTodayContext.Provider>
      </TodayContext.Provider>
    </ApiContext.Provider>
  );
}

/** 화면 경로의 내용 — 만든 화면은 그 컴포넌트(권한 가드 F-190 포함), 나머지는 빈 자리 */
function screenElement(s: Screen): ReactNode {
  if (s.path === '/') return <HomePage />;
  if (s.path === '/mypage') return <MyPage />;
  if (s.path === '/settings')
    return (
      <RequirePerm perm="settings" need={SETTINGS_NEED} what={SETTINGS_WHAT}>
        <SettingsPage />
      </RequirePerm>
    );
  if (s.path === '/system') return <SystemPage />;
  // 엑셀 정의서 가져오기(SC-36a) — 경로는 세션만, 쓰기 권한은 화면이 canUser로(역할 없음 숨김 · 지금만 못 함 흐리게), 조회 범위는 서버
  if (s.path === '/import-excel') return <ImportExcelPage />;
  // DDL 가져오기(SC-36) — 같은 규칙: 경로는 세션만, 쓰기 권한은 화면이 canUser(model.edit · area.create), 조회 범위는 서버
  if (s.path === '/import') return <ImportPage />;
  // DDL 출력(SC-37) · 산출물(SC-38) — 보기 model.view(역할 전원), 조회 범위는 서버 403 FORBIDDEN_SCOPE
  if (s.path === '/ddl') return <DdlPage />;
  // 모델(SC-31) — 보기 model.view(역할 전원 · 조회 범위는 서버 403), 편집은 화면이 canUser + 버전 상태 + 포트 readOnly로
  if (s.path === '/model') return <ModelPage />;
  // 표준 맞추기(SC-34) — 보기 model.view(역할 전원 · 범위 밖 영역은 서버 403), 고르기 · 적용은 화면이 canUser(model.edit) + 작업본으로
  if (s.path === '/standardize') return <StandardizePage />;
  // 용어 자동분석(SC-35) — 분석은 model.view(범위 밖 영역은 서버 403), 등록 · 반영은 화면이 canUser(model.edit) + 작업본으로
  if (s.path === '/term-wizard') return <TermWizardPage />;
  if (s.path === '/outputs') return <OutputsPage />;
  // 결재함(SC-20) — 메뉴 · 경로는 세션만(nav/menu.ts — perm 없음), 실제 범위는 서버 열람 판정
  if (s.path === '/approvals') return <ApprovalsPage />;
  if (s.path === '/audit')
    return (
      <RequirePerm perm="audit.view" need={AUDIT_NEED} what={AUDIT_WHAT}>
        <AuditPage />
      </RequirePerm>
    );
  // 시스템 상태(SC-OPS) — settings(Admin)만, 그 밖은 403(need Admin · what 시스템 상태 — 목업 pageInit), 상태 API도 서버가 settings로 다시 막는다
  if (s.path === '/ops-status')
    return (
      <RequirePerm perm="settings" need={OPS_NEED} what={OPS_WHAT}>
        <OpsStatusPage />
      </RequirePerm>
    );
  if (s.path === '/dictionary')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={DICT_WHAT}>
        <DictionaryPage />
      </RequirePerm>
    );
  if (s.path === '/dict-grid')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={GRID_WHAT}>
        <DictGridPage />
      </RequirePerm>
    );
  // 사전 엑셀 일괄(SC-13) — 메뉴 · 경로 · 올리기 dict.view(역할 전원), 고치기 · 신청은 화면이 dict.request로
  if (s.path === '/excel-import')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what="사전 엑셀 일괄">
        <ExcelImportPage />
      </RequirePerm>
    );
  // 표준 사전 변경 내역(SC-16) — 메뉴 · 경로 dict.view(역할 전원)
  if (s.path === '/dict-history')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={HISTORY_WHAT}>
        <DictHistoryPage />
      </RequirePerm>
    );
  // 후보 큐(SC-14) — 메뉴 · 경로 dict.view(역할 전원), 처리는 화면이 cand.decide로
  if (s.path === '/candidates')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={CAND_WHAT}>
        <CandidatesPage />
      </RequirePerm>
    );
  // 도메인 그룹 · 분류(SC-17) — 메뉴 · 경로 dict.view(역할 전원), 그룹 관리 dict.group · 분류 신청 dict.request는 화면이
  if (s.path === '/domain-groups')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={DG_WHAT}>
        <DomainGroupsPage />
      </RequirePerm>
    );
  // 검수 기준(SC-43) — 메뉴 · 경로 dict.view(역할 전원), 고치기는 화면이 rules.edit로
  if (s.path === '/rules')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={RULES_WHAT}>
        <RulesPage />
      </RequirePerm>
    );
  // 업로드 이력(SC-15) — 메뉴 · 경로 dict.view(역할 전원), 남의 묶음은 화면이 excel.viewall로 묻는다
  if (s.path === '/uploads')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={UPLOADS_WHAT}>
        <UploadsPage />
      </RequirePerm>
    );
  if (s.path === '/std-common')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={STD_WHAT}>
        <StdCommonPage />
      </RequirePerm>
    );
  // 데이터 타입 · 축약명(SC-19) — 메뉴 · 경로 dict.view(역할 전원), 고치기는 화면이 type.*로
  if (s.path === '/datatypes')
    return (
      <RequirePerm perm="dict.view" need={DICT_NEED} what={TYPES_WHAT}>
        <DatatypesPage />
      </RequirePerm>
    );
  // DB 카탈로그(SC-50) — 볼 권한(dbcat.view)이 없으면 화면이 공통 403 대신 ‘볼 권한이 없습니다’ 안내를 그린다(BH-db-catalog-002, 목업 db-catalog.html)
  if (s.path === '/db-catalog') return <DbCatalogPage />;
  return <ScreenPlaceholder screen={s} />;
}

export function AppRoutes() {
  const sessionEnds = useContext(SessionEndContext);
  return (
    <>
    {/* 전체 페이지 로드(SSO 착지 포함) 때 다른 계정의 영역 창 보관 값 지우기 — SessionGate 밖 화면도(TP6G7D-RR1-01) */}
    <ForeignDraftSweep />
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/error" element={<ErrorPage />} />
      {/* 공식 ERD 인쇄 전용(T-P3-503) — 셸 · 세션 없이 일회 토큰(rt)으로만(D-095 ③) */}
      <Route path={ERD_PRINT_PATH} element={<PrintErdPage />} />
      <Route element={<SessionGate key={sessionEnds} />}>
        {SCREENS.map((s) => (
          <Route key={s.path} path={s.path} element={screenElement(s)} />
        ))}
        <Route path="*" element={<Navigate to="/error?code=404" replace />} />
      </Route>
    </Routes>
    </>
  );
}
