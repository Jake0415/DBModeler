// 엑셀 정의서 가져오기 가짜 서버 — 화면 시험용(dictRequestServer.ts 방식, MSW 없음). 모양은 계약 조각 model-imports.openapi.json 스키마 그대로.
// 업로드(멀티파트)는 api-client를 거치지 않고 전역 fetch로 간다(uploadPort.ts — F-435) → stubUploadFetch로 같은 responder에 잇는다.
// 묶음 상태: 업로드 → reading(readsLeft번 GET 동안 progress가 오른다) → ready | failed. 쓰기는 If-Match = 묶음 rev(다르면 409), 차례 응답(queue)이 먼저.
import type { ImportIssue, ImportSummary, ModelImport, ModelImportCommitResult, ModelImportHistoryEntry, ModelImportPlan, ModelImportUndoResult, PlanTable, SheetMapping } from '@neodb/api-client';
import type { Responder } from './render';

export type Canned = { status: number; body?: unknown } | 'network';
type Answer = { status: number; body?: unknown };

export const issue = (o: Partial<ImportIssue> & { msg: string }): ImportIssue => ({
  code: 'X',
  col: '',
  lv: 'warn',
  n: 1,
  params: null,
  row: 2,
  sheet: '테이블 설계',
  tablePhys: null,
  whole: false,
  ...o,
});

export const ptable = (o: Partial<PlanTable> & { phys: string }): PlanTable => ({
  action: 'add',
  fileDiff: null,
  hiddenMatches: 0,
  issues: [],
  matches: [],
  revive: null,
  reviveChoice: null,
  ...o,
});

const SUM0 = { blocking: 0, columns: 0, dup: 0, errors: 0, excluded: 0, ok: 0, relations: 0, revived: 0, skipped: 0, warns: 0 };

/** 계획 응답 — tables · 요약 일부만 주면 나머지는 0 · 빈 값. 초안은 테이블마다 논리명 · 컬럼 2개(첫 컬럼 PK) */
export function planOf(o: { tables?: PlanTable[]; summary?: Partial<ModelImportPlan['plan']['summary']>; gate?: ModelImportPlan['commitGate']; target?: 'new_area' | 'existing_area'; areaId?: string | null; relations?: ModelImportPlan['plan']['relations']; planSeq?: number; hiddenRelations?: number } = {}): ModelImportPlan {
  const tables = o.tables ?? [ptable({ phys: 'EMP_M' }), ptable({ phys: 'DEPT_M' })];
  const col = (phys: string, pk: boolean) => ({ at: { sheet: '테이블 설계', row: 2 }, defaultValue: null, desc: null, fkCand: null, len: '10', logical: phys, phys, pk, required: pk, scale: null, t: 'VARCHAR2' });
  return {
    batchId: 'imp-1',
    commitGate: o.gate ?? 'ok',
    draftVer: 1,
    draft: { ver: 1, tables: tables.map((t, i) => ({ at: { sheet: '테이블 설계', row: 2 + i * 2 }, columns: [col(`${t.phys}_ID`, true), col('NM', false)], desc: null, descAlts: [], logical: `${t.phys} 논리`, logicalAlts: [], phys: t.phys })) },
    plan: { areaId: o.areaId ?? null, hiddenRelations: o.hiddenRelations ?? 0, relations: o.relations ?? [], summary: { ...SUM0, ok: tables.filter((t) => t.action === 'add' || t.action === 'revive').length, columns: tables.length * 2, ...o.summary }, tables, target: o.target ?? 'new_area' },
    planSeq: o.planSeq ?? 3,
    plannedAt: '2026-12-08T00:00:00.000Z',
  };
}

