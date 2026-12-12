/**
 * common-editions 계약(T-P3-602a) — 계약 조각 packages/api-client/contract/fragments/common-editions.openapi.json의 schemas(ApiError 제외) · operation 매개변수 · 성공 응답을 그대로 옮겼다.
 * 조각과 같은지는 test/common-editions/common-editions-contract.test.ts가 본다.
 */
const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });

export const COMMON_EDITIONS_SCHEMAS = {
  EditionVer: { type: 'string', pattern: '^\\d{4}\\.(0[1-9]|1[0-2])$', description: '판 표기(domain COMMON_VER_RE)' },
  CommonKind: { type: 'string', enum: ['word', 'domain', 'term', 'code'] },
  CommonChange: { type: 'string', enum: ['add', 'change', 'retire'], description: '신규 · 변경(다시 사용 포함) · 폐기(사용 중지)' },
  CommonBatchUpload: { type: 'object', required: ['file', 'ver'], additionalProperties: false, properties: { file: { type: 'string', format: 'binary', description: '.xlsx, 20971520바이트 이하' }, ver: ref('EditionVer') } },
  CommonCounts: {
    type: 'object', additionalProperties: false,
    required: ['add', 'change', 'retire', 'word', 'domain', 'term', 'code', 'newWord', 'newDomain', 'newTerm', 'block', 'warn', 'satisfied'],
    properties: {
      add: { type: 'integer' }, change: { type: 'integer' }, retire: { type: 'integer' }, word: { type: 'integer' }, domain: { type: 'integer' }, term: { type: 'integer' }, code: { type: 'integer' },
      newWord: { type: 'integer' }, newDomain: { type: 'integer' }, newTerm: { type: 'integer' }, block: { type: 'integer' }, warn: { type: 'integer' },
      satisfied: { type: 'integer', description: '값까지 같은 기관 항목이 있어 뺀 신규' },
    },
    description: 'domain CommonCounts',
  },
  CommonApply: {
    type: 'object', additionalProperties: false, required: ['state', 'done', 'error', 'at'],
    properties: {
      state: { type: 'string', enum: ['none', 'queued', 'running', 'failed', 'done'] }, done: { type: 'integer', minimum: 0, description: '반영한 행 수(진행률)' },
      error: { type: ['string', 'null'] }, at: { type: ['string', 'null'], format: 'date-time' },
    },
    description: '반영 작업(domain COMMON_APPLY_STATES)',
  },
  CommonDocRef: {
    type: 'object', additionalProperties: false, required: ['id', 'step', 'title', 'n'],
    properties: { id: { type: 'string' }, step: { type: 'string', enum: ['da', 'biz', 'final', 'done', 'rejected', 'withdrawn'] }, title: { type: 'string' }, n: { type: 'integer', minimum: 0 } },
  },
  CommonBatch: {
    type: 'object', additionalProperties: false,
    required: ['id', 'no', 'status', 'ver', 'baseVer', 'baseRound', 'round', 'by', 'byName', 'mine', 'createdAt', 'submittedAt', 'expiresAt', 'fileName', 'rowsTotal', 'rowsDone', 'counts', 'picked', 'errorCode', 'errorMsg', 'rev', 'stale', 'doc', 'apply'],
    properties: {
      id: { type: 'string', format: 'uuid' }, no: { type: 'string', pattern: '^CE-\\d{4}-\\d{4,}$' }, status: { type: 'string', enum: ['reading', 'ready', 'failed', 'submitted', 'discarded'] },
      ver: { type: 'string' }, baseVer: { type: ['string', 'null'] }, baseRound: { type: ['integer', 'null'] }, round: { type: ['integer', 'null'], description: '신청한 제정차수' },
      by: { type: 'string' }, byName: { type: 'string' }, mine: { type: 'boolean' },
      createdAt: { type: 'string', format: 'date-time' }, submittedAt: { type: ['string', 'null'], format: 'date-time' }, expiresAt: { type: ['string', 'null'], format: 'date-time' },
      fileName: { type: 'string' }, rowsTotal: { type: 'integer', minimum: 0 }, rowsDone: { type: 'integer', minimum: 0 },
      counts: { oneOf: [ref('CommonCounts'), { type: 'null' }], description: 'warn은 저장한 집계 + 보는 사람의 범위에서 쓰이는 폐기 행(rules commonCountsSeen)' }, picked: { type: 'integer', minimum: 0 },
      errorCode: { type: ['string', 'null'] }, errorMsg: { type: ['string', 'null'] }, rev: { type: 'integer', minimum: 1 },
      stale: { type: 'boolean', description: '비교한 뒤 사전이나 판이 바뀜 — 다시 올려야 신청할 수 있다' },
      doc: { oneOf: [ref('CommonDocRef'), { type: 'null' }] },
      open: { type: 'boolean', description: '선택 칸(T-P3-052 · F-1223) — 이 묶음의 신청이 결재 · 반영 중인가. 문서를 볼 수 없는 사람(doc null)에게도 알린다 — 번호는 싣지 않는다. true인 묶음이 있으면 새로 올리거나 신청할 수 없다' },
      apply: ref('CommonApply'),
    },
  },
  CommonBatchPage: { type: 'object', additionalProperties: false, required: ['items', 'nextCursor'], properties: { items: { type: 'array', items: ref('CommonBatch') }, nextCursor: { type: ['string', 'null'] } } },
  CommonIssue: {
    type: 'object', additionalProperties: false, required: ['code', 'level', 'n', 'items'],
    properties: {
      code: { type: 'string', enum: ['same_name', 'same_abbr', 'same_words', 'retired_used', 'domain_used'], description: 'domain COMMON_ISSUES(① ~ ⑤)' }, level: { type: 'string', enum: ['block', 'warn'] },
      n: { type: 'integer', minimum: 0 }, uses: { type: 'integer', minimum: 0, description: '모델 사용 수 — 보는 사람의 범위로 다시 센 값' },
      items: {
        type: 'array', maxItems: 5,
        items: { type: 'object', additionalProperties: false, required: ['id', 'name', 'abbr', 'domain'], properties: { id: { type: 'string' }, name: { type: 'string' }, abbr: { type: 'string' }, domain: { type: ['string', 'null'] } } },
      },
    },
  },
  CommonRow: {
    type: 'object', additionalProperties: false,
    required: ['n', 'key', 'change', 'kind', 'name', 'abbr', 'itemId', 'itemVer', 'missing', 'supplement', 'fields', 'values', 'issues', 'uses', 'usesPartial', 'picked'],
    properties: {
      n: { type: 'integer', minimum: 1 }, key: { type: 'string' }, change: ref('CommonChange'), kind: ref('CommonKind'), name: { type: 'string' }, abbr: { type: 'string' },
      itemId: { type: ['string', 'null'] }, itemVer: { type: ['integer', 'null'] },
      missing: { type: 'boolean', description: '폐기 표시 없이 원본에서 빠진 항목 — 처음에 고르지 않는다' }, supplement: { type: 'boolean' },
      fields: ref('CommonFields'),
      values: { type: 'object', additionalProperties: true, description: '새 판의 값(domain COMMON_VALUE_KEYS). 코드는 values = 코드값 목록' },
      issues: { type: 'array', items: ref('CommonIssue') },
      uses: { type: 'integer', minimum: 0, description: '모델에서 쓰는 곳' }, usesPartial: { type: 'boolean' }, picked: { type: 'boolean' },
    },
  },
  CommonFields: { type: 'object', additionalProperties: { type: 'object', additionalProperties: false, required: ['before', 'after'], properties: { before: {}, after: {} } }, description: '바뀐 칸의 전후' },
  CommonRowPage: { type: 'object', additionalProperties: false, required: ['items', 'nextCursor'], properties: { items: { type: 'array', items: ref('CommonRow') }, nextCursor: { type: ['string', 'null'] } } },
  CommonPickRequest: {
    type: 'object', additionalProperties: false, required: ['picked'],
    properties: {
      picked: { type: 'boolean' }, keys: { type: 'array', minItems: 1, maxItems: 1000, items: { type: 'string', maxLength: 500 } },
      all: { type: 'object', additionalProperties: false, properties: { change: ref('CommonChange'), kind: ref('CommonKind') }, description: '보이는 행 모두 — 구분 · 종류 칩' },
    },
    oneOf: [{ required: ['keys'] }, { required: ['all'] }],
  },
  CommonSupplementRequest: {
    type: 'object', additionalProperties: false, required: ['values'],
    properties: {
      values: {
        type: 'array', maxItems: 2000,
        items: {
          type: 'object', additionalProperties: false, required: ['value', 'meaning'],
          properties: {
            value: { type: 'string', minLength: 1, maxLength: 100 }, meaning: { type: 'string', minLength: 1, maxLength: 1000 }, sort: { type: 'integer', minimum: 0 }, parentValue: { type: ['string', 'null'] },
            status: { type: 'string', enum: ['active', 'retired'] },
          },
        },
      },
    },
  },
  CommonSubmitRequest: {
    type: 'object', additionalProperties: false, required: ['round', 'why'],
    properties: { round: { type: 'integer', minimum: 1, description: '제정 차수 — 지금 차수보다 커야 한다(rules commonRoundProblem)' }, why: { type: 'string', minLength: 1, maxLength: 1000 } },
  },
  CommonSubmitted: { type: 'object', additionalProperties: false, required: ['docId', 'title', 'n'], properties: { docId: { type: 'string' }, title: { type: 'string' }, n: { type: 'integer', minimum: 1 } } },
  EditionItem: {
    type: 'object', additionalProperties: false, required: ['id', 'kind', 'name', 'abbr', 'retired', 'values'],
    properties: { id: { type: 'string' }, kind: ref('CommonKind'), name: { type: 'string' }, abbr: { type: 'string' }, retired: { type: 'boolean' }, values: { type: 'object', additionalProperties: true } },
  },
  EditionItemPage: { type: 'object', additionalProperties: false, required: ['items', 'nextCursor'], properties: { items: { type: 'array', items: ref('EditionItem') }, nextCursor: { type: ['string', 'null'] } } },
  EditionCompare: {
    type: 'object', additionalProperties: false, required: ['counts', 'items', 'nextCursor'],
    properties: {
      counts: { type: 'object', additionalProperties: false, required: ['add', 'change', 'retire'], properties: { add: { type: 'integer' }, change: { type: 'integer' }, retire: { type: 'integer' } } },
      items: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['change', 'kind', 'id', 'name', 'fields'],
          properties: { change: ref('CommonChange'), kind: ref('CommonKind'), id: { type: 'string' }, name: { type: 'string' }, fields: ref('CommonFields') },
        },
      },
      nextCursor: { type: ['string', 'null'] },
    },
  },
} as const;

