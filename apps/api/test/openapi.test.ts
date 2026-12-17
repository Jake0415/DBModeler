import 'reflect-metadata';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Controller, Get, HttpException, Post } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { ERROR_CODES, ERRORS, type Actor } from '@neodb/domain';
import { runCheck } from '../../../packages/api-client/src/cli/shared.js';
import { AppModule } from '../src/app.module.js';
import { canUser } from '@neodb/rules';
import { AppGuard, Can, Public, PwChangeAllowed, baseCtx } from '../src/auth/guards.js';
import { SessionOnly, permIdsOf, readPermMeta } from '../src/auth/perm-meta.js';
import { Errors } from '../src/common/error-meta.js';
import { buildOpenApiDocument, serializeDocument, writeOpenApiDocument } from '../src/openapi/document.js';
import { collectRoutes, comparePerms, controllersOf, type RouteInfo } from '../src/openapi/routes.js';

// T-P1-02b — API 앱에서 OpenAPI 문서 내보내기 · x-perm 대조(05 §4-1 · F-113). 추적 ID: 없음
const OPENAPI_FILE = fileURLToPath(new URL('../openapi/openapi.json', import.meta.url));
type Doc = { openapi: string; paths: Record<string, Record<string, Record<string, unknown>>>; components: Record<string, Record<string, unknown>> } & Record<string, unknown>;
type Op = { operationId: string; 'x-perm'?: unknown; 'x-errors'?: string[]; responses: Record<string, Resp> };
type Resp = { description?: string; content?: Record<string, { schema?: unknown; examples?: Record<string, { value: { code: string } }> }> };

/** 시험용 가짜 컨트롤러 — 시험 파일은 tsconfig 밖이라 데코레이터 문법 대신 Reflect.decorate로 붙인다 */
function fakeController(path: string, handlers: Record<string, MethodDecorator[]>): new () => object {
  class Fake {}
  for (const [name, decorators] of Object.entries(handlers)) {
    Object.defineProperty(Fake.prototype, name, { value: function handler() {}, writable: true, configurable: true });
    const desc = Object.getOwnPropertyDescriptor(Fake.prototype, name)!;
    Object.defineProperty(Fake.prototype, name, (Reflect.decorate(decorators, Fake.prototype, name, desc) as PropertyDescriptor | undefined) ?? desc);
  }
  Reflect.decorate([Controller(path) as ClassDecorator], Fake);
  return Fake;
}

let built: Doc;
let routes: RouteInfo[];
const ops = (d: Doc) => Object.entries(d.paths).flatMap(([path, item]) => Object.entries(item).map(([m, op]) => ({ method: m.toUpperCase(), path, op: op as unknown as Op })));
const opOf = (d: Doc, method: string, path: string) => ops(d).find((o) => o.method === method && o.path === path)?.op;

beforeAll(async () => {
  built = (await buildOpenApiDocument()) as Doc;
  routes = collectRoutes(controllersOf(AppModule));
});