export function batchOf(o: Partial<ModelImport> = {}): ModelImport {
  return {
    appliedAt: null,
    areaId: null,
    areaName: '인사',
    baseSeq: null,
    baseVer: null,
    basis: { dictRev: null, editionVer: null, namingTemplateId: null, namingTemplateVer: null, rulesVer: null, typeMapRev: null },
    by: 'tmod',
    byName: '시험 모델러(외주)',
    changeBatchId: null,
    choices: { asReference: [], revive: {}, skipBlocked: false },
    createdAt: '2026-12-08T00:00:00.000Z',
    errorCode: null,
    fileBytes: 1000,
    fileName: '인사.xlsx',
    fileSha256: 'a'.repeat(64),
    id: 'imp-1',
    kind: 'model_def',
    progress: 0,
    rev: 1,
    status: 'reading',
    systemCode: 'ERP',
    target: 'new_area',
    updatedAt: '2026-12-08T00:00:00.000Z',
    ...o,
  };
}

const summaryOf = (p: ModelImportPlan): ImportSummary => ({ ...p.plan.summary, tables: p.plan.tables.length });

export interface FakeImports {
  responder: Responder;
  /** 지금 묶음(업로드 뒤) */
  batch: ModelImport | null;
  plan: ModelImportPlan;
  issues: ImportIssue[];
  /** reading으로 답할 GET 횟수 — 0이면 첫 GET에 끝 상태 */
  readsLeft: number;
  /** 읽기 끝 상태 — failed면 errorCode */
  failCode: string | null;
  history: ModelImportHistoryEntry[];
  undoPlan: ModelImportUndoResult;
  /** (선택) alsoRemove별 계획 — dryRun · 실행 모두 이 계획으로 셈(seq 대조 포함) */
  undoPlanFor?: (alsoRemove: string[]) => ModelImportUndoResult;
  commitResult: ModelImportCommitResult;
  /** 요청별 차례 응답 — 키: upload · get · plan · issues · choices · commit · discard · undo · history */
  queue: Partial<Record<string, Canned[]>>;
  uploads: Array<{ fields: Record<string, string>; fileName: string; key: string | null }>;
  sent: Array<{ op: string; id: string; ifMatch: string | null; key: string | null; body: unknown }>;
  /** 다음 업로드의 묶음 id들(차례로) */
  nextIds: string[];
  /** 다음 commit에서 서버가 다시 계획한 결과가 다르다 — 실제 서버처럼 새 계획(planSeq + 1) · rev + 1을 저장하고 409 IMPORT_PLAN_CHANGED(model-imports.service.ts 270 ~ 275줄) */
  planChangeOnCommit: ModelImportPlan | null;
  /** 업로드 응답을 이 약속이 풀릴 때까지 늦춘다(늦게 온 응답 시험) */
  uploadGate: Promise<void> | null;
  /** 묶음 상세의 시트별 머리글 매핑(rules mapHeaders — 서버 읽기 결과). 기본 빈 목록 */
  sheets: SheetMapping[];
}

const conflict = (code: string, message: string, detail?: unknown): Answer => ({ status: 409, body: { code, message, ...(detail === undefined ? {} : { detail }) } });

