/**
 * 산출물 화면(SC-38 최소분 · ST-R08)의 순수 함수 — 카드 표, 기준 버전 선택지 · 기준 쿼리, DDL 카드 링크(BH-outputs-006),
 * 기준별 안내(#o-note), 만들기를 못 하는 이유(개인정보 역할 → 기준 → 권한 → 선택한 테이블), 만들기 본문, 준수율 · ERD 미리보기, 최근 만든 산출물 행.
 * 종류 · 제목 · 형식은 @neodb/domain EXPORT_KIND_SPECS 한 곳(T-P3-503), 카드 설명 문구는 목업 outputs.html 그대로.
 */
import type { ExportCreate, ModelVersion, ModelVersionSummary } from '@neodb/api-client';
import { DDL_ENDED_STEP_NAME, ERD_RENDER_DEFAULTS, EXPORT_COVER_DEFAULT, EXPORT_KIND_SPECS, EXPORT_TEMPLATES, EXPORT_TEMPLATE_DEFAULT, EXPORT_TEMPLATE_NAME, EXPORT_PICK_MAX, exportKindSpec, exportNeedsReason, type DdlBasisKind, type ExportFormat, type ExportKind, type ExportTemplate } from '@neodb/domain';
import { canExportKind } from '@neodb/rules';
import { confirmedVerOf, dlWhyOf, type ExportAccess } from '../ddl/ddlRules';
import type { BasisQuery, Compliance, ExportItem } from '../ddl/outputsPort';

type WorkerSpec = Exclude<(typeof EXPORT_KIND_SPECS)[number], { via: 'direct' }>;
export type CardKey = WorkerSpec['card'];

/** 카드 설명(목업 40 ~ 46줄) — 제목 · 형식은 종류표에서 */
const CARD_DESC: Record<CardKey, string> = {
  tbl: '테이블·컬럼·타입·PK/FK·필수·설명. 기관 양식 시트 구성',
  cmp: '준수율 요약 + 엔터티별·속성별 상태, 예외 사유 목록',
  term: '이 영역이 쓰는 표준 용어·도메인과 사용 위치',
  sec: '개인정보·암호화 지정 컬럼, 도메인 상속/직접 지정 구분',
  erd: '논리·물리 ERD, 확정본 배치 + 표제란',
  rev: '명칭 중복·미입력·관계·물리 정보 점검 결과',
  chg: '버전 간 엔터티·속성·관계 변경 내역',
};

/** 표준화 산출물 카드(목업 39 ~ 46줄 — 종류표 차례) — DDL 카드는 따로(DDL 화면으로) */
export const OUT_CARDS: ReadonlyArray<{ k: CardKey; kind: ExportKind; title: string; desc: string; fmts: readonly ExportFormat[] }> = EXPORT_KIND_SPECS.filter((s): s is WorkerSpec => s.via !== 'direct').map((s) => ({
  k: s.card,
  kind: s.kind,
  title: s.title,
  desc: CARD_DESC[s.card],
  fmts: s.formats,
}));

export const cardKeyOf = (k: string | null): CardKey => (OUT_CARDS.some((c) => c.k === k) ? (k as CardKey) : 'tbl');
export const kindOfCard = (k: CardKey): ExportKind => OUT_CARDS.find((c) => c.k === k)!.kind;

/** 개인정보 컬럼 목록 역할 밖(목업 secBlocked · goWhy 첫 줄) */
export const PII_ROLE_WHY = '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다';
/** 범위 ‘선택한 테이블’인데 고른 테이블이 없음 */
export const PICK_WHY = '범위에 넣을 테이블을 고르세요 — 왼쪽 트리나 아래 목록에서';
/** 고른 테이블이 상한(@neodb/domain EXPORT_PICK_MAX) 초과(TP3503-03) */
export const PICK_MAX_WHY = `선택한 테이블은 ${EXPORT_PICK_MAX.toLocaleString('en-US')}개까지입니다 — 고른 테이블을 줄이거나 범위를 업무 영역 전체로 바꾸세요`;
/** 트리에서 고른 테이블이 지금 기준에 없음(목업 dbm-tree-select) */
export const PICK_GONE = '이 테이블은 지금 고른 버전에 없습니다';