describe('OpenAPI 문서 — 모양 · 이름', () => {
  it('OpenAPI 3.1 · webhooks · callbacks 없음 · 운영 점검 경로 빠짐', () => {
    expect(built.openapi).toMatch(/^3\.1\./);
    expect(Object.hasOwn(built, 'webhooks')).toBe(false);
    expect(JSON.stringify(built)).not.toContain('"callbacks"');
    expect(Object.keys(built.paths).some((p) => /healthz|readyz/.test(p))).toBe(false);
  });

  it('operationId는 {모듈}{동사}{대상} — 지금 라우트 전부', () => {
    const got = ops(built).map((o) => `${o.method} ${o.path} ${o.op.operationId}`).sort();
    expect(got).toEqual([
      'DELETE /api/v1/areas/{areaId}/entity-library/{entityId} modelUnregisterLibraryEntity',
      'DELETE /api/v1/areas/{areaId}/term-draft termDraftDelete',
      'DELETE /api/v1/dbcat/previews/{previewId} dbcatDiscardPreview',
      'DELETE /api/v1/system-codes/reserved/{code} systemLifeReleaseCode',
      'DELETE /api/v1/system-columns/cols/{name} systemLifeRemoveColumn',
      'GET /api/v1/admin-requests orgListAdminRequests',
      'GET /api/v1/admin-requests/{id} orgGetAdminRequest',
      'GET /api/v1/approval-gaps iamGetApprovalGaps',
      'GET /api/v1/approval-policy approvalsGetPolicy',
      'GET /api/v1/approval-stats approvalsGetStats',
      'GET /api/v1/approvals approvalsList',
      'GET /api/v1/approvals/{docId}/snapshot/items approvalsListSnapshotItems',
      'GET /api/v1/approvals/{id} approvalsGet',
      'GET /api/v1/areas/{areaId} areasGet',
      'GET /api/v1/areas/{areaId}/cc-candidates modelVersionsListCcCandidates',
      'GET /api/v1/areas/{areaId}/cleanup areasCleanupPreview',
      'GET /api/v1/areas/{areaId}/compliance outputsGetCompliance',
      'GET /api/v1/areas/{areaId}/dbcat/summary dbcatGetAreaSummary',
      'GET /api/v1/areas/{areaId}/ddl outputsGetDdl',
      'GET /api/v1/areas/{areaId}/ddl/gate outputsGetDdlGate',
      'GET /api/v1/areas/{areaId}/entities/{entityId}/move-plan modelEntitiesGetMovePlan',
      'GET /api/v1/areas/{areaId}/exports exportsList',
      'GET /api/v1/areas/{areaId}/model-imports modelImportsListByArea',
      'GET /api/v1/areas/{areaId}/modeler-candidates areasListModelerCandidates',
      'GET /api/v1/areas/{areaId}/move-preview areasMovePreview',
      'GET /api/v1/areas/{areaId}/ref-candidates modelRefsListCandidates',
      'GET /api/v1/areas/{areaId}/term-draft termDraftGet',
      'GET /api/v1/areas/{areaId}/versions modelVersionsList',
      'GET /api/v1/areas/{areaId}/versions/{ver}/checkpoints modelCheckpointsList',
      'GET /api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId} modelCheckpointGet',
      'GET /api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/changes modelCheckpointChanges',
      'GET /api/v1/areas/{areaId}/versions/{ver}/dict-links modelVersionsGetDictLinks',
      'GET /api/v1/areas/{areaId}/versions/{ver}/people modelVersionsListPeople',
      'GET /api/v1/areas/{areaId}/versions/{ver}/phys-basis modelVersionsGetPhysBasis',
      'GET /api/v1/areas/{areaId}/versions/{ver}/snapshot modelVersionsGetSnapshot',
      'GET /api/v1/areas/{areaId}/versions/{ver}/std-align stdAlignList',
      'GET /api/v1/audit/events auditLogListEvents',
      'GET /api/v1/audit/events/export auditLogExportEvents',
      'GET /api/v1/auth/me authGetMe',
      'GET /api/v1/auth/options authGetOptions',
      'GET /api/v1/auth/policy authGetPolicy',
      'GET /api/v1/auth/sso/oidc/callback authSsoOidcCallback',
      'GET /api/v1/auth/sso/start authSsoStart',
      'GET /api/v1/candidates candidatesList',
      'GET /api/v1/candidates/{id} candidatesGet',
      'GET /api/v1/common-batches commonBatchesList',
      'GET /api/v1/common-batches/{id} commonBatchesGet',
      'GET /api/v1/common-batches/{id}/conflicts commonBatchesExportConflicts',
      'GET /api/v1/common-batches/{id}/rows commonBatchesListRows',
      'GET /api/v1/common-editions/compare commonEditionsCompare',
      'GET /api/v1/common-editions/{ver}/items commonEditionsListItems',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/diff dbcatDiffArchivedSnapshots',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/table dbcatGetArchivedTable',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/tables dbcatListArchivedTables',
      'GET /api/v1/dbcat/archive/sources dbcatListArchivedSources',
      'GET /api/v1/dbcat/archive/sources/{sourceId}/snapshots dbcatListArchivedSnapshots',
      'GET /api/v1/dbcat/previews/{previewId} dbcatGetPreview',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/alter dbcatExportAlter',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/conform dbcatGetConform',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/conform/export dbcatExportConform',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/diff dbcatDiffSnapshots',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/import-candidates dbcatListImportCandidates', // T-P5-214 2 — F-1665 서버 가져오기 후보
      'GET /api/v1/dbcat/snapshots/{snapshotId}/match dbcatGetMatch',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/match/export dbcatExportMatch',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/table dbcatGetTable',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/tables dbcatListTables',
      'GET /api/v1/dbcat/sources/{sourceId}/extract-sql dbcatGetExtractSql',
      'GET /api/v1/dbcat/sources/{sourceId}/snapshots dbcatListSnapshots',
      'GET /api/v1/dict-baselines/latest dictBaselinesGetLatest',
      'GET /api/v1/dict-batches dictBatchesList',
      'GET /api/v1/dict-batches/{id} dictBatchesGet',
      'GET /api/v1/dict-batches/{id}/files/{variant} dictBatchesDownload',
      'GET /api/v1/dict-batches/{id}/plan dictBatchesGetPlan',
      'GET /api/v1/dict-batches/{id}/rows dictBatchesListRows',
      'GET /api/v1/dict-readiness dictReadinessGet',
      'GET /api/v1/dictionary/changes dictionaryListChanges',
      'GET /api/v1/dictionary/changes/compare dictionaryCompareChanges', // T-P5-301 1
      'GET /api/v1/dictionary/changes/export dictionaryExportChanges',
      'GET /api/v1/dictionary/check-context dictionaryGetCheckContext',
      'GET /api/v1/dictionary/code-groups dictionaryListCodeGroups',
      'GET /api/v1/dictionary/common-editions dictionaryListCommonEditions',
      'GET /api/v1/dictionary/purge-log dictionaryListPurged',
      'GET /api/v1/dictionary/search dictionarySearchItems',
      'GET /api/v1/dictionary/{kind}/{id} dictionaryGetItem',
      'GET /api/v1/dictionary/{kind}/{id}/purge dictionaryCheckPurge',
      'GET /api/v1/dictionary/{kind}/{id}/related dictionaryGetRelated',
      'GET /api/v1/dictionary/{kind}/{id}/versions/{ver}/xlsx dictionaryExportVersion',
      'GET /api/v1/domain-classes/{id} domainClassesGet',
      'GET /api/v1/domain-groups domainGroupsList',
      'GET /api/v1/domain-groups/{id} domainGroupsGet',
      'GET /api/v1/events eventsSubscribe',
      'GET /api/v1/exports/{id} exportsGet',
      'GET /api/v1/exports/{id}/file exportsDownloadFile',
      'GET /api/v1/exports/{id}/render-input exportsRenderInput',
      'GET /api/v1/home/summary homeGetSummary',
      'GET /api/v1/me/account iamGetMyAccount',
      'GET /api/v1/me/admin-requests orgListMyAdminRequests',
      'GET /api/v1/me/delegation iamGetMyDelegation',
      'GET /api/v1/me/logins iamGetMyLogins',
      'GET /api/v1/me/permissions iamGetMyPermissions',
      'GET /api/v1/me/profile iamGetMyProfile',
      'GET /api/v1/me/profile-request orgGetMyProfileRequest',
      'GET /api/v1/me/profile/mail-check iamCheckMyMail',
      'GET /api/v1/me/role-request orgGetMyRoleRequest',
      'GET /api/v1/me/sessions iamGetMySessions',
      'GET /api/v1/model-imports/{id} modelImportsGet',
      'GET /api/v1/model-imports/{id}/issues modelImportsListIssues',
      'GET /api/v1/model-imports/{id}/plan modelImportsGetPlan',
      'GET /api/v1/notifications notifyList',
      'GET /api/v1/notify-prefs notifyGetPrefs',
      'GET /api/v1/ops/alerts opsListAlerts',
      'GET /api/v1/ops/status opsGetStatus',
      'GET /api/v1/org/info orgGetInfo',
      'GET /api/v1/org/mail orgGetMail',
      'GET /api/v1/projects orgListProjects',
      'GET /api/v1/projects/{id}/close-plan orgGetProjectClosePlan',
      'GET /api/v1/projects/{id}/period-plan orgGetProjectPeriodPlan',
      'GET /api/v1/publication-state publicationsGetState',
      'GET /api/v1/publications publicationsList',
      'GET /api/v1/publications/{round} publicationsGet',
      'GET /api/v1/rule-policy rulePolicyGet',
      'GET /api/v1/rule-policy/impacts/{id} rulePolicyGetImpact',
      'GET /api/v1/rule-policy/proposals rulePolicyListProposals',
      'GET /api/v1/rule-policy/versions rulePolicyListVersions',
      'GET /api/v1/rule-policy/versions/{ver} rulePolicyGetVersion',
      'GET /api/v1/search searchGlobal',
      'GET /api/v1/system-admin/systems systemLifeList',
      'GET /api/v1/system-codes/reserved systemLifeListReservedCodes',
      'GET /api/v1/system-columns systemLifeGetColumns',
      'GET /api/v1/system-columns/candidates systemLifeListColumnCandidates',
      'GET /api/v1/systems catalogListSystems',
      'GET /api/v1/systems/{code} catalogGetSystem',
      'GET /api/v1/systems/{code}/areas areasList',
      'GET /api/v1/systems/{code}/areas/archive areasArchive',
      'GET /api/v1/systems/{code}/areas/bulk-plan areasBulkPlan',
      'GET /api/v1/systems/{code}/dbcat/outputs dbcatListOutputs',
      'GET /api/v1/systems/{code}/dbcat/sources dbcatListSources',
      'GET /api/v1/systems/{code}/dbcat/summary dbcatGetSystemSummary',
      'GET /api/v1/systems/{code}/entity-library modelListEntityLibrary',
      'GET /api/v1/systems/{code}/type-map typesGetSystemMap',
      'GET /api/v1/type-log typesListLog',
      'GET /api/v1/type-requests typeRequestsList',
      'GET /api/v1/types typesList',
      'GET /api/v1/types/{ab} typesGet',
      'GET /api/v1/user-system-options iamListUserSystemOptions',
      'GET /api/v1/users iamListUsers',
      'GET /api/v1/users/{id} iamGetUser',
      'GET /api/v1/users/{id}/delete-check iamGetUserDeleteCheck',
      'PATCH /api/v1/areas/{areaId} areasUpdateInfo',
      'PATCH /api/v1/dbcat/sources/{sourceId} dbcatUpdateSource',
      'PATCH /api/v1/domain-groups/{id} domainGroupsUpdate',
      'PATCH /api/v1/projects/{id} orgUpdateProject',
      'PATCH /api/v1/systems/{code} catalogUpdateSystem',
      'PATCH /api/v1/users/{id} iamUpdateUser',
      'POST /api/v1/admin-requests/{id}/confirm orgConfirmAdminRequest',
      'POST /api/v1/admin-requests/{id}/reject orgRejectAdminRequest',
      'POST /api/v1/admin-requests/{id}/withdraw orgWithdrawAdminRequest',
      'POST /api/v1/approvals approvalsCreate',
      'POST /api/v1/approvals/{id}/approve approvalsApprove',
      'POST /api/v1/approvals/{id}/comments approvalsComment',
      'POST /api/v1/approvals/{id}/recheck approvalsRecheck',
      'POST /api/v1/approvals/{id}/reject approvalsReject',
      'POST /api/v1/approvals/{id}/reject-items approvalsRejectItems',
      'POST /api/v1/approvals/{id}/undo approvalsUndo',
      'POST /api/v1/approvals/{id}/withdraw approvalsWithdraw',
      'POST /api/v1/areas/{areaId}/cleanup areasCleanup',
      'POST /api/v1/areas/{areaId}/cleanup-requests areasCleanupRequest',
      'POST /api/v1/areas/{areaId}/clone areasClone',
      'POST /api/v1/areas/{areaId}/ddl/download outputsDownloadDdl',
      'POST /api/v1/areas/{areaId}/entities/{entityId}/move modelEntitiesMove',
      'POST /api/v1/areas/{areaId}/exports exportsCreate',
      'POST /api/v1/areas/{areaId}/move areasMove',
      'POST /api/v1/areas/{areaId}/purge areasPurge',
      'POST /api/v1/areas/{areaId}/restore areasRestore',
      'POST /api/v1/areas/{areaId}/revive areasRevive',
      'POST /api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/restore modelCheckpointRestore',
      'POST /api/v1/areas/{areaId}/versions/{ver}/next modelVersionsStartNext',
      'POST /api/v1/areas/{areaId}/versions/{ver}/phys-basis modelVersionsReflectPhys',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/apply stdAlignApply',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/judge stdAlignJudgeNames',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/preview stdAlignPreview',
      'POST /api/v1/areas/{areaId}/versions/{ver}/submit modelVersionsSubmit',
      'POST /api/v1/areas/{areaId}/versions/{ver}/term-analysis termAnalysisRun',
      'POST /api/v1/areas/{areaId}/versions/{ver}/trash/purge modelVersionsPurgeTrash',
      'POST /api/v1/audit/client-events auditClientEvent',
      'POST /api/v1/auth/break-glass authBreakGlass',
      'POST /api/v1/auth/login authLogin',
      'POST /api/v1/auth/logout authLogout',
      'POST /api/v1/auth/password authChangePassword',
      'POST /api/v1/auth/sso/saml/acs authSsoSamlAcs',
      'POST /api/v1/candidates candidatesRegister',
      'POST /api/v1/candidates/{id}/guide candidatesGuide',
      'POST /api/v1/candidates/{id}/link candidatesLink',
      'POST /api/v1/candidates/{id}/reject candidatesReject',
      'POST /api/v1/candidates/{id}/reopen candidatesReopen',
      'POST /api/v1/common-batches commonBatchesUpload',
      'POST /api/v1/common-batches/{id}/discard commonBatchesDiscard',
      'POST /api/v1/common-batches/{id}/submit commonBatchesSubmit',
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import dbcatImportSnapshot', // T-P5-214 4 — F-1664 이름 {모듈}{동사}{대상}
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import-preview dbcatImportPreview',
      'POST /api/v1/dbcat/sources/{sourceId}/previews dbcatCreatePreview',
      'POST /api/v1/dbcat/sources/{sourceId}/resume dbcatResumeSource',
      'POST /api/v1/dbcat/sources/{sourceId}/snapshots dbcatSaveSnapshot',
      'POST /api/v1/dbcat/sources/{sourceId}/stop dbcatStopSource',
      'POST /api/v1/dict-batches dictBatchesUpload',
      'POST /api/v1/dict-batches/{id}/basket dictBatchesMarkBasket',
      'POST /api/v1/dict-batches/{id}/discard dictBatchesDiscard',
      'POST /api/v1/dict-batches/{id}/fixes dictBatchesFix',
      'POST /api/v1/dict-batches/{id}/revalidate dictBatchesRevalidate',
      'POST /api/v1/dict-batches/{id}/submit dictBatchesSubmit',
      'POST /api/v1/dict-batches/{id}/verify dictBatchesVerify',
      'POST /api/v1/dict-exports dictExportsCreate',
      'POST /api/v1/dictionary/changes/compare/download dictionaryDownloadCompare', // T-P5-301 2
      'POST /api/v1/dictionary/check dictionaryCheckItems',
      'POST /api/v1/dictionary/{kind}/{id}/purge dictionaryPurge',
      'POST /api/v1/dictionary/{kind}/{id}/rediagnose dictionaryRediagnose',
      'POST /api/v1/domain-groups domainGroupsCreate',
      'POST /api/v1/domain-groups/{id}/status domainGroupsSetStatus',
      'POST /api/v1/judge-projection/rebuild judgeProjectionRebuild',
      'POST /api/v1/me/delegation/end iamEndMyDelegation',
      'POST /api/v1/me/profile-request orgCreateMyProfileRequest',
      'POST /api/v1/me/profile-request/withdraw orgWithdrawMyProfileRequest',
      'POST /api/v1/me/role-request orgCreateMyRoleRequest',
      'POST /api/v1/me/role-request/withdraw orgWithdrawMyRoleRequest',
      'POST /api/v1/me/sessions/end iamEndMySession',
      'POST /api/v1/model-imports/{id}/commit modelImportsCommit',
      'POST /api/v1/model-imports/{id}/discard modelImportsDiscard',
      'POST /api/v1/model-imports/{id}/undo modelImportsUndo',
      'POST /api/v1/notifications/read notifyMarkRead',
      'POST /api/v1/ops/alerts/{alertId}/ack opsAckAlert',
      'POST /api/v1/org/mail/test orgTestMail',
      'POST /api/v1/projects orgCreateProject',
      'POST /api/v1/projects/{id}/close orgCloseProject',
      'POST /api/v1/publications publicationsCreate',
      'POST /api/v1/role-impact orgGetRoleImpact',
      'POST /api/v1/rule-policy/impacts rulePolicyStartImpact',
      'POST /api/v1/rule-policy/proposals rulePolicyPropose',
      'POST /api/v1/rule-policy/proposals/{id}/decide rulePolicyDecideProposal',
      'POST /api/v1/system-columns/cols systemLifeAddColumn',
      'POST /api/v1/system-columns/cols/{name}/restore systemLifeRestoreColumn',
      'POST /api/v1/systems catalogCreateSystem',
      'POST /api/v1/systems/purge-expired systemLifePurgeExpired',
      'POST /api/v1/systems/{code}/areas areasCreate',
      'POST /api/v1/systems/{code}/areas/bulk areasBulkRun',
      'POST /api/v1/systems/{code}/areas/purge-expired areasPurgeExpired',
      'POST /api/v1/systems/{code}/dbcat/sources dbcatCreateSource',
      'POST /api/v1/systems/{code}/delete systemLifeRemove',
      'POST /api/v1/systems/{code}/model-imports modelImportsUpload',
      'POST /api/v1/systems/{code}/model-imports/ddl modelImportsUploadDdl',
      'POST /api/v1/systems/{code}/naming-preview catalogPreviewNaming',
      'POST /api/v1/systems/{code}/purge systemLifePurge',
      'POST /api/v1/systems/{code}/restore systemLifeRestore',
      'POST /api/v1/systems/{code}/resume systemLifeResume',
      'POST /api/v1/systems/{code}/stop systemLifeStop',
      'POST /api/v1/type-impacts typesPreviewImpact',
      'POST /api/v1/type-requests typeRequestsCreate',
      'POST /api/v1/type-requests/{id}/reject typeRequestsReject',
      'POST /api/v1/type-requests/{id}/withdraw typeRequestsWithdraw',
      'POST /api/v1/types typesCreate',
      'POST /api/v1/types/{ab}/move typesMove',
      'POST /api/v1/types/{ab}/promote typesPromote',
      'POST /api/v1/types/{ab}/status typesSetStatus',
      'POST /api/v1/users iamCreateUser',
      'POST /api/v1/users/{id}/auth iamChangeUserAuth',
      'POST /api/v1/users/{id}/delete iamDeleteUser',
      'POST /api/v1/users/{id}/password-reset iamResetUserPassword',
      'POST /api/v1/users/{id}/resume iamResumeUser',
      'POST /api/v1/users/{id}/stop iamStopUser',
      'POST /api/v1/users/{id}/unlock iamUnlockUser',
      'PUT /api/v1/approval-policy approvalsUpdatePolicy',
      'PUT /api/v1/areas/{areaId}/entity-library/{entityId} modelRegisterLibraryEntity',
      'PUT /api/v1/areas/{areaId}/term-draft termDraftSave',
      'PUT /api/v1/areas/{areaId}/versions/{ver}/work modelVersionsSetWork',
      'PUT /api/v1/auth/policy authUpdatePolicy',
      'PUT /api/v1/common-batches/{id}/picks commonBatchesPick',
      'PUT /api/v1/common-batches/{id}/supplements/{codeId} commonBatchesSetSupplement',
      'PUT /api/v1/dbcat/sources/{sourceId}/exclusions dbcatSaveExclusions',
      'PUT /api/v1/dict-batches/{id}/mapping dictBatchesUpdateMapping',
      'PUT /api/v1/me/delegation iamSetMyDelegation',
      'PUT /api/v1/me/profile iamSetMyProfile',
      'PUT /api/v1/model-imports/{id}/choices modelImportsUpdateChoices',
      'PUT /api/v1/notify-prefs notifySetPrefs',
      'PUT /api/v1/org/info orgUpdateInfo',
      'PUT /api/v1/org/mail orgUpdateMail',
      'PUT /api/v1/rule-policy rulePolicySave',
      'PUT /api/v1/system-columns systemLifeUpdateColumns',
      'PUT /api/v1/systems/{code}/type-map typesUpdateSystemMap',
      'PUT /api/v1/types/{ab} typesUpdate',
    ]);
  });

  it('오류 응답은 ApiError 참조 · 예시 code는 domain 코드이고 그 상태 · x-errors와 맞다', () => {
    type Sc = { $ref?: string; oneOf?: Sc[]; properties?: Record<string, unknown>; required?: string[] };
    const comp = (r: string) => (built.components.schemas as Record<string, Sc>)[r.split('/').pop()!];
    const errorShaped = (sc: Sc | undefined): boolean => {
      if (!sc) return false;
      if (sc.$ref === '#/components/schemas/ApiError') return true;
      const t = sc.$ref ? comp(sc.$ref) : sc;
      if (!t) return false;
      if (t.oneOf) return t.oneOf.length > 0 && t.oneOf.every(errorShaped);
      return !!t.properties?.code && !!t.properties?.message && ['code', 'message'].every((k) => t.required?.includes(k));
    };
    expect(built.components.schemas!.ApiError).toBeDefined();
    for (const { method, op } of ops(built)) {
      const errs = op['x-errors']!;
      expect(Array.isArray(errs)).toBe(true);
      for (const code of errs) expect(ERROR_CODES).toContain(code);
      // [TPF138-06] 모든 operation은 500 SERVER_INTERNAL, 본문을 받는 요청(GET · HEAD 밖)은 VALIDATION_MALFORMED가 400 · 413 · 415(판정 ④)
      const hasBody = method !== 'GET' && method !== 'HEAD';
      expect(errs, `${method} 500`).toContain('SERVER_INTERNAL');
      if (hasBody) expect(errs, `${method} 본문`).toContain('VALIDATION_MALFORMED');
      const statuses = (c: string) => (c === 'VALIDATION_MALFORMED' && hasBody ? [400, 413, 415] : [ERRORS[c as keyof typeof ERRORS].status]);
      const byStatus = new Map<string, string[]>();
      for (const c of errs) for (const st of statuses(c)) byStatus.set(String(st), [...(byStatus.get(String(st)) ?? []), c]);
      for (const [status, codes] of byStatus) {
        const media = op.responses[status]?.content?.['application/json'];
        // ApiError, 또는 핸들러가 명시한 ApiError 꼴 확장(계약 조각 — 422 ModelCheckBlockedError · 409 ModelNextVersionConflict, TP2602-03): code · message 필수
        expect(errorShaped(media?.schema), `${method} ${status}`).toBe(true);
        expect(op.responses[status]!.description, status).toBe(`오류 — ${codes.join(' · ')}`);
        // 예시는 domain 상태가 이 칸인 code만(413 · 415의 VALIDATION_MALFORMED는 설명 · 스키마로만 — api-client 계약 검사 규칙)
        const sampled = codes.filter((c) => String(ERRORS[c as keyof typeof ERRORS].status) === status);
        expect(Object.values(media!.examples ?? {}).map((e) => e.value.code).sort()).toEqual([...sampled].sort());
      }
      // 오류 응답 칸은 x-errors에서만 생긴다
      const errStatuses = Object.keys(op.responses).filter((s) => /^[45]/.test(s));
      expect(errStatuses.sort()).toEqual([...byStatus.keys()].sort());
    }
  });

  it('설정 › 사용자(T-P1-05) — 쓰기는 400 · 403(자기 보호 · 권한 바뀜) · 404 · 409 · 500(감사 실패) 칸이 있고 등록은 201', () => {
    const patch = opOf(built, 'PATCH', '/api/v1/users/{id}')!;
    expect(patch['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SELF_ROLE_CHANGE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'SERVER_AUDIT_FAILED']));
    expect(Object.keys(patch.responses).sort()).toEqual(['200', '400', '401', '403', '404', '409', '413', '415', '500']); // 413 · 415 = 본문 해석(TPF138-06)
    const create = opOf(built, 'POST', '/api/v1/users')!;
    expect(Object.keys(create.responses).sort()).toEqual(['201', '400', '401', '403', '409', '413', '415', '500']);
    for (const p of ['/api/v1/users/{id}/password-reset', '/api/v1/users/{id}/unlock', '/api/v1/users/{id}/stop', '/api/v1/users/{id}/resume']) {
      expect(opOf(built, 'POST', p)!['x-errors'], p).toEqual(expect.arrayContaining(['FORBIDDEN_SELF_ROLE_CHANGE', 'CONFLICT_STATE', 'SERVER_AUDIT_FAILED']));
    }
    expect(opOf(built, 'GET', '/api/v1/users/{id}')!['x-errors']).toContain('NOT_FOUND');
  });

  it('x-errors는 가드 메타데이터 + 핸들러 @Errors에서 자동 — 로그인 · 감사 목록', () => {
    expect(opOf(built, 'POST', '/api/v1/auth/login')!['x-errors']).toEqual([
      'AUTH_INVALID_CREDENTIALS', 'AUTH_ACCOUNT_LOCKED', 'AUTH_ACCOUNT_STOPPED', 'AUTH_ACCOUNT_EXPIRED', 'AUTH_SSO_ONLY', 'AUTH_TEMP_PASSWORD_EXPIRED', 'SESSION_ORIGIN_MISMATCH',
      'VALIDATION_MALFORMED', 'SERVER_INTERNAL',
    ]);
    // [TPF138-06] 로그인의 400 · 413 · 415 VALIDATION_MALFORMED와 500 SERVER_INTERNAL이 응답 칸에 있다
    const login = opOf(built, 'POST', '/api/v1/auth/login')!;
    for (const [st, code] of [['400', 'VALIDATION_MALFORMED'], ['413', 'VALIDATION_MALFORMED'], ['415', 'VALIDATION_MALFORMED'], ['500', 'SERVER_INTERNAL']] as const) {
      expect(login.responses[st]?.content?.['application/json']?.schema, st).toEqual({ $ref: '#/components/schemas/ApiError' });
      expect(login.responses[st]?.description, st).toContain(code);
    }
    expect(opOf(built, 'GET', '/api/v1/audit/events')!['x-errors']).toEqual([
      'AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'SESSION_PASSWORD_CHANGE_REQUIRED', 'SESSION_PASSWORD_EXPIRED', 'FORBIDDEN', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL',
    ]);
    expect(opOf(built, 'GET', '/api/v1/auth/me')!['x-errors']).toEqual(['AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'SERVER_INTERNAL']);
  });
  it('[ARCH-13.6] 비밀번호 변경의 x-errors에 임시 비밀번호 기한 지남이 있다 — 변경 전용 세션이 살아 있어도 24시간이 지나면 소비를 거절한다(T-P1-04)', () => {
    const op = opOf(built, 'POST', '/api/v1/auth/password')!;
    expect(op['x-errors']).toEqual([
      'AUTH_REQUIRED', 'AUTH_TEMP_PASSWORD_EXPIRED', 'AUTH_PASSWORD_MISMATCH', 'AUTH_PASSWORD_WEAK', 'AUTH_PASSWORD_SAME',
      'SESSION_EXPIRED', 'SESSION_REVOKED', 'SESSION_ORIGIN_MISMATCH', 'SESSION_ACTOR_MISMATCH', 'VALIDATION_MALFORMED', 'SERVER_INTERNAL',
    ]);
    // 비밀번호 변경은 행위자 확인 대상(F-721 — domain 제외 목록 밖) · 로그인 · 로그아웃은 제외
    expect(op.parameters).toContainEqual({ $ref: '#/components/parameters/ActorId' });
    for (const p of ['/api/v1/auth/login', '/api/v1/auth/logout']) {
      const o = opOf(built, 'POST', p)!;
      expect(o['x-errors'], p).not.toContain('SESSION_ACTOR_MISMATCH');
      expect(JSON.stringify(o.parameters ?? []), p).not.toContain('ActorId');
    }
    // 401 응답 칸의 예시에도 그 코드가 있다(오류 응답 칸은 x-errors에서 만든다)
    expect(Object.values(op.responses['401']!.content!).flatMap((c) => Object.values(c.examples ?? {}).map((x) => x.value.code))).toContain('AUTH_TEMP_PASSWORD_EXPIRED');
  });
});

describe('x-perm 대조 — 가드 메타데이터 ↔ 내보낸 문서(F-113)', () => {
  it('커밋된 apps/api/openapi/openapi.json의 모든 operation x-perm = 가드 메타데이터(값 다름 0 · 문서에 없음 0 · 라우트 없음 0 · 표시 빠짐 0)', () => {
    const file = JSON.parse(readFileSync(OPENAPI_FILE, 'utf8')) as Doc;
    expect(routes.filter((r) => !r.excluded).length).toBe(288); // T-P6-201 SC-OPS 3 · T-P6-202 업무 영역 정리 13 · T-P5-407 시스템 컬럼 되돌리기 1 · T-P5-214 2 가져오기 후보 1 · T-P5-301 사전 시점 비교 2 · T-P5-404 W2 6(라이브러리 3 · 시스템 컬럼 3) · T-P5-209 dbcat C3 7 · T-P5-102 DDL 올리기 1 · 옮기기 계획 · 옮기기 · 참조 후보 3 · T-P5-204 dbcat C2 9개 · T-P5-002 iam-users 5 · home 1 · T-P5-203 dbcat C1 14개 · T-P4-203b 마이페이지 프로필 · 보안 6개 · T-P4-105b 시스템 정리 11개 · T-P4-102 org 17개 · T-P4-002b dict-readiness 1개 · T-P4-302 인증 7개 · T-P4-303 메일 설정 3개 · T-P4-202 iam-me 5개 · org 4개 · 감사 내보내기 1개 더함
    expect(comparePerms(routes, file)).toEqual([]);
  });

  it('라우트별 x-perm 값', () => {
    const table = Object.fromEntries(routes.filter((r) => !r.excluded).map((r) => [`${r.method} ${r.path}`, r.perm]));
    expect(table).toEqual({
      'POST /api/v1/auth/login': '@public',
      'POST /api/v1/auth/logout': '@session',
      'POST /api/v1/auth/password': '@session',
      'GET /api/v1/auth/me': '@session',
      // T-P4-302 — 인증 방식 · SSO · 비상 로그인(공개 다섯은 open-operations.json, D-143)
      'GET /api/v1/auth/options': '@public',
      'GET /api/v1/auth/sso/start': '@public',
      'POST /api/v1/auth/sso/saml/acs': '@public',
      'GET /api/v1/auth/sso/oidc/callback': '@public',
      'POST /api/v1/auth/break-glass': '@public',
      'GET /api/v1/auth/policy': 'users',
      'PUT /api/v1/auth/policy': 'users',
      'GET /api/v1/audit/events': 'audit.view',
      'GET /api/v1/audit/events/export': 'audit.view',
      'POST /api/v1/audit/client-events': ['model.edit', 'out.export', 'model.view'],
      'GET /api/v1/dictionary/search': 'dict.view',
      'GET /api/v1/dictionary/code-groups': 'dict.view',
      'GET /api/v1/dictionary/common-editions': 'dict.view',
      'GET /api/v1/dictionary/changes': 'dict.view',
      'POST /api/v1/dictionary/check': 'dict.request',
      'GET /api/v1/dictionary/check-context': 'dict.request',
      'GET /api/v1/dictionary/{kind}/{id}': 'dict.view',
      'GET /api/v1/candidates': 'dict.view',
      'POST /api/v1/candidates': 'dict.request',
      'GET /api/v1/candidates/{id}': 'dict.view',
      'POST /api/v1/candidates/{id}/link': 'cand.decide',
      'POST /api/v1/candidates/{id}/reject': 'cand.decide',
      'POST /api/v1/candidates/{id}/guide': 'cand.decide',
      'POST /api/v1/candidates/{id}/reopen': 'cand.decide',
      // T-P3-202b 공표 · 영구 삭제 · 연관 재진단
      'GET /api/v1/dictionary/changes/export': 'dict.view',
      // T-P5-301 — 사전 시점 비교 · 결과 내려받기(SC-16 W2)
      'GET /api/v1/dictionary/changes/compare': 'dict.view',
      'POST /api/v1/dictionary/changes/compare/download': 'dict.view',
      'GET /api/v1/dictionary/purge-log': ['dict.purge', 'audit.view'],
      'GET /api/v1/dictionary/{kind}/{id}/purge': 'dict.purge',
      'GET /api/v1/dictionary/{kind}/{id}/related': 'dict.view',
      'GET /api/v1/dictionary/{kind}/{id}/versions/{ver}/xlsx': 'dict.view',
      'POST /api/v1/dictionary/{kind}/{id}/purge': 'dict.purge',
      'POST /api/v1/dictionary/{kind}/{id}/rediagnose': 'dict.view',
      // T-P3-302 — 도메인 그룹 · 검수 기준
      'GET /api/v1/domain-groups': 'dict.view',
      'POST /api/v1/domain-groups': 'dict.group',
      'GET /api/v1/domain-groups/{id}': 'dict.view',
      'PATCH /api/v1/domain-groups/{id}': 'dict.group',
      'POST /api/v1/domain-groups/{id}/status': 'dict.group',
      'GET /api/v1/domain-classes/{id}': 'dict.view',
      'GET /api/v1/rule-policy': 'dict.view',
      'PUT /api/v1/rule-policy': 'rules.edit',
      'GET /api/v1/rule-policy/versions': 'dict.view',
      'GET /api/v1/rule-policy/versions/{ver}': 'dict.view',
      'POST /api/v1/rule-policy/impacts': 'rules.edit',
      'GET /api/v1/rule-policy/impacts/{id}': 'rules.edit',
      'GET /api/v1/rule-policy/proposals': 'dict.view',
      'POST /api/v1/rule-policy/proposals': 'dict.view',
      'POST /api/v1/rule-policy/proposals/{id}/decide': 'rules.edit',
      'GET /api/v1/publication-state': 'dict.view',
      'GET /api/v1/publications': 'dict.view',
      'GET /api/v1/publications/{round}': 'dict.view',
      'POST /api/v1/publications': 'dict.publish',
      'GET /api/v1/systems': 'model.view',
      'POST /api/v1/systems': 'settings',
      'GET /api/v1/systems/{code}': 'model.view',
      'PATCH /api/v1/systems/{code}': 'settings',
      'POST /api/v1/systems/{code}/naming-preview': 'model.view',
      'POST /api/v1/approvals': 'dict.request',
      'GET /api/v1/approvals': ['dict.view', 'model.view'],
      'GET /api/v1/approvals/{id}': ['dict.view', 'model.view'],
      'POST /api/v1/approvals/{id}/approve': ['appr.da', 'appr.biz', 'appr.final'],
      'POST /api/v1/approvals/{id}/reject': ['appr.da', 'appr.biz', 'appr.final'],
      'POST /api/v1/approvals/{id}/reject-items': ['appr.da', 'appr.final'],
      'POST /api/v1/approvals/{id}/withdraw': ['dict.request', 'model.submit', 'dict.common'],
      'POST /api/v1/approvals/{id}/comments': ['dict.view', 'model.view'],
      'POST /api/v1/approvals/{id}/undo': ['appr.da', 'appr.biz', 'appr.final'],
      'POST /api/v1/approvals/{id}/recheck': ['dict.view'],
      'GET /api/v1/approval-stats': ['appr.da', 'appr.final', 'settings'],
      'GET /api/v1/notifications': '@session',
      'POST /api/v1/notifications/read': '@session',
      'GET /api/v1/notify-prefs': '@session',
      'PUT /api/v1/notify-prefs': '@session',
      'GET /api/v1/events': '@session',
      'GET /api/v1/approval-policy': 'settings',
      'PUT /api/v1/approval-policy': 'settings',
      'GET /api/v1/systems/{code}/areas': 'model.view',
      'POST /api/v1/systems/{code}/areas': 'area.create',
      'GET /api/v1/areas/{areaId}': 'model.view',
      'PATCH /api/v1/areas/{areaId}': 'area.info',
      'GET /api/v1/areas/{areaId}/modeler-candidates': 'area.info',
      // T-P6-202 — 업무 영역 정리(조각 area-life, T-P6-101): 정리 · 옮기기 · 복제 · 모두 처리 = area.manage(Admin), 보관함 · 자동 영구 삭제 = model.view, 정리 요청 = model.edit
      'GET /api/v1/systems/{code}/areas/archive': 'model.view',
      'POST /api/v1/systems/{code}/areas/purge-expired': 'model.view',
      'GET /api/v1/areas/{areaId}/cleanup': 'area.manage',
      'POST /api/v1/areas/{areaId}/cleanup': 'area.manage',
      'POST /api/v1/areas/{areaId}/restore': 'area.manage',
      'POST /api/v1/areas/{areaId}/revive': 'area.manage',
      'POST /api/v1/areas/{areaId}/purge': 'area.manage',
      'GET /api/v1/areas/{areaId}/move-preview': 'area.manage',
      'POST /api/v1/areas/{areaId}/move': 'area.manage',
      'POST /api/v1/areas/{areaId}/clone': 'area.manage',
      'GET /api/v1/systems/{code}/areas/bulk-plan': 'area.manage',
      'POST /api/v1/systems/{code}/areas/bulk': 'area.manage',
      'POST /api/v1/areas/{areaId}/cleanup-requests': 'model.edit',
      'GET /api/v1/systems/{code}/type-map': 'model.view',
      'PUT /api/v1/systems/{code}/type-map': 'type.map',
      'GET /api/v1/types': 'dict.view',
      'POST /api/v1/types': ['type.std', 'type.add'],
      'GET /api/v1/types/{ab}': 'dict.view',
      'PUT /api/v1/types/{ab}': ['type.std', 'type.add'],
      'POST /api/v1/types/{ab}/move': ['type.std', 'type.add'],
      'POST /api/v1/types/{ab}/promote': 'type.std',
      'POST /api/v1/types/{ab}/status': ['type.std', 'type.add'],
      'POST /api/v1/type-impacts': ['type.std', 'type.add'],
      'GET /api/v1/type-log': 'dict.view',
      'GET /api/v1/type-requests': ['type.request', 'type.add'],
      'POST /api/v1/type-requests': 'type.request',
      'POST /api/v1/type-requests/{id}/reject': 'type.add',
      'POST /api/v1/type-requests/{id}/withdraw': 'type.request',
      // T-P2-302 엑셀 정의서 가져오기 — 쓰기 model.edit(새 영역이면 서비스가 area.create까지), 조회 model.view
      'POST /api/v1/systems/{code}/model-imports': 'model.edit',
      'POST /api/v1/systems/{code}/model-imports/ddl': 'model.edit',
      'GET /api/v1/areas/{areaId}/entities/{entityId}/move-plan': 'model.edit',
      'POST /api/v1/areas/{areaId}/entities/{entityId}/move': 'model.edit',
      'GET /api/v1/areas/{areaId}/ref-candidates': 'model.view',
      // 사전 엑셀 일괄(T-P3-103)
      'POST /api/v1/common-batches': 'dict.view',
      'GET /api/v1/common-batches': 'dict.view',
      'GET /api/v1/common-batches/{id}': 'dict.view',
      'GET /api/v1/common-batches/{id}/rows': 'dict.view',
      'GET /api/v1/common-batches/{id}/conflicts': 'dict.view',
      'PUT /api/v1/common-batches/{id}/picks': 'dict.common',
      'PUT /api/v1/common-batches/{id}/supplements/{codeId}': 'dict.common',
      'POST /api/v1/common-batches/{id}/submit': 'dict.common',
      'POST /api/v1/common-batches/{id}/discard': 'dict.view',
      'GET /api/v1/common-editions/{ver}/items': 'dict.view',
      'GET /api/v1/common-editions/compare': 'dict.view',
      'POST /api/v1/dict-batches': 'dict.view',
      'GET /api/v1/dict-batches': 'dict.view',
      'GET /api/v1/dict-baselines/latest': 'dict.view',
      'GET /api/v1/dict-readiness': 'dict.view',
      'GET /api/v1/dict-batches/{id}': 'dict.view',
      'GET /api/v1/dict-batches/{id}/rows': 'dict.view',
      'PUT /api/v1/dict-batches/{id}/mapping': 'dict.view',
      'POST /api/v1/dict-batches/{id}/fixes': 'dict.request',
      'GET /api/v1/dict-batches/{id}/plan': 'dict.view',
      'POST /api/v1/dict-batches/{id}/submit': 'dict.request',
      'POST /api/v1/dict-batches/{id}/verify': 'dict.request',
      'POST /api/v1/dict-batches/{id}/revalidate': 'dict.request',
      'POST /api/v1/dict-batches/{id}/basket': 'dict.request',
      'POST /api/v1/dict-batches/{id}/discard': 'dict.view',
      'GET /api/v1/dict-batches/{id}/files/{variant}': 'dict.view',
      'POST /api/v1/dict-exports': 'dict.view',
      'GET /api/v1/model-imports/{id}': 'model.view',
      'GET /api/v1/model-imports/{id}/issues': 'model.view',
      'GET /api/v1/model-imports/{id}/plan': 'model.view',
      'PUT /api/v1/model-imports/{id}/choices': 'model.edit',
      'POST /api/v1/model-imports/{id}/commit': 'model.edit',
      'POST /api/v1/model-imports/{id}/discard': 'model.edit',
      'POST /api/v1/model-imports/{id}/undo': 'model.edit',
      'GET /api/v1/areas/{areaId}/model-imports': 'model.view',
      'GET /api/v1/areas/{areaId}/ddl': 'model.view',
      'GET /api/v1/areas/{areaId}/ddl/gate': 'model.view',
      'POST /api/v1/areas/{areaId}/ddl/download': 'out.export',
      'GET /api/v1/areas/{areaId}/compliance': 'model.view',
      'POST /api/v1/areas/{areaId}/exports': 'out.export',
      'GET /api/v1/areas/{areaId}/exports': 'model.view',
      'GET /api/v1/exports/{id}': 'model.view',
      'GET /api/v1/exports/{id}/file': 'out.export',
      'GET /api/v1/exports/{id}/render-input': '@public',
      'GET /api/v1/areas/{areaId}/versions': 'model.view',
      'POST /api/v1/areas/{areaId}/versions/{ver}/submit': 'model.submit',
      'GET /api/v1/areas/{areaId}/versions/{ver}/snapshot': 'model.view',
      'GET /api/v1/approvals/{docId}/snapshot/items': 'model.view',
      'POST /api/v1/areas/{areaId}/versions/{ver}/next': 'model.edit',
      'PUT /api/v1/areas/{areaId}/versions/{ver}/work': 'model.edit',
      // T-P5-404 — 공통 엔터티 라이브러리 · 시스템 컬럼 세트 W2
      'GET /api/v1/systems/{code}/entity-library': 'model.view',
      'PUT /api/v1/areas/{areaId}/entity-library/{entityId}': 'model.edit',
      'DELETE /api/v1/areas/{areaId}/entity-library/{entityId}': 'model.edit',
      'GET /api/v1/system-columns/candidates': 'settings',
      'POST /api/v1/system-columns/cols': 'settings',
      'POST /api/v1/system-columns/cols/{name}/restore': 'settings',
      'DELETE /api/v1/system-columns/cols/{name}': 'settings',
      'POST /api/v1/areas/{areaId}/versions/{ver}/trash/purge': 'model.edit',
      'GET /api/v1/areas/{areaId}/versions/{ver}/phys-basis': 'model.view',
      'POST /api/v1/areas/{areaId}/versions/{ver}/phys-basis': 'model.edit',
      'GET /api/v1/areas/{areaId}/versions/{ver}/dict-links': 'model.view',
      'GET /api/v1/areas/{areaId}/versions/{ver}/people': 'model.view',
      'GET /api/v1/search': 'model.view',
      'GET /api/v1/areas/{areaId}/cc-candidates': 'model.submit',
      'GET /api/v1/areas/{areaId}/versions/{ver}/checkpoints': 'model.view',
      'GET /api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}': 'model.view',
      'GET /api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/changes': 'model.view',
      'POST /api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/restore': 'model.edit',
      'GET /api/v1/users': 'users',
      'POST /api/v1/users': 'users',
      'GET /api/v1/users/{id}': 'users',
      'PATCH /api/v1/users/{id}': 'users',
      'POST /api/v1/users/{id}/password-reset': 'users',
      'POST /api/v1/users/{id}/unlock': 'users',
      'POST /api/v1/users/{id}/stop': 'users',
      'POST /api/v1/users/{id}/resume': 'users',
      // T-P5-002 — iam-users · home 조각
      'GET /api/v1/users/{id}/delete-check': 'users',
      'POST /api/v1/users/{id}/delete': 'users',
      'POST /api/v1/users/{id}/auth': 'users',
      'GET /api/v1/user-system-options': 'users',
      'GET /api/v1/approval-gaps': ['users', 'settings'],
      'GET /api/v1/home/summary': '@session',
      'GET /api/v1/areas/{areaId}/versions/{ver}/std-align': 'model.view',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/apply': 'model.edit',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/judge': 'model.edit',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/preview': 'model.edit',
      'POST /api/v1/judge-projection/rebuild': 'settings',
      'POST /api/v1/areas/{areaId}/versions/{ver}/term-analysis': 'model.view',
      'GET /api/v1/areas/{areaId}/term-draft': 'model.view',
      'PUT /api/v1/areas/{areaId}/term-draft': 'model.view',
      'DELETE /api/v1/areas/{areaId}/term-draft': 'model.view',
      // T-P4-102 org(기관 정보 · 사업 · 관리 변경 확인 요청 · 영향 · 내 요청)
      'GET /api/v1/org/info': 'dict.view',
      'PUT /api/v1/org/info': 'settings',
      'GET /api/v1/projects': ['settings', 'users'],
      'POST /api/v1/projects': 'settings',
      'PATCH /api/v1/projects/{id}': 'settings',
      'GET /api/v1/projects/{id}/close-plan': 'users',
      'POST /api/v1/projects/{id}/close': 'users',
      'GET /api/v1/admin-requests': ['admin.confirm', 'users', 'settings'],
      'GET /api/v1/admin-requests/{id}': ['admin.confirm', 'users', 'settings'],
      'POST /api/v1/admin-requests/{id}/confirm': ['admin.confirm', 'users'],
      'POST /api/v1/admin-requests/{id}/reject': ['admin.confirm', 'users'],
      'POST /api/v1/admin-requests/{id}/withdraw': ['settings', 'users'],
      'POST /api/v1/role-impact': 'users',
      'GET /api/v1/me/admin-requests': '@session',
      'GET /api/v1/me/profile-request': '@session',
      'POST /api/v1/me/profile-request': '@session',
      'POST /api/v1/me/profile-request/withdraw': '@session',
      // T-P4-202 — 마이페이지(iam-me 조각) · 내 역할 변경 요청(세션 전용, D-147) · 사업 기간 미리보기(settings)
      'GET /api/v1/me/account': '@session',
      'GET /api/v1/me/permissions': '@session',
      'GET /api/v1/me/delegation': '@session',
      'PUT /api/v1/me/delegation': '@session',
      'POST /api/v1/me/delegation/end': '@session',
      // T-P4-203b(F-1441) — 마이페이지 프로필 · 보안(자기 자신 대상)
      'GET /api/v1/me/profile': '@session',
      'PUT /api/v1/me/profile': '@session',
      'GET /api/v1/me/profile/mail-check': '@session',
      'GET /api/v1/me/sessions': '@session',
      'POST /api/v1/me/sessions/end': '@session',
      'GET /api/v1/me/logins': '@session',
      'GET /api/v1/me/role-request': '@session',
      'POST /api/v1/me/role-request': '@session',
      'POST /api/v1/me/role-request/withdraw': '@session',
      'GET /api/v1/projects/{id}/period-plan': 'settings',
      // T-P4-303 메일 설정 · 시험 발송(D-143 ③ — 계약 auth-sso.openapi.json)
      'GET /api/v1/org/mail': 'settings',
      'PUT /api/v1/org/mail': 'settings',
      'POST /api/v1/org/mail/test': 'settings',
      // T-P6-201 SC-OPS — 시스템 상태 · 운영 알림(settings — Admin)
      'GET /api/v1/ops/status': 'settings',
      'GET /api/v1/ops/alerts': 'settings',
      'POST /api/v1/ops/alerts/{alertId}/ack': 'settings',
      // T-P4-105b — 시스템 정리 · 삭제 보관 · 코드 예약 · 시스템 컬럼(설정 = settings, 컬럼 읽기 · 만료 정리 = model.view)
      'GET /api/v1/system-admin/systems': 'settings',
      'GET /api/v1/system-codes/reserved': 'settings',
      'DELETE /api/v1/system-codes/reserved/{code}': 'settings',
      'GET /api/v1/system-columns': 'model.view',
      'PUT /api/v1/system-columns': 'settings',
      'POST /api/v1/systems/purge-expired': 'model.view',
      'POST /api/v1/systems/{code}/delete': 'settings',
      'POST /api/v1/systems/{code}/purge': 'settings',
      'POST /api/v1/systems/{code}/restore': 'settings',
      'POST /api/v1/systems/{code}/resume': 'settings',
      'POST /api/v1/systems/{code}/stop': 'settings',
      // T-P5-203 — DB 카탈로그 C1(보기 dbcat.view · 수집 dbcat.collect · 원천 dbcat.source)
      'GET /api/v1/systems/{code}/dbcat/sources': 'dbcat.view',
      'POST /api/v1/systems/{code}/dbcat/sources': 'dbcat.source',
      'PATCH /api/v1/dbcat/sources/{sourceId}': 'dbcat.source',
      'POST /api/v1/dbcat/sources/{sourceId}/stop': 'dbcat.source',
      'POST /api/v1/dbcat/sources/{sourceId}/resume': 'dbcat.source',
      'GET /api/v1/dbcat/sources/{sourceId}/extract-sql': 'dbcat.collect',
      'POST /api/v1/dbcat/sources/{sourceId}/previews': 'dbcat.collect',
      'GET /api/v1/dbcat/previews/{previewId}': 'dbcat.collect',
      'DELETE /api/v1/dbcat/previews/{previewId}': 'dbcat.collect',
      'POST /api/v1/dbcat/sources/{sourceId}/snapshots': 'dbcat.collect',
      'GET /api/v1/dbcat/sources/{sourceId}/snapshots': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/diff': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/tables': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/table': 'dbcat.view',
      // T-P5-204 — DB 카탈로그 C2
      'GET /api/v1/areas/{areaId}/dbcat/summary': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/alter': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/conform': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/conform/export': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/match': 'dbcat.view',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/match/export': 'dbcat.view',
      'GET /api/v1/systems/{code}/dbcat/outputs': 'dbcat.view',
      'GET /api/v1/systems/{code}/dbcat/summary': 'dbcat.view',
      'PUT /api/v1/dbcat/sources/{sourceId}/exclusions': 'dbcat.source',
      // T-P5-209 — DB 카탈로그 C3(가져오기 dbcat.import · 보관 보기 dbcat.archive)
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import-preview': 'dbcat.import',
      'POST /api/v1/dbcat/snapshots/{snapshotId}/import': 'dbcat.import',
      'GET /api/v1/dbcat/snapshots/{snapshotId}/import-candidates': 'dbcat.view', // T-P5-214 2 — 가져오기 후보(F-1665)
      'GET /api/v1/dbcat/archive/sources': 'dbcat.archive',
      'GET /api/v1/dbcat/archive/sources/{sourceId}/snapshots': 'dbcat.archive',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/tables': 'dbcat.archive',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/table': 'dbcat.archive',
      'GET /api/v1/dbcat/archive/snapshots/{snapshotId}/diff': 'dbcat.archive',
    });
    expect(routes.filter((r) => r.excluded).map((r) => r.path).sort()).toEqual(['/healthz', '/readyz']);
  });

  describe('대조가 실제로 잡는다 — 시험용 가짜 컨트롤러', () => {
    const FakeController = fakeController('fake', {
      a: [Can('audit.view'), Get('a')],
      b: [SessionOnly(), Get('b')],
      c: [Get('c')], // 권한 표시 빠짐
      d: [Public(), Post('d/:id')],
    });
    const fakeRoutes = collectRoutes([FakeController]);
    const fakeDoc = (over: Record<string, unknown> = {}) => ({
      paths: {
        '/api/v1/fake/a': { get: { operationId: 'fakeA', 'x-perm': 'audit.view' } },
        '/api/v1/fake/b': { get: { operationId: 'fakeB', 'x-perm': '@session' } },
        '/api/v1/fake/c': { get: { operationId: 'fakeC' } },
        '/api/v1/fake/d/{id}': { post: { operationId: 'fakeD', 'x-perm': '@public' } },
        ...over,
      },
    });

    it('표시 빠진 라우트만 있으면 그것 하나만 실패', () => {
      expect(comparePerms(fakeRoutes, fakeDoc())).toEqual(['GET /api/v1/fake/c: 권한 표시 없음 — @Public · @Can · @SessionOnly 중 하나를 붙이세요(가드는 지금 세션만 확인합니다)']);
    });
    it('값 다름', () => {
      const p = comparePerms(fakeRoutes, fakeDoc({ '/api/v1/fake/a': { get: { 'x-perm': 'dict.view' } } }));
      expect(p).toContain('GET /api/v1/fake/a: x-perm 「"dict.view"」이 가드의 「"audit.view"」과 다릅니다');
    });
    it('문서에 없음 · 라우트 없음', () => {
      const d = fakeDoc();
      delete (d.paths as Record<string, unknown>)['/api/v1/fake/b'];
      (d.paths as Record<string, unknown>)['/api/v1/fake/z'] = { put: { 'x-perm': '@session' } };
      const p = comparePerms(fakeRoutes, d);
      expect(p).toContain('GET /api/v1/fake/b: 문서에 없는 라우트입니다');
      expect(p).toContain('PUT /api/v1/fake/z: 앱에 없는 operation입니다');
    });
    it('공개 표시가 권한 id보다 앞선다(가드와 같은 순서) · 세션 표시보다 권한 id가 앞선다', () => {
      const PrecController = fakeController('p', { x: [Public(), Can('audit.view'), Get('x')], y: [SessionOnly(), Can('audit.view'), Get('y')] });
      expect(collectRoutes([PrecController]).map((r) => r.perm)).toEqual(['@public', 'audit.view']);
    });
    it('@Errors · 가드에서 x-errors를 만든다(쓰기 요청은 출처 검사 · 변경 전용 세션 허용이면 변경 요구 없음)', () => {
      const ErrController = fakeController('e', { x: [PwChangeAllowed(), SessionOnly(), Errors('CONFLICT_STATE', 'AUTH_PASSWORD_WEAK'), Post()] });
      expect(collectRoutes([ErrController])[0]!.errors).toEqual(['AUTH_REQUIRED', 'AUTH_PASSWORD_WEAK', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'SESSION_ORIGIN_MISMATCH', 'SESSION_ACTOR_MISMATCH', 'VALIDATION_MALFORMED', 'CONFLICT_STATE', 'SERVER_INTERNAL']);
      // 공개 쓰기는 세션이 없으므로 행위자 확인도 없다
      const PubController = fakeController('pub', { x: [Public(), Post()] });
      expect(collectRoutes([PubController])[0]!.errors).not.toContain('SESSION_ACTOR_MISMATCH');
    });
  });

  it('가드가 같은 메타데이터로 판정한다 — 세션 없음 → 공개만 통과 · 권한 없는 세션 → 권한 id만 403 · 변경 전용 세션 → 변경 허용만', async () => {
    const actor = { id: 'u1', name: '시험', roles: [], systems: [], status: 'active' } as unknown as Actor;
    // 쓰기 요청은 공용 클라이언트처럼 세션 계정의 행위자 헤더를 붙인다(F-721) — 헤더 없는 경우는 아래에서 따로
    const run = async (r: RouteInfo, session: unknown, headers: Record<string, string> = { 'x-neodb-actor': actor.id }) => {
      // pwDays — 임시 비밀번호가 아닌 변경 전용 세션(기한 지남)의 문구 값(TP4302-06)
      const guard = new AppGuard(new Reflector(), { resolve: async () => (session ? { session } : { reason: 'SESSION_EXPIRED' }), pwDays: async () => 90 } as never);
      const req = { method: r.method, url: r.path, headers, cookies: { neodb_sid: 't' } };
      // 응답(reply)은 요청 마감(@RequestDeadline — 상태 API) 경로에서 가드가 수신 경과 시간을 읽는다(TP6201-RR1-03)
      const ctx = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ elapsedTime: 0 }) }), getHandler: () => r.handler, getClass: () => r.controller } as never;
      try { return await guard.canActivate(ctx); } catch (e) { return (e as HttpException).getStatus(); }
    };
    for (const r of routes.filter((x) => !x.excluded)) {
      expect(await run(r, null)).toBe(r.perm === '@public' ? true : 401);
      expect(await run(r, { actor, pwChangeOnly: false, sessionId: 's' })).toBe(r.perm === '@public' || r.perm === '@session' || permIdsOf(r.perm).some((p) => canUser(baseCtx(), actor, p)) ? true : 403); // 역할 *(dict.view)은 역할 없는 계정도 허용
      const pwOk = readPermMeta(new Reflector(), [r.handler, r.controller]).pwChangeAllowed;
      if (r.perm !== '@public') expect(await run(r, { actor, pwChangeOnly: true, sessionId: 's' })).toBe(pwOk ? (r.perm === '@session' ? true : 403) : 403);
      // [F-721] 문서가 행위자 확인을 적은 라우트(x-errors SESSION_ACTOR_MISMATCH)만 가드가 헤더 없음 · 다른 계정을 409로 — 변경 전용 · 권한보다 먼저
      const checked = r.errors.includes('SESSION_ACTOR_MISMATCH');
      for (const headers of [{}, { 'x-neodb-actor': 'u2' }]) {
        for (const pwChangeOnly of [false, true]) {
          const got = await run(r, { actor, pwChangeOnly, sessionId: 's' }, headers);
          if (checked) expect(got, `${r.method} ${r.path}`).toBe(409);
          else if (r.perm !== '@public') expect(got, `${r.method} ${r.path}`).not.toBe(409);
        }
      }
    }
  });
});

