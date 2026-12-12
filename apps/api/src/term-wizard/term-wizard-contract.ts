/**
 * 용어 자동분석 계약(T-P3-602b) — 조각 packages/api-client/contract/fragments/term-analysis.openapi.json의 스키마 · 요약 · 설명 그대로(ApiError는 공용).
 * 조각과 같은지는 test/term-wizard/term-wizard-contract.test.ts가 본다.
 */
export const TERM_WIZARD_SCHEMAS = {
  TermOptions: {
    type: 'object', additionalProperties: false, description: '분석 조건(domain TermOptions · parseTermOptions) — 없는 칸은 기본값. sep 기본 = 검수 기준의 단어 사이 기호',
    properties: {
      basis: { type: 'string', enum: ['logical', 'physical'] }, range: { type: 'string', enum: ['todo', 'all'] }, max: { type: 'integer', enum: [3, 5, 10] }, prio: { type: 'string', enum: ['long', 'common', 'org'] },
      sep: { type: 'string', maxLength: 2 }, strip: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 1 } },
      suffix: { type: 'object', maxProperties: 50, additionalProperties: { type: 'string', minLength: 1, maxLength: 10 } },
      naRules: { type: ['array', 'null'], maxItems: 50, items: { type: 'string', minLength: 1, maxLength: 64 }, description: 'null = 공용 비대상 규칙' },
      entityRows: { type: 'boolean' },
      newWords: { type: 'object', maxProperties: 500, additionalProperties: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9]{0,29}$' }, description: '새 단어로 지정한 조각 → 약어' },
    },
  },
  TermAnalysisRequest: {
    type: 'object', additionalProperties: false, required: ['options'],
    properties: {
      options: { $ref: '#/components/schemas/TermOptions' },
      entities: { type: 'array', minItems: 1, maxItems: 2000, items: { type: 'string', maxLength: 64 }, description: '분석할 엔터티 id(비우면 모두)' },
      rowKeys: { type: 'array', minItems: 1, maxItems: 5000, items: { type: 'string', pattern: '^(attr|entity):[^:]{1,64}:[^:]{1,64}$' }, description: '이 행만(표준 맞추기에서 넘긴 행 · 다시 계산할 행)' },
      chosen: { type: 'object', maxProperties: 5000, additionalProperties: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 100 } }, description: '행 열쇠 → 고른 분해(조각)' },
    },
  },
  TermPart: { type: 'object', additionalProperties: false, required: ['w', 'abbr', 'kind', 'src', 'doc'], properties: { w: { type: 'string' }, abbr: { type: 'string' }, kind: { type: 'string', enum: ['word', 'pending', 'bad', 'new', 'unknown'] }, src: { type: ['string', 'null'], enum: ['common', 'org', null] }, doc: { type: ['string', 'null'] } } },
  TermAlt: {
    type: 'object', additionalProperties: false,
    required: ['parts', 'term', 'phys', 'score', 'why', 'unknown', 'sus', 'termId', 'openDoc', 'openHidden', 'domainId', 'domainBy', 'fix', 'edited'],
    properties: {
      parts: { type: 'array', items: { $ref: '#/components/schemas/TermPart' } }, term: { type: 'string' }, phys: { type: 'string' }, score: { type: 'integer', minimum: 0, maximum: 100 }, why: { type: 'string' },
      unknown: { type: 'array', items: { type: 'string' } }, sus: { type: 'array', items: { type: 'string' } }, termId: { type: ['string', 'null'] }, openDoc: { type: ['string', 'null'] }, openHidden: { type: 'boolean' },
      domainId: { type: ['string', 'null'] }, domainBy: { type: ['string', 'null'], enum: ['term', 'model', 'area', 'dict', null] }, fix: { type: ['array', 'null'], minItems: 2, maxItems: 2, items: { type: 'string' } }, edited: { type: 'boolean' },
    },
  },
  TermRow: {
    type: 'object', additionalProperties: false,
    required: ['key', 'kind', 'entityId', 'itemId', 'entityName', 'name', 'phys', 'st', 'code', 'domainId', 'state', 'auto', 'rule', 'actionable', 'alts', 'altTotal'],
    properties: {
      key: { type: 'string' }, kind: { type: 'string', enum: ['entity', 'attr'] }, entityId: { type: 'string' }, itemId: { type: 'string' }, entityName: { type: 'string' }, name: { type: 'string' }, phys: { type: 'string' },
      st: { type: 'string', enum: ['ok', 'okapply', 'comb', 'req', 'unreg', 'rule', 'ex', 'na'], description: '표준 판정(std-align StdJudgeState)' }, code: { type: 'string' }, domainId: { type: ['string', 'null'] },
      state: { type: 'string', enum: ['std', 'req', 'comb', 'unknown', 'suspect', 'na', 'ex'], description: 'domain TERM_STATES' }, auto: { type: 'boolean' }, rule: { type: ['string', 'null'] }, actionable: { type: 'boolean' },
      alts: { type: 'array', maxItems: 10, items: { $ref: '#/components/schemas/TermAlt' } }, altTotal: { type: 'integer', minimum: 0 },
    },
  },
  TermAnalysis: {
    type: 'object', additionalProperties: false, required: ['ver', 'srcSeq', 'locked', 'rows', 'domains', 'suggest'],
    properties: {
      ver: { type: 'integer' }, srcSeq: { type: ['integer', 'null'], description: '분석한 작업본 순번' }, locked: { type: ['string', 'null'], enum: ['review', 'confirmed', null], description: '④ · ⑤를 막는 이유' },
      rows: { type: 'array', maxItems: 20000, items: { $ref: '#/components/schemas/TermRow' } },
      domains: { type: 'object', additionalProperties: { type: 'object', additionalProperties: false, required: ['name', 'type', 'length', 'scale'], properties: { name: { type: 'string' }, type: { type: ['string', 'null'] }, length: { type: ['integer', 'null'] }, scale: { type: ['integer', 'null'] } } }, description: 'rows가 쓰는 도메인 id → 이름 · 모델 타입' },
      suggest: { type: 'object', additionalProperties: { type: 'string' }, description: '미등록 조각 → 후보 큐에 적힌 약어(BH-term-wizard-042)' },
    },
  },
  TermDraft: {
    type: 'object', additionalProperties: false, required: ['v', 'step', 'maxStep', 'ver', 'options', 'entities', 'rows', 'requests', 'filter', 'listAll', 'current', 'docIds'], description: '저장할 분석(domain TermDraft) — 항목은 id로만, 이름을 싣지 않는다',
    properties: {
      v: { type: 'integer', const: 2 }, step: { type: 'integer', minimum: 1, maximum: 5 }, maxStep: { type: 'integer', minimum: 1, maximum: 5, description: '지금까지 간 가장 뒤 단계 — step보다 작으면 400 VALIDATION_FORMAT(field maxStep)' }, ver: { type: 'integer', minimum: 1 }, options: { $ref: '#/components/schemas/TermOptions' },
      entities: { type: 'array', maxItems: 5000, items: { type: 'string', minLength: 1, maxLength: 64 } },
      rows: { type: 'object', maxProperties: 5000, propertyNames: { pattern: '^(attr|entity):[^:]{1,64}:[^:]{1,64}$' }, additionalProperties: { type: 'object', additionalProperties: false, properties: { inc: { type: 'boolean' }, words: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 100 } }, apply: { type: 'boolean' } } }, description: '행 열쇠 → inc 포함 · words 고른 분해 · apply ⑤ 체크' },
      requests: { type: 'object', maxProperties: 5000, propertyNames: { pattern: '^(term:(attr|entity):[^:]{1,64}:[^:]{1,64}|(word|unknown):(attr|entity):[^:]{1,64}:[^:]{1,64}:\\d{1,2})$' }, additionalProperties: { type: 'boolean' }, description: '④ 체크 — rules termRequests가 준 key → 고름(이름 없이 처음 나온 자리로)' },
      filter: { type: ['string', 'null'], enum: ['std', 'req', 'comb', 'unknown', 'suspect', 'na', 'ex', null], description: '③ 상태 필터(null = 전체)' },
      listAll: { type: 'boolean', description: '③ 목록을 펼쳐 모두 보기' },
      current: { type: ['string', 'null'], pattern: '^(attr|entity):[^:]{1,64}:[^:]{1,64}$', description: '③에서 연 행' },
      docIds: { type: 'array', maxItems: 50, items: { type: 'string', minLength: 1, maxLength: 64 } },
    },
  },
  TermDraftSaved: { type: 'object', additionalProperties: false, required: ['rev', 'savedAt', 'draft'], properties: { rev: { type: 'integer', minimum: 1 }, savedAt: { type: 'string', format: 'date-time' }, draft: { $ref: '#/components/schemas/TermDraft' } } },
} as const;