/** 변경 이력 카드 설명(목업 115줄) — 최신 확정본 → 작업 버전, 확정본이 없으면 만들 수 있는 때를 알린다 */
export const chgDescOf = (confVer: number, ver: number): string => `${CARD_DESC.chg}${confVer ? ` (v${confVer} → v${ver})` : ' — 이전 확정본이 생기면 만듭니다'}`;
/** 범위 선택지 ‘업무 영역’(목업 118줄) — 테이블 수는 고른 기준으로 읽은 뒤에만 붙인다(null = 아직 모름) */
export const scopeAreaLabel = (name: string, n: number | null): string => `업무 영역 · ${name}${n === null ? '' : ` (${n})`}`;
/** 미리보기에 실을 행이 없을 때(목업 186줄) */
export const NO_ROWS = '이 산출물에 실을 항목이 없습니다';
/** 기준 버전 선택지가 비었는데 [만들기](목업 198줄) */
export const NO_VER = '기준 버전을 고르세요';
/** 고를 기준이 없는 열람 제한 — 결재 중 제출본을 볼 수 없고 확정본도 없음(목업 145줄) */
export const hiddenNoteOf = (ver: number): { tone: 'info'; head: string; text: string } => ({ tone: 'info', head: `v${ver} 결재 중 · 열람 제한.`, text: '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.' });

/**
 * 제출 사본으로 만들다 막혔을 때(409 · 403) — 다시 읽은 사본 기준으로 바뀐 까닭(목업 o-go ‘상태가 바뀌어 … 다시 열었습니다’ · BH-outputs-031).
 * 권한 거절(403)은 권한 문구, 반려 · 회수(ended) · 승인 완료(confirmed)는 상태 이름. 아직 결재 중이면 null(서버 문구를 그대로)
 */
export function snapChangedOf(docId: string, now: { kind: DdlBasisKind; step?: 'rejected' | 'withdrawn' | null } | null, status: number): string | null {
  if (status === 403) return EXPORT_PERM_CHANGED;
  const st = now?.kind === 'ended' ? (now.step ? DDL_ENDED_STEP_NAME[now.step] : '회수됨') : now?.kind === 'confirmed' ? '완료' : null;
  return st ? `${docId}의 상태가 바뀌어(${st}) 만들지 않았습니다 — 지금 상태로 다시 열었습니다` : null;
}

/** out.export 회수 · 담당 범위 · 역할이 바뀌어 막힘(목업 liveGoBlock 136줄) */
const EXPORT_PERM_CHANGED = '내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다';
/**
 * 만들기 403(G6F5-02 · 목업 liveGoBlock 135 ~ 138줄) — 사본 열람만 거절(403 FORBIDDEN detail.reason 'snapshot' — 결재선에서 빠짐)과
 * 권한 거절(가드 detail.perm · 범위 FORBIDDEN_SCOPE · 역할 제한 piiRole)을 구분한다. 열람 거절에 step이 있으면 문서가 반려 · 회수된 것 — 상태 문구.
 * reMe = 계정 정보(권한 근거)를 다시 읽어 버튼을 다시 판정한다. 403이 아니면 null
 */
export function goRefusedOf(status: number, e: { code?: string; message?: string; detail?: unknown }, docId: string | null): { text: string; reMe: boolean } | null {
  if (status !== 403) return null;
  const d = e.detail && typeof e.detail === 'object' ? (e.detail as { reason?: unknown; step?: unknown }) : null;
  if (e.code === 'FORBIDDEN' && d?.reason === 'snapshot') {
    const step = d.step === 'rejected' || d.step === 'withdrawn' ? d.step : null;
    if (step && docId) return { text: `${docId}의 상태가 바뀌어(${DDL_ENDED_STEP_NAME[step]}) 만들지 않았습니다 — 지금 상태로 다시 열었습니다`, reMe: false };
    return { text: '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다', reMe: false };
  }
  // 역할 제한(개인정보 — 그사이 역할이 바뀜)은 서버 문구(어느 역할만 되는지)를 그대로
  if (d?.reason === 'piiRole' && e.message) return { text: e.message, reMe: true };
  return { text: EXPORT_PERM_CHANGED, reMe: true };
}