describe('내보내기 · 계약 검사', () => {
  it('같은 코드면 같은 글자 — 두 번 만들어도 같고 커밋된 파일과 같다(2칸 들여쓰기 · 끝 줄바꿈)', async () => {
    const a = serializeDocument(built);
    const b = serializeDocument(await buildOpenApiDocument());
    expect(a).toBe(b);
    expect(a.endsWith('}\n')).toBe(true);
    expect(a).toContain('\n  "openapi"');
    // 커밋된 파일과 같다 — Windows core.autocrlf 체크아웃의 CRLF는 git이 LF로 되돌리므로 줄바꿈만 맞춰 비교
    expect(readFileSync(OPENAPI_FILE, 'utf8').replace(/\r\n/g, '\n')).toBe(a);
  });

  it('writeOpenApiDocument — 파일에 같은 글자를 쓰고 operation 수를 돌려준다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-openapi-'));
    try {
      const file = join(dir, 'sub', 'openapi.json');
      expect(await writeOpenApiDocument(file)).toBe(288); // T-P6-201 SC-OPS 3 · T-P6-202 업무 영역 정리 13 · T-P5-407 시스템 컬럼 되돌리기 1 · T-P5-214 2 가져오기 후보 1 · T-P5-301 사전 시점 비교 2 · T-P5-404 W2 6(라이브러리 3 · 시스템 컬럼 3) · T-P5-209 dbcat C3 7 · T-P5-102 DDL 올리기 1 · 옮기기 계획 · 옮기기 · 참조 후보 3 · T-P5-204 dbcat C2 9개 · T-P5-002 iam-users 5 · home 1 · T-P5-203 dbcat C1 14개 · T-P4-203b 마이페이지 프로필 · 보안 6개 · T-P4-105b 시스템 정리 11개 · T-P4-102 org 17개 · T-P4-002b dict-readiness 1개 · T-P4-302 인증 7개 · T-P4-303 메일 설정 3개 · T-P4-202 iam-me 5개 · org 4개 · 감사 내보내기 1개 더함
      expect(readFileSync(file, 'utf8')).toBe(serializeDocument(built));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('api:check — 남은 위반은 허용 목록(02c가 바꿈)에 없는 공개 · 세션 operation뿐', () => {
    const file = JSON.parse(readFileSync(OPENAPI_FILE, 'utf8'));
    const open = new Set(routes.filter((r) => r.perm === '@public' || r.perm === '@session').map((r) => `${r.method} ${r.path}`));
    const res = runCheck(file);
    if (!res.ok) throw new Error(res.message);
    const violations = res.violations;
    // 지금 허용 목록(시험용 조각 기준 authLogin 하나) — 세션 표시 3개가 남는다. 02c가 목록을 바꾸면 0이 된다
    expect(violations.length).toBeLessThanOrEqual(open.size);
    for (const v of violations) {
      expect(v.reason).toContain('허용 목록');
      expect([...open].some((k) => v.where.startsWith(k))).toBe(true);
    }
  });
});