export function fakeImports(next: Responder): FakeImports {
  const seen = new Map<string, Answer>();
  // 이력 행의 묶음(완료 화면 밖) — 이력에서 취소를 누르면 그 묶음을 읽는다
  const others = new Map<string, ModelImport>();
  const batchById = (id: string): ModelImport | null => {
    if (f.batch && f.batch.id === id) return f.batch;
    const h = f.history.find((x) => x.id === id);
    if (!h) return null;
    if (!others.has(id)) others.set(id, batchOf({ id, status: h.status, rev: 5, fileName: h.fileName }));
    return others.get(id)!;
  };
  const f: FakeImports = {
    batch: null,
    plan: planOf(),
    issues: [],
    readsLeft: 0,
    failCode: null,
    history: [],
    undoPlan: { areaDeleted: true, changeBatchId: null, dryRun: true, edited: [], relations: 1, remove: 2, seq: 7 },
    commitResult: { areaId: 'a-new', changeBatchId: 'cb-1', created: { area: true, columns: 4, relations: 1, revived: 0, tables: 2 }, ver: 1 },
    queue: {},
    uploads: [],
    sent: [],
    nextIds: [],
    planChangeOnCommit: null,
    uploadGate: null,
    sheets: [],
    responder: async (url, init) => {
      const method = init.method ?? 'GET';
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const headers = new Headers(init.headers);
      const take = (k: string): Answer | undefined => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      // 업로드 — 멀티파트(FormData)
      if (method === 'POST' && /^\/api\/v1\/systems\/[^/]+\/model-imports$/.test(path)) {
        const fd = init.body as FormData;
        const fields: Record<string, string> = {};
        let fileName = '';
        fd.forEach((v, k) => {
          if (typeof v === 'string') fields[k] = v;
          else fileName = (v as File).name;
        });
        const key = headers.get('idempotency-key');
        f.uploads.push({ fields, fileName, key });
        if (f.uploadGate) await f.uploadGate;
        const r = take('upload');
        if (r) return r;
        const id = f.nextIds.shift() ?? `imp-${f.uploads.length}`;
        f.batch = batchOf({ id, fileName, target: (fields.target as ModelImport['target']) ?? 'new_area', areaName: fields.areaName ?? null, areaId: fields.areaId ?? null, systemCode: path.split('/')[4]! });
        f.plan = { ...f.plan, batchId: id };
        return { status: 202, body: f.batch };
      }
      const m = /^\/api\/v1\/model-imports\/([^/]+)(?:\/([a-z]+))?$/.exec(path);
      if (m) {
        const id = decodeURIComponent(m[1]!);
        const op = m[2] ?? 'get';
        const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
        const key = headers.get('idempotency-key');
        f.sent.push({ op, id, ifMatch: headers.get('if-match'), key, body });
        const r = take(op);
        if (r) return r;
        const b = batchById(id);
        if (!b) return { status: 404, body: { code: 'NOT_FOUND', message: '찾지 못했습니다. 찾는 대상이 없습니다. 주소를 확인하세요' } };
        if (method === 'GET' && op === 'get') {
          if (b.status === 'reading') {
            if (f.readsLeft > 0) {
              f.readsLeft -= 1;
              b.progress = Math.min(90, b.progress + 40);
            } else if (f.failCode) Object.assign(b, { status: 'failed', errorCode: f.failCode, progress: 100, rev: b.rev + 1 });
            else Object.assign(b, { status: 'ready', progress: 100, rev: b.rev + 1 });
          }
          return { status: 200, body: { batch: { ...b }, sheets: f.sheets, summary: b.status === 'ready' ? summaryOf(f.plan) : null } };
        }
        if (method === 'GET' && op === 'plan') return { status: 200, body: f.plan };
        if (method === 'GET' && op === 'issues') {
          const lv = u.searchParams.get('lv');
          return { status: 200, body: { items: f.issues.filter((x) => !lv || x.lv === lv), nextCursor: null } };
        }
        const ifm = headers.get('if-match');
        if (ifm !== String(b.rev)) return conflict('CONFLICT_STALE_REVISION', '저장하지 않았습니다. 그사이 다른 사람이 바꿨습니다. 새로고침한 뒤 다시 하세요');
        if (method === 'PUT' && op === 'choices') {
          const c = body as { choices: ModelImport['choices']; target?: ModelImport['target']; areaName?: string; areaId?: string };
          // 실제 서버: 트랜잭션 안 재계획 → 계획 저장(planSeq + 1) · rev + 1
          Object.assign(b, { choices: c.choices, rev: b.rev + 1 });
          f.plan = { ...f.plan, planSeq: f.plan.planSeq + 1 };
          if (c.target) Object.assign(b, { target: c.target, areaName: c.areaName ?? null, areaId: c.areaId ?? null });
          return { status: 200, body: { batch: { ...b }, sheets: [], summary: summaryOf(f.plan) } };
        }
        if (method === 'POST' && op === 'discard') {
          Object.assign(b, { status: 'discarded', rev: b.rev + 1 });
          return { status: 200, body: { ...b } };
        }
        if (method === 'POST' && op === 'commit') {
          if (key && seen.has(key)) return seen.get(key)!;
          // 실제 서버(model-imports.service.ts 265줄): 받은 planSeq가 저장 계획과 다르면 409 CONFLICT_STALE_REVISION
          if ((body as { planSeq?: number }).planSeq !== f.plan.planSeq) return conflict('CONFLICT_STALE_REVISION', '저장하지 않았습니다. 그사이 다른 사람이 바꿨습니다. 새로고침한 뒤 다시 하세요');
          if (f.planChangeOnCommit) {
            f.plan = { ...f.planChangeOnCommit, batchId: b.id, planSeq: f.plan.planSeq + 1 };
            f.planChangeOnCommit = null;
            Object.assign(b, { rev: b.rev + 1 });
            return conflict('IMPORT_PLAN_CHANGED', '가져오지 않았습니다. 그사이 계획이 바뀌었습니다. 바뀐 계획을 확인한 뒤 다시 하세요', { basis: [], changes: [{ table: 'EMP_M', before: '추가', after: '건너뜀' }] });
          }
          Object.assign(b, { status: 'applied', rev: b.rev + 1, areaId: f.commitResult.areaId, changeBatchId: f.commitResult.changeBatchId });
          const ok = { status: 200, body: f.commitResult };
          if (key) seen.set(key, ok);
          return ok;
        }
        if (method === 'POST' && op === 'undo') {
          const ub = body as { dryRun: boolean; seq?: number; alsoRemove?: string[] };
          // 함께 지울 항목(alsoRemove)에 따라 서버가 다시 센 계획(TPFC1-01) — 없으면 고정 계획
          const plan = f.undoPlanFor?.(ub.alsoRemove ?? []) ?? f.undoPlan;
          if (ub.dryRun) return { status: 200, body: plan };
          // 실제 서버(383 ~ 384줄): 확인 창의 seq와 지금 seq가 다르면 409 IMPORT_PLAN_CHANGED
          if (ub.seq !== plan.seq) return conflict('IMPORT_PLAN_CHANGED', '취소하지 않았습니다. 그사이 바뀌었습니다. 다시 확인하세요', { basis: [], changes: [] });
          Object.assign(b, { status: 'undone', rev: b.rev + 1 });
          return { status: 200, body: { ...plan, dryRun: false, changeBatchId: 'cb-undo' } };
        }
      }
      if (method === 'GET' && /^\/api\/v1\/areas\/[^/]+\/model-imports$/.test(path)) {
        f.sent.push({ op: 'history', id: path.split('/')[4]!, ifMatch: null, key: null, body: undefined });
        const r = take('history');
        if (r) return r;
        return { status: 200, body: { items: f.history, nextCursor: null } };
      }
      return next(url, init);
    },
  };
  return f;
}

export const sentOp = (f: FakeImports, op: string) => f.sent.filter((s) => s.op === op);

/** 업로드 포트가 쓰는 전역 fetch를 가짜 서버로 — renderApp의 api-client fetch와 같은 응답 모양 */
export function uploadFetch(responder: Responder): typeof fetch {
  return async (input, init = {}) => {
    const r = await responder(String(input), init);
    if (r instanceof Response) return r;
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
}

/** .xlsx 파일(내용은 보지 않는다 — 서버가 읽는다) */
export const xlsx = (name = '인사_양식.xlsx', size = 1000): File => {
  const f = new File(['PK'], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  if (size !== 2) Object.defineProperty(f, 'size', { value: size });
  return f;
};

export const histEntry = (o: Partial<ModelImportHistoryEntry> = {}): ModelImportHistoryEntry => ({
  appliedAt: '2026-12-08T01:02:00.000Z',
  by: 'tmod',
  byName: '시험 모델러(외주)',
  changeBatchId: 'cb-1',
  excluded: 0,
  fileName: '인사.xlsx',
  id: 'imp-1',
  kind: 'model_def',
  status: 'applied',
  tables: 2,
  undoable: true,
  ver: 1,
  undoableHere: true,
  ...o,
});