/** 주소로 연 사본을 서버가 본 상태(getCompliance basis) — 선택지 이름 · 값은 이 상태로 정한다(G6F5-03) */
export interface OpenedSnap {
  id: string;
  kind: DdlBasisKind;
  ver: number;
  step?: 'rejected' | 'withdrawn' | null;
  /** 이름에 보일 문서 번호 — 서버 basis.docId(열람할 수 있을 때만 채움). 생략하면 id */
  doc?: string | null;
}
/** 연 사본이 고를 값 — 완료 문서면 그 확정본(최신이면 conf · 이전이면 ver:N), 그 밖은 snap:<문서> */
export const snapValueOf = (s: OpenedSnap, confVer: number): string => (s.kind === 'confirmed' ? (s.ver === confVer ? 'conf' : `ver:${s.ver}`) : `snap:${s.id}`);

type SheetEnt ={ entityId: string; name: string; phys?: string | null };
/** 테이블 정의서 시트(목업 compute — pickEnt || E[0]) — 고른 테이블이 지금 목록에 있으면 그것, 아니면 첫 테이블 */
export const sheetIdOf = (ents: readonly SheetEnt[], picked: string | null): string | null => (picked && ents.some((e) => e.entityId === picked) ? picked : (ents[0]?.entityId ?? null));
/** 시트 머리 ‘시트 i/N · <물리명> <논리명>’ — 테이블이 없으면 ‘테이블 없음’ */
export function sheetHeadOf(ents: readonly SheetEnt[], id: string | null): string {
  const i = id ? ents.findIndex((e) => e.entityId === id) : -1;
  if (i < 0) return ents.length ? '' : '테이블 없음';
  const e = ents[i]!;
  return `시트 ${i + 1}/${ents.length} · ${e.phys ? `${e.phys} ` : ''}${e.name}`;
}

type VerRow = Pick<ModelVersionSummary, 'ver' | 'state' | 'docId' | 'docVisible'>;
/**
 * 기준 버전 선택지(목업 123줄 · G6F5-03) — 서버 기준 상태 · 문서 정보로 만든다.
 * ① 확정본마다(최신부터) ‘vN 확정본 (공식) · <문서 번호 | 결재 문서 기록 없음>’ — 버전 목록(modelVersionsList)을 받은 뒤에만 이전 확정본 · 문서 표시.
 *    문서 번호는 서버가 열람을 허락한 것만(docVisible — F-449). 최신 = conf, 이전 = ver:N.
 * ② 작업 중이면 작업본. ③ 결재 중이면 서버가 실어 준(신청자 · 결재선만) 제출 사본 — 주소에 snap이 없어도.
 * ④ 주소로 연 사본(opened — 서버가 본 상태): 완료 문서면 그 확정본으로(검토용이라 하지 않음), 결재 중이면 ③, 반려 · 회수면 그 상태 이름으로.
 */
export function verOptionsOf(v: ModelVersion, versions: ReadonlyArray<VerRow> | null, opened: OpenedSnap | null = null): Array<[string, string]> {
  const confVer = confirmedVerOf(v);
  const opts: Array<[string, string]> = [];
  const confs = versions ? versions.filter((x) => x.state === 'confirmed').map((x) => x.ver) : confVer ? [confVer] : [];
  if (opened?.kind === 'confirmed' && !confs.includes(opened.ver)) confs.push(opened.ver);
  for (const n of [...new Set(confs)].sort((a, b) => b - a)) {
    const row = versions?.find((x) => x.ver === n && x.state === 'confirmed');
    const doc = opened?.kind === 'confirmed' && opened.ver === n ? (opened.doc === undefined ? opened.id : opened.doc) : row?.docId && row.docVisible !== false ? row.docId : null;
    const tail = doc ? ` · ${doc}` : row && !row.docId ? ' · 결재 문서 기록 없음' : '';
    opts.push([n === confVer ? 'conf' : `ver:${n}`, `v${n} 확정본 (공식)${tail}`]);
  }
  if (v.state === 'edit') opts.push(['work', `v${v.ver} 작업본 — 미리보기(승인 전)`]);
  const rev = versions?.find((x) => x.state === 'review' && x.docId);
  if (rev?.docId && !(opened && opened.id !== rev.docId && opened.kind === 'review')) opts.push([`snap:${rev.docId}`, `v${rev.ver} 제출 사본 — 검토용(결재 중)`]);
  if (opened && opened.kind !== 'confirmed' && !opts.some((o) => o[0] === `snap:${opened.id}`)) {
    const step = opened.step ? DDL_ENDED_STEP_NAME[opened.step] : '반려 · 회수';
    opts.push([`snap:${opened.id}`, opened.kind === 'review' ? `v${opened.ver} 제출 사본 — 검토용(결재 중)` : `v${opened.ver} 제출 사본 · ${opened.id} (${step})`]);
  }
  return opts;
}