export const TERM_WIZARD_PARAMS = {
  areaId: { name: 'areaId', required: true, schema: { type: 'string', format: 'uuid' } },
  ver: { name: 'ver', required: true, schema: { type: 'integer', minimum: 1 } },
  ifMatch: { name: 'If-Match', required: true, schema: { type: 'string' }, description: '읽은 rev. 저장한 것이 없으면 "0"' },
} as const;

export const TERM_WIZARD_OPS = {
  termAnalysisRun: {
    summary: '용어 자동분석 — 분해 · 제안',
    description: '권한: model.view + 열람 범위(조회 전용도 분석은 한다 — BH-term-wizard-004). 아무것도 저장하지 않는다. 결재 중인 버전의 제출본을 볼 수 없는 사람은 403 FORBIDDEN_SCOPE(BH-term-wizard-081). 작업본 최신 순번(collab 최신본)에서 rules stdJudge로 판정한 행을 대상(TermTarget)으로 만들고 rules termLexicon · analyzeTerms를 부른다. 신청 번호(doc · openDoc)는 볼 수 있는 문서만 — 볼 수 없으면 null + openHidden. 조각을 고치거나 새 단어를 지정하면 chosen · options.newWords를 넣어 다시 부른다(바뀐 행만 보려면 rowKeys). 대상이 20,000행을 넘으면 400 VALIDATION_FORMAT(field entities). 행이 0건이면 빈 목록(화면이 BH-term-wizard-023 문구).',
  },
  termDraftGet: {
    summary: '저장한 분석',
    description: '권한: model.view + 열람 범위. 자기 것만 — 다른 사람의 것은 있는지도 알리지 않는다(없음 = 204 · 본문 없음, 404는 영역이 없을 때).**이 영역을 더 볼 수 없으면 저장한 행을 지우고 403 FORBIDDEN_SCOPE**(R-28 — 볼 수 없게 된 모델의 흔적을 남기지 않는다). 30일 지난 것은 없는 것으로 보고 지운다. 저장 본문에는 이름이 없다 — 화면은 termAnalysisRun 결과와 id로 맞춘다(사라진 id는 버린다). ETag = rev.',
  },
  termDraftSave: {
    summary: '분석 저장(자동 저장)',
    description: '권한: model.view + 열람 범위. 사용자 · 업무 영역마다 하나. If-Match = 읽은 rev(저장한 것이 없으면 "0") — 다른 탭이 먼저 저장했으면 409 CONFLICT_STALE_REVISION. 본문 검사 domain parseTermDraft — 모르는 칸(이름 등)은 400 VALIDATION_FORMAT, 1MB 초과도 400.',
  },
  termDraftDelete: {
    summary: '저장한 분석 지우기(‘새로 분석’)',
    description: '권한: model.view. 자기 것만. 없어도 204. 열람 범위를 잃은 영역의 것도 지울 수 있다(범위를 묻지 않는다).',
  },
} as const;
