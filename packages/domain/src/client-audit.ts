/**
 * 클라이언트 사건 감사(T-P3-004 · F-642) — 서버에 쓰기 요청이 없는 화면 사건을 감사에 남긴다(POST /api/v1/audit/client-events).
 * 예: 모델 화면 [버리고 이동](BH-model-504 — 목업 model.html 2267줄 pushAudit) · 화면에서 바로 만든 ERD 그림 내보내기(BH-model-050 — 목업 2701줄, D-105). 서버 저장이 안 된 편집을 버리므로 서버에는 그 사실을 알 길이 없다.
 *
 * 규칙
 * 1. 허용 사건만(CLIENT_AUDIT_EVENTS) — 모르는 사건은 400. 사건마다 필요한 권한 id(perm)를 서버가 가드 + 그 업무 영역 범위로 다시 본다.
 * 2. 감사 행의 act · target · why는 서버가 만든다(clientAuditRow) — 화면이 보낸 글을 그대로 act · target으로 쓰지 않는다(감사 위조 방지).
 *    target의 시스템 · 모델 이름 · 버전은 서버가 areaId · ver로 DB에서 읽는다. 화면이 주는 것은 건수 · 보관 못 한 이유(keepWhy), ERD 그림의 범위 · 형식 · 보기(정해진 값)뿐.
 * 3. 횟수 제한(CLIENT_AUDIT_RATE) — 같은 사람 · 같은 사건이 perSec초 안에 max건을 넘으면 409 CONFLICT_STATE(기록하지 않음).
 */

/** 허용 사건 → 필요한 권한 id · 감사 act(목업 글자 그대로) */
export const CLIENT_AUDIT_EVENTS = {
  'model.discard_leave': { perm: 'model.edit', act: '저장 안 된 편집 버리고 이동' },
  'model.erd_export': { perm: 'out.export', act: '내려받기 — ERD' },
  // 가져오기 양식(F-1135) — 조회 전용도 내려받는다(목업 import-excel.html 131줄), 대상은 업무 영역이 아니라 시스템
  'import.template_download': { perm: 'model.view', act: '내려받기 — 가져오기 양식' },
} as const;
export type ClientAuditAnyEventName = keyof typeof CLIENT_AUDIT_EVENTS;
/** 대상이 시스템인 사건(본문에 areaId · ver 없이 system) */
export type ClientAuditSystemEventName = 'import.template_download';
/** 대상이 업무 영역 · 버전인 사건 */
export type ClientAuditEventName = Exclude<ClientAuditAnyEventName, ClientAuditSystemEventName>;

/** 보관 못 한 이유(keepWhy) 최대 길이 */
export const CLIENT_AUDIT_EVENT_MAX = 200;
/** 같은 사람 · 같은 사건 횟수 제한 — perSec초 안에 max건 */
export const CLIENT_AUDIT_RATE = { max: 30, perSec: 60 } as const;

/** model.discard_leave 입력 — sys · model · ver는 서버가 DB에서 읽은 값 */
export interface ClientAuditDiscardLeave {
  sys: string;
  model: string;
  ver: number;
  /** 화면의 저장 안 된 편집 건수(0이면 1건으로 — 목업 Math.max(unsaved, 1)) */
  unsaved: number;
  /** 서버 저장 · 브라우저 보관을 못 한 이유(빈 값이면 ‘서버 미저장’) */
  keepWhy: string;
}

/** 화면 ERD 그림(model.erd_export) — 범위(보이는 영역 · 전체) · 형식 · 보기(논리 · 물리 · 통합) */
export const ERD_IMAGE_SCOPES = ['view', 'area'] as const;
export type ErdImageScope = (typeof ERD_IMAGE_SCOPES)[number];
export const ERD_IMAGE_FORMATS = ['png', 'svg', 'pdf'] as const;
export type ErdImageFormat = (typeof ERD_IMAGE_FORMATS)[number];
export const ERD_IMAGE_MODES = ['logical', 'physical', 'all'] as const;
export type ErdImageMode = (typeof ERD_IMAGE_MODES)[number];
/** 범위 이름(목업 #ex-scope) · 보기 이름(목업 2702줄 — 파일 이름용) */
export const ERD_IMAGE_SCOPE_NAME = { view: '보이는 영역', area: '전체' } as const satisfies Record<ErdImageScope, string>;
const ERD_IMAGE_MODE_NAME = { logical: '논리', physical: '물리', all: '논리물리통합' } as const satisfies Record<ErdImageMode, string>;

/** 파일 이름 — <시스템>_<영역>_<논리|물리|논리물리통합>_ERD.<형식>(목업 expBase 2692줄 — 영역의 ‘ · ’ · 공백은 _). 경로 문자(/ \)는 _. 화면 저장 · 감사 target이 같이 쓴다 */
export function erdImageFileName(x: { sys: string; model: string; mode: ErdImageMode; format: ErdImageFormat }): string {
  return `${x.sys}_${x.model.replace(/\s*·\s*|\s+/g, '_')}_${ERD_IMAGE_MODE_NAME[x.mode]}_ERD.${x.format}`.replace(/[\\/]/g, '_');
}

/** model.erd_export 입력 — sys · model은 서버가 DB에서 읽은 이름 */
export interface ClientAuditErdExport {
  sys: string;
  model: string;
  scope: ErdImageScope;
  format: ErdImageFormat;
  mode: ErdImageMode;
}

/** import.template_download 입력 — system = 시스템 코드, sys = 서버가 DB에서 읽은 시스템 이름 */
export interface ClientAuditTemplate {
  system: string;
  sys: string;
}
/** 양식 파일 이름(목업 import-excel.html 231줄) — 화면 저장 · 감사 target이 같이 쓴다 */
export const importTemplateFileName = (system: string): string => `테이블설계_양식_${system.replace(/[\\/]/g, '_')}.xlsx`;

/** 사건별 감사 글 입력 */
export interface ClientAuditInputs {
  'model.discard_leave': ClientAuditDiscardLeave;
  'model.erd_export': ClientAuditErdExport;
  'import.template_download': ClientAuditTemplate;
}
export interface ClientAuditRow {
  act: string;
  target: string;
  why: string;
}

const ROWS: { [K in ClientAuditAnyEventName]: (x: ClientAuditInputs[K]) => Omit<ClientAuditRow, 'act'> } = {
  'model.discard_leave': (x) => ({
    target: `${x.sys} · ${x.model} v${x.ver}`,
    why: `편집 ${Math.max(Math.trunc(x.unsaved) || 0, 1)}건 · ${x.keepWhy.trim().slice(0, CLIENT_AUDIT_EVENT_MAX) || '서버 미저장'}`,
  }),
  'model.erd_export': (x) => ({ target: erdImageFileName(x), why: `${x.sys} · ${ERD_IMAGE_SCOPE_NAME[x.scope]}` }),
  'import.template_download': (x) => ({ target: importTemplateFileName(x.system), why: x.sys }),
};

/** 감사 행 칸(AuditWriteInput의 act · target · why) — 목업 model.html 2267줄(버리고 이동) · 2701줄(ERD 내보내기)과 같은 글 */
export function clientAuditRow<K extends ClientAuditAnyEventName>(ev: K, x: ClientAuditInputs[K]): ClientAuditRow {
  return { act: CLIENT_AUDIT_EVENTS[ev].act, ...ROWS[ev](x) };
}