/** 선택 값 → 서버 기준(확정본은 버전을 함께 — 버전 없는 confirmed는 400 · 이전 확정본 ver:N) */
export function exportBasisOf(value: string, confVer: number): BasisQuery {
  if (value === 'conf') return { basis: 'confirmed', ver: confVer };
  if (value.startsWith('ver:')) return { basis: 'confirmed', ver: Number(value.slice(4)) };
  if (value.startsWith('snap:')) return { snap: value.slice(5) };
  return { basis: 'work' };
}

/**
 * 확정본 vN의 결재 문서(DDL 카드 &snap= — 목업 outputs.html 151줄 verDoc()). 주소로 연 그 확정본 사본이면 그 문서,
 * 아니면 버전 목록의 문서 중 열람이 허락된 것(docVisible — F-449). 문서 기록이 없거나 볼 수 없으면 null(→ &ver=N)
 */
export function confDocOf(n: number, versions: ReadonlyArray<VerRow> | null, opened: OpenedSnap | null): string | null {
  // 확정본 열람과 결재 문서 번호 표시는 별도 판정 — 서버가 돌려준 docId(볼 수 없으면 null → &ver=N, TP4109f-01 · F-449)
  if (opened?.kind === 'confirmed' && opened.ver === n) return opened.doc === undefined ? opened.id : opened.doc;
  const row = versions?.find((x) => x.ver === n && x.state === 'confirmed');
  return row?.docId && row.docVisible !== false ? row.docId : null;
}

/** DDL 카드 [DDL 화면] — 고른 기준을 붙여 이동(BH-outputs-006 · 목업 151줄): 문서 있는 확정본 &snap=<문서> · 문서 없는 확정본 &ver=N · 사본 &snap= · 작업본 &src=work */
export function ddlCardHref(areaId: string, value: string, confVer: number, docOf: (ver: number) => string | null = () => null): string {
  const base = `/ddl?area=${encodeURIComponent(areaId)}`;
  const conf = (n: number) => {
    const d = docOf(n);
    return d ? `${base}&snap=${encodeURIComponent(d)}` : `${base}&ver=${n}`;
  };
  if (value === 'conf') return conf(confVer);
  if (value.startsWith('ver:')) return conf(Number(value.slice(4)));
  if (value.startsWith('snap:')) return `${base}&snap=${encodeURIComponent(value.slice(5))}`;
  return `${base}&src=work`;
}

/** 반려 · 회수된 사본의 단계(서버 basis.step) — 모르면 null */
export type EndedStep = 'rejected' | 'withdrawn' | null;

/**
 * 미리보기 머리의 기준 이름(#o-prev .ph) — 확정본 · 결재 중 제출 사본 · 작업본, 반려 · 회수된 제출 사본은 선택지와 같은 이름(F-1268),
 * 고를 기준이 없으면(결재 중 · 열람 제한 — F-1270) 작업본이라 하지 않는다(목업 ddl.html 132줄 ‘vN 결재 중 · 열람 제한’)
 */
export function verLabelOf(o: { kind: DdlBasisKind; ver: number; workVer: number; docId: string | null; step: EndedStep; noVer: boolean }): string {
  if (o.noVer) return `v${o.workVer} 결재 중 · 열람 제한`;
  if (o.kind === 'confirmed') return `v${o.ver} 확정본`;
  if (o.kind === 'review') return `v${o.ver} 제출 사본 — 검토용`;
  if (o.kind === 'ended') return `v${o.ver} 제출 사본 · ${o.docId ?? ''} (${o.step ? DDL_ENDED_STEP_NAME[o.step] : '반려 · 회수'})`;
  return `v${o.workVer} 작업본`;
}