const query = (name: string, schema: object, description?: string, required = false) => ({ name, in: 'query', required, schema, ...(description ? { description } : {}) });
const str100 = { type: 'string', maxLength: 100 }, bool = { type: 'boolean' };
/** 매개변수 — 조각 components.parameters · operation parameters 그대로(행위자 헤더는 문서가 붙인다) */
export const P = {
  id: { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
  codeId: { name: 'codeId', in: 'path', required: true, schema: { type: 'string', minLength: 1, maxLength: 64 } },
  ver: { name: 'ver', in: 'path', required: true, schema: ref('EditionVer') },
  cursor: query('cursor', { type: 'string' }, '앞 페이지 응답의 nextCursor. 첫 페이지는 비운다'),
  limit: query('limit', { type: 'integer', minimum: 1, maximum: 200, default: 50 }),
  rowsLimit: query('limit', { type: 'integer', minimum: 1, maximum: 1000, default: 200 }),
  ifMatch: { name: 'If-Match', in: 'header', required: true, schema: { type: 'string' }, description: '읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION' },
  idempotencyKey: { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 128 }, description: '같은 제출 재시도를 한 번만 처리하는 키(0006)' },
  change: query('change', ref('CommonChange')),
  kind: query('kind', ref('CommonKind')),
  kindRequired: query('kind', ref('CommonKind'), undefined, true),
  level: query('level', { type: 'string', enum: ['block', 'warn'] }, 'block = DA 처리 목록 · warn = 충돌 검토 경고'),
  picked: query('picked', bool),
  q: query('q', str100),
  enacted: query('enacted', bool),
  retired: query('retired', bool, '폐기 항목도(기본 빼고)'),
  from: query('from', ref('EditionVer'), undefined, true),
  to: query('to', ref('EditionVer'), undefined, true),
} as const;