/** 기준별 안내(#o-note) */
export function noteOf(kind: DdlBasisKind, confVer: number, docId: string | null, step: EndedStep = null): { tone: '' | 'info' | 'warning'; head: string; text: string } {
  // 반려 · 회수된 제출 사본(F-1268 · 목업 ddl.html mode 'old' 149줄) — 작업본 안내가 아니라 그 사본 상태
  if (kind === 'ended') return { tone: 'warning', head: `${step ? DDL_ENDED_STEP_NAME[step] : '반려 · 회수됨'} 제출 사본(${docId ?? ''}) — 공식 산출물이 아닙니다.`, text: '미리보기만 할 수 있습니다.' };
  if (kind === 'confirmed') return { tone: '', head: '', text: '공식 산출물은 확정본으로만 만듭니다.' };
  if (kind === 'review')
    return {
      tone: 'info',
      head: '검토용 — 승인 전.',
      text: `결재 중인 제출 사본(${docId ?? ''})입니다. 신청자와 결재 담당자만 보고 내려받을 수 있고, 모든 시트에 ‘검토용 — 승인 전’ 표시가 붙습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.`,
    };
  return {
    tone: 'warning',
    head: '미리보기 — 승인 전(비공식).',
    text: confVer ? '작업본은 미리보기만 할 수 있습니다 — 공식 산출물은 승인된 확정본에서 만드세요.' : '이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다 — 확정 신청이 승인되면 만들 수 있습니다.',
  };
}

/**
 * [만들기]를 못 하는 이유(목업 goWhy) — 개인정보 역할 밖(out.export는 있을 때 · canExportKind) → 기준 → 권한 → 선택한 테이블 없음. 빈 문자열 = 만들 수 있음
 */
export function goWhyOf(k: CardKey, kind: DdlBasisKind, access: ExportAccess, o: { roles?: readonly string[]; pickN?: number | null } = {}): string {
  if (access === 'ok' && o.roles && !canExportKind(o.roles, kindOfCard(k))) return PII_ROLE_WHY;
  return dlWhyOf({ kind }, access, '산출물') || pickWhyOf(o.pickN ?? null);
}
/** 선택한 테이블 수(null = 범위 업무 영역) → 못 하는 이유 — 0개 · 상한(EXPORT_PICK_MAX, 계약 entityIds maxItems) 초과 */
const pickWhyOf = (n: number | null): string => (n === null ? '' : n === 0 ? PICK_WHY : n > EXPORT_PICK_MAX ? PICK_MAX_WHY : '');

/** 만들기 전에 사유부터 묻는가 — 늘 사유가 필요한 종류(개인정보 컬럼 목록 · 목업 askReason). 그 밖은 서버가 400으로 요구할 때 */
export const asksReasonFirst = (k: CardKey): boolean => exportNeedsReason(kindOfCard(k), 0);

/** 사유 창 제목 — 개인정보 컬럼 목록은 목업 그대로, 그 밖(서버가 요구)은 ‘개인정보 컬럼이 든 <산출물> 만들기’ */
export const reasonTitleOf = (k: CardKey): string => (asksReasonFirst(k) ? '개인정보 컬럼 목록 내려받기' : `개인정보 컬럼이 든 ${exportKindSpec(kindOfCard(k)).title} 만들기`);

/**
 * 만들기 본문(ExportCreate) — 형식은 첫 형식(기본)이 아닐 때만, 범위 ‘선택한 테이블’이면 scope pick + entityIds(목록 차례 · 지금 목록에 있는 것만), 전체면 보내지 않음
 */
export function exportBodyOf(o: { card: CardKey; format: string; basis: BasisQuery; pick: readonly string[] | null; reason?: string; template?: ExportTemplate; cover?: boolean }): ExportCreateBody {
  const s = exportKindSpec(kindOfCard(o.card));
  const fmt = (s.formats as readonly string[]).includes(o.format) && o.format !== s.formats[0] ? { format: o.format as ExportFormat } : {};
  return {
    kind: s.kind as ExportCreate['kind'],
    ...fmt,
    ...o.basis,
    ...(o.pick ? { scope: 'pick' as const, entityIds: [...o.pick] } : {}),
    ...(o.reason ? { reason: o.reason } : {}),
    // 양식 · 표지(BH-outputs-019 · T-P4-001 계약) — 기본값(기관 양식 · 표지 켬)과 다를 때만 싣는다(빠지면 서버가 기본값)
    ...(o.template && o.template !== EXPORT_TEMPLATE_DEFAULT ? { template: o.template } : {}),
    ...(o.cover !== undefined && o.cover !== EXPORT_COVER_DEFAULT ? { cover: o.cover } : {}),
  };
}

/**
 * 만들기 본문 — 계약 ExportCreate + 양식 · 표지(T-P4-001 계약 조각 outputs.openapi.json ExportCreate.template · cover).
 * 생성 타입(@neodb/api-client types.gen)이 아직 두 칸을 싣지 않아 여기서 더한다 — 생성물이 따라오면 ExportCreate로 줄인다
 */
export type ExportCreateBody = ExportCreate & { template?: ExportTemplate; cover?: boolean };

/** 고른 양식 · 표지 */
export interface ExportStyle {
  template: ExportTemplate;
  cover: boolean;
}
export const EXPORT_STYLE_DEFAULT: ExportStyle = { template: EXPORT_TEMPLATE_DEFAULT, cover: EXPORT_COVER_DEFAULT };
/** 양식 선택지(목업 72줄 o-tpl — 기관 양식은 설정의 기관 산출물 양식 이름을 붙인다) */
export const TEMPLATE_OPTS: ReadonlyArray<[ExportTemplate, string]> = [
  ['org', '기관 양식 (KDA 산출물 양식 v2)'],
  ['basic', '기본 양식'],
];
const isTemplate = (v: unknown): v is ExportTemplate => (EXPORT_TEMPLATES as readonly unknown[]).includes(v);

/**
 * 만들기 결과 토스트 꼬리(목업 209줄 ‘ · {양식 이름}{ · 표지 포함}’ · BH-outputs-019) — 만든 행의 options(서버가 남긴 값)를 먼저 믿고,
 * 칸이 없으면(옛 서버 · 옛 행) 보낸 값으로
 */
export function exportStyleOf(options: Record<string, unknown> | undefined, sent: ExportStyle): string {
  const template = isTemplate(options?.template) ? options.template : sent.template;
  const cover = typeof options?.cover === 'boolean' ? options.cover : sent.cover;
  return ` · ${EXPORT_TEMPLATE_NAME[template]}${cover ? ' · 표지 포함' : ''}`;
}

const ORIENT_KO = { landscape: '가로', portrait: '세로' } as const;
const NOTATION_KO = { logical: '논리', physical: '물리' } as const;
/** 반려 · 회수 단계 이름 — 모르면 ‘반려 · 회수됨’ */
const endedName = (step: EndedStep) => (step ? DDL_ENDED_STEP_NAME[step] : '반려 · 회수됨');

/** ERD 미리보기 머리(목업 show — P.erd[1]) — 기본 렌더 옵션(ERD_RENDER_DEFAULTS) 기준 */
export function erdCaptionOf(kind: DdlBasisKind, ver: number, step: EndedStep = null): string {
  const d = ERD_RENDER_DEFAULTS;
  // 반려 · 회수된 제출 사본(F-1268 · 목업 ddl.html 132 · 148줄 mode 'old') — 작업 중 배치가 아니라 그 사본의 배치 · 상태
  const lay = kind === 'ended' ? `v${ver} 제출 사본 배치(${endedName(step)} — 공식 아님)` : kind === 'confirmed' ? `v${ver} 확정본 배치` : kind === 'review' ? `v${ver} 제출 사본 배치(검토용 — 승인 전)` : '작업 중 배치(미리보기 — 승인 전)';
  return `${NOTATION_KO[d.notation]} ERD · ${lay} · ${d.paper} ${ORIENT_KO[d.orient]} 1쪽`;
}