const json = (schema: string, example?: unknown) => ({ 'application/json': { schema: ref(schema), ...(example ? { example } : {}) } });
interface Op { summary: string; description: string; ok: { status: number; description: string; content: Record<string, { schema: object; example?: unknown }> } }

export const COMMON_EDITIONS_OPS = {
  commonBatchesUpload: {
    summary: '공통표준 원본 올리기 — 묶음을 만들고 비교를 시작한다(202)',
    description: '권한: dict.view — 조회 전용 역할도 올려 비교를 볼 수 있다(BH-std-common-030). 고르기 · 보완 · 신청은 dict.common. xlsx만(400 VALIDATION_FILE_TYPE), 20MB 초과 413. 올릴 수 없음(rules commonUploadDeny): 지금 판과 같거나 앞선 판 · 진행 중인 공통표준 신청 → 409 CONFLICT_STATE detail { reason: done | open, docId? }(docId는 볼 수 있을 때만). 진행률은 commonBatchesGet을 1초마다. 끝나면 job.done 알림. 멱등 지문 = 파일 해시 + ver — 같은 키에 다른 파일은 409 CONFLICT_DUPLICATE.',
    ok: { status: 202, description: '읽는 중', content: json('CommonBatch') },
  },
  commonBatchesList: {
    summary: '적재 이력 · 하던 올리기',
    description: '권한: dict.view. 신청한 묶음(status submitted)은 모두에게, 신청 전 묶음은 올린 사람에게만. 최근 것부터. 처음 적재 · 이전 판 행(BH-std-common-050 · 053)은 dictionaryListCommonEditions로 그린다.',
    ok: { status: 200, description: '묶음', content: json('CommonBatchPage') },
  },
  commonBatchesGet: {
    summary: '묶음 하나 — 진행률 · 건수 · 반영 상태', description: '권한: dict.view. 신청 전 묶음은 올린 사람만 — 남의 것은 404. ETag = rev.',
    ok: { status: 200, description: '묶음', content: json('CommonBatch') },
  },
  commonBatchesListRows: {
    summary: '판 비교 행 — 구분 · 종류 · 충돌로 거르기',
    description: '권한: dict.view(신청 전 묶음은 올린 사람만 — 404). 순번(n) 키셋. 공통표준 신청 문서의 항목도 여기서 본다(picked=true) — approvalsGet은 이 문서의 items를 앞 1,000건만 싣는다. 모델 사용 수(uses)는 저장하지 않고 보는 사람의 열람 범위로 세며, 폐기 행의 ④ 경고(retired_used) · level=warn 걸러 보기도 저장한 충돌에 rules commonSeen(행, uses)을 거친 결과로 낸다. 일부만 셌으면 usesPartial(R-28 — 실제로 빠진 것이 있는지가 아니라 계정의 범위로 정한다).',
    ok: { status: 200, description: '행', content: json('CommonRowPage') },
  },
  commonBatchesPick: {
    summary: '반영할 행 고르기',
    description: '권한: dict.common(자기 묶음 — 남의 것은 404). 열쇠 목록이나 거르기(보이는 행 모두)로 켜고 끈다. 충돌(막음) 행은 켜지 않고 건너뛴다. status ready가 아니면 409 CONFLICT_STATE.',
    ok: { status: 200, description: '바뀐 묶음(picked · rev)', content: json('CommonBatch') },
  },
  commonBatchesSetSupplement: {
    summary: '코드값 보완 담기(BH-std-common-014 ~ 027)',
    description: '권한: dict.common(자기 묶음). 공통 행정표준코드의 코드값 목록 전체를 이 묶음에 담는다 — 그 코드의 행을 보완 값으로 만들거나 바꾸고 고른다(supplement true). values가 빈 배열이면 보완을 빼고 원본에서 온 변경만 남긴다(없으면 행을 지운다). 검사 rules codeSupplementProblems → 400 VALIDATION_FORMAT(field values, detail.problems). 공통이 아니거나 행정표준코드가 아니면 404. 원본을 올리기 전에 담은 보완은 화면이 들고 있다가 묶음이 ready가 되면 보낸다.',
    ok: { status: 200, description: '바뀐 묶음', content: json('CommonBatch') },
  },
  commonBatchesSubmit: {
    summary: '공통표준 신청(품의) 올리기',
    description: '권한: dict.common(자기 묶음). **공통 항목을 바꾸는 유일한 신청이다.** 서버가 다시 본다: rules commonSubmitDeny → 409 CONFLICT_STATE detail.reason(done · open · empty · blocked), 차수는 400 VALIDATION_FORMAT(field round) · 신청 검사(checkItem ctx.common) · 비교한 뒤 사전이나 판이 바뀜 → 409 DICT_BATCH_CHANGED(다시 읽기) · 다른 신청이 잡은 항목 → 409 CONFLICT_DUPLICATE(detail.items). 최종 승인: 승인 트랜잭션은 이력만 쓰고 worker가 한 트랜잭션으로 반영한다 — 실패하면 모두 되돌리고 apply.state failed, 다시 승인하거나 반려한다. queued · running인 동안 이 문서의 승인 · 반려 · 항목 반려 · 회수 · 실행 취소는 409 CONFLICT_STATE detail.reason applying.',
    ok: { status: 201, description: '만든 결재 문서', content: json('CommonSubmitted', { docId: 'REQ-2026-0031', title: '공통표준 9차(2026.05) 반영 — 20건', n: 20 }) },
  },
  commonBatchesDiscard: {
    summary: '올린 묶음 취소', description: '권한: dict.view(자기 묶음). 신청하지 않은 묶음만 — 신청했으면 409 CONFLICT_STATE(문서에서 회수). [다시 고르기]는 취소 뒤 새로 올린다.',
    ok: { status: 200, description: '취소한 묶음', content: json('CommonBatch') },
  },
  commonBatchesExportConflicts: {
    summary: '충돌 검토 보고서(CSV)',
    description: '권한: dict.view(신청 전 묶음은 올린 사람만). rules commonReportCsv — UTF-8 BOM. 파일 이름 ‘충돌검토_공통표준_{n}차_{판}.csv’(Content-Disposition). 모델 사용 수는 보는 사람의 범위로 센다. 파일을 내보내기 전에 감사를 남긴다.',
    ok: { status: 200, description: 'CSV', content: { 'text/csv': { schema: { type: 'string' } } } },
  },
  commonEditionsListItems: {
    summary: '차수별 보기 — 그 판의 공통 항목(읽기 전용)',
    description: '권한: dict.view. 원천 = dict.edition_items. enacted=true면 그 차수에 새로 제정된 항목만(제정차수가 ‘n차’로 시작). 이름 · id 순 키셋. 없는 판은 404.',
    ok: { status: 200, description: '항목', content: json('EditionItemPage') },
  },
  commonEditionsCompare: {
    summary: '차수 사이 비교', description: '권한: dict.view. 보관한 두 판을 항목 id로 견준다(rules commonCompare). from · to는 차수가 앞선 판 → 뒤 판(거꾸로면 400). 없는 판은 404.',
    ok: { status: 200, description: '차이', content: json('EditionCompare', { counts: { add: 1, change: 0, retire: 0 }, items: [{ change: 'add', kind: 'word', id: 'W-C3285', name: '탄소', fields: {} }], nextCursor: null }) },
  },
} as const satisfies Record<string, Op>;