/** ERD 표제란(목업 erdTitle) — 승인자는 서버 렌더가 채운다(화면은 ‘—’) */
export function erdTitleOf(o: { system: string; area: string; kind: DdlBasisKind; ver: number; docId: string | null; step?: EndedStep }): Array<[string, string]> {
  const where: [string, string] = ['시스템 › 영역', `${o.system} › ${o.area}`];
  if (o.kind === 'ended') return [where, ['버전', `v${o.ver} 제출 사본 · ${o.docId ?? ''} — ${endedName(o.step ?? null)} · 공식 아님`], ['승인', '—']];
  if (o.kind === 'review') return [where, ['버전', `v${o.ver} 제출 사본 · ${o.docId ?? ''} — 검토용 · 승인 전(공식 아님)`], ['승인', '—']];
  if (o.kind !== 'confirmed') return [where, ['버전', `v${o.ver} 작업 중 — 초안(공식 아님)`], ['승인', '—']];
  return [where, ['버전', `v${o.ver} 확정본${o.docId ? ` · ${o.docId}` : ''}`], ['승인', '—']];
}

/** 진행 문구(목업 o-go) — 확정본 ERD는 서버가 공식 ERD를 그린다 */
export const progressOf = (k: CardKey, kind: DdlBasisKind, label: string): string => `${k === 'erd' && kind === 'confirmed' ? '서버에서 공식 ERD를 그리는 중' : '만드는 중'}… (${label})`;

/** 표준 준수검사 미리보기 요약 — 목업 compute() P.cmp. 미적용 규칙은 있을 때만, 분모 0이면 ‘미산정’ */
export function complianceSummaryOf(c: Pick<Compliance, 'rate' | 'bad' | 'ex' | 'req' | 'na'> & Partial<Compliance>): string {
  const rate = c.rate === null ? '미산정' : `${c.rate}%`;
  return `요약 · 준수율 ${rate} (미준수 ${c.bad}, 예외 ${c.ex}, 신청 중 ${c.req}, 비대상 ${c.na}${c.off ? `, 미적용 규칙 ${c.off}개` : ''})`;
}

/** 최근 목록의 산출물 이름 — DDL은 ‘DDL 스크립트’(목업 DDL 카드), 그 밖은 종류표 제목 · 확정본 ERD는 ‘ERD (공식)’(목업 recent) */
const kindName = (x: Pick<ExportItem, 'kind' | 'basisKind'>): string => (x.kind === 'ddl' ? 'DDL 스크립트' : `${exportKindSpec(x.kind).title}${x.kind === 'erd' && x.basisKind === 'confirmed' ? ' (공식)' : ''}`);

/** 최근 만든 산출물 한 행 — 일시는 이 브라우저 시각(MM/DD HH:mm) */
/** DDL 내려받기 기록 — 702는 .sql 파일을 보관하지 않아(fileKey 없음) 다시 받기가 409. 그 행은 흐리게 + 이유(TP2703b-01) */
export const DDL_FILE_WHY = 'DDL은 파일을 보관하지 않습니다 — DDL 화면에서 다시 내려받으세요';
/** 그 행의 다시 받기를 막는 이유 — 권한 이유가 먼저, 그다음 역할 제한 종류(개인정보 — canExportKind, TP3503-05), 그다음 파일 없는 종류(DDL) */
export const fileWhyOf = (x: Pick<ExportItem, 'kind'>, accessWhy: string, roles: readonly string[] = []): string =>
  accessWhy || (!canExportKind(roles, x.kind) ? PII_ROLE_WHY : '') || (x.kind === 'ddl' ? DDL_FILE_WHY : '');

/** 쪽 수(ERD PDF — 서버 renderMeta.pages, 부록 포함 최종) 그대로 ‘ · N쪽’. 렌더 결과가 없으면 ''(TP5302-04) */
export const pagesOf = (x: Pick<ExportItem, 'renderMeta'> | undefined): string => (x?.renderMeta ? ` · ${x.renderMeta.pages}쪽` : '');

export function recentRowOf(x: ExportItem, areaName: string): { when: string; what: string; basis: string; by: string } {
  const d = new Date(x.at);
  const p = (n: number) => String(n).padStart(2, '0');
  const review = x.basisKind === 'review';
  return {
    when: Number.isNaN(d.getTime()) ? x.at : `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`,
    what: `${kindName(x)}${pagesOf(x)}${review ? ' (검토용)' : ''}`,
    basis: `${areaName} · ${review ? `v${x.ver} 제출 사본 — 검토용` : `v${x.ver} 확정본`}`,
    by: x.byName ?? x.by,
  };
}
