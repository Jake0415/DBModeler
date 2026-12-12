/**
 * 산출물 화면(SC-38 최소분 · ST-R08)의 순수 함수 — 카드 표, 기준 버전 선택지 · 기준 쿼리, DDL 카드 링크(BH-outputs-006),
 * 기준별 안내(#o-note), 만들기를 못 하는 이유(개인정보 역할 → 기준 → 권한 → 선택한 테이블), 만들기 본문, 준수율 · ERD 미리보기, 최근 만든 산출물 행.
 * 종류 · 제목 · 형식은 @neodb/domain EXPORT_KIND_SPECS 한 곳(T-P3-503), 카드 설명 문구는 목업 outputs.html 그대로.
 */
import type { ExportCreate, ModelVersion } from '@neodb/api-client';
import { DDL_ENDED_STEP_NAME, ERD_RENDER_DEFAULTS, EXPORT_KIND_SPECS, EXPORT_PICK_MAX, canExportKind, exportKindSpec, exportNeedsReason, type DdlBasisKind, type ExportFormat, type ExportKind } from '@neodb/domain';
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
  if (status === 403) return '내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다';
  const st = now?.kind === 'ended' ? (now.step ? DDL_ENDED_STEP_NAME[now.step] : '회수됨') : now?.kind === 'confirmed' ? '완료' : null;
  return st ? `${docId}의 상태가 바뀌어(${st}) 만들지 않았습니다 — 지금 상태로 다시 열었습니다` : null;
}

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

/** 기준 버전 선택지 — 최신 확정본 · 작업본(작업 중일 때) · 주소로 연 제출 사본(조정자 결정 ③ — 이전 확정본은 601 · 602 뒤) */
/** snapVer = 열람을 확인한 사본의 버전(모르면 문서 번호로) — 이름은 DDL 화면과 같게(‘vN 제출 사본 — 검토용(결재 중)’) */
export function verOptionsOf(v: ModelVersion, snap: string | null, snapVer: number | null = null): Array<[string, string]> {
  const confVer = confirmedVerOf(v);
  const opts: Array<[string, string]> = [];
  if (confVer) opts.push(['conf', `v${confVer} 확정본 (공식)`]);
  if (v.state === 'edit') opts.push(['work', `v${v.ver} 작업본 — 미리보기(승인 전)`]);
  if (snap) opts.push([`snap:${snap}`, snapVer ? `v${snapVer} 제출 사본 — 검토용(결재 중)` : `제출 사본 · ${snap}`]);
  return opts;
}

/** 선택 값 → 서버 기준(확정본은 버전을 함께 — 버전 없는 confirmed는 400) */
export function exportBasisOf(value: string, confVer: number): BasisQuery {
  if (value === 'conf') return { basis: 'confirmed', ver: confVer };
  if (value.startsWith('snap:')) return { snap: value.slice(5) };
  return { basis: 'work' };
}

/** DDL 카드 [DDL 화면] — 고른 기준을 붙여 이동(BH-outputs-006 · N-05: 확정본은 버전 번호로) */
export function ddlCardHref(areaId: string, value: string, confVer: number): string {
  const base = `/ddl?area=${encodeURIComponent(areaId)}`;
  if (value === 'conf') return `${base}&ver=${confVer}`;
  if (value.startsWith('snap:')) return `${base}&snap=${encodeURIComponent(value.slice(5))}`;
  return `${base}&src=work`;
}

/** 기준별 안내(#o-note) */
export function noteOf(kind: DdlBasisKind, confVer: number, docId: string | null): { tone: '' | 'info' | 'warning'; head: string; text: string } {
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
export function exportBodyOf(o: { card: CardKey; format: string; basis: BasisQuery; pick: readonly string[] | null; reason?: string }): ExportCreate {
  const s = exportKindSpec(kindOfCard(o.card));
  const fmt = (s.formats as readonly string[]).includes(o.format) && o.format !== s.formats[0] ? { format: o.format as ExportFormat } : {};
  return {
    kind: s.kind as ExportCreate['kind'],
    ...fmt,
    ...o.basis,
    ...(o.pick ? { scope: 'pick' as const, entityIds: [...o.pick] } : {}),
    ...(o.reason ? { reason: o.reason } : {}),
  };
}

const ORIENT_KO = { landscape: '가로', portrait: '세로' } as const;
const NOTATION_KO = { logical: '논리', physical: '물리' } as const;

/** ERD 미리보기 머리(목업 show — P.erd[1]) — 기본 렌더 옵션(ERD_RENDER_DEFAULTS) 기준 */
export function erdCaptionOf(kind: DdlBasisKind, ver: number): string {
  const d = ERD_RENDER_DEFAULTS;
  const lay = kind === 'confirmed' ? `v${ver} 확정본 배치` : kind === 'review' ? `v${ver} 제출 사본 배치(검토용 — 승인 전)` : '작업 중 배치(미리보기 — 승인 전)';
  return `${NOTATION_KO[d.notation]} ERD · ${lay} · ${d.paper} ${ORIENT_KO[d.orient]} 1쪽`;
}

/** ERD 표제란(목업 erdTitle) — 승인자는 서버 렌더가 채운다(화면은 ‘—’) */
export function erdTitleOf(o: { system: string; area: string; kind: DdlBasisKind; ver: number; docId: string | null }): Array<[string, string]> {
  const where: [string, string] = ['시스템 › 영역', `${o.system} › ${o.area}`];
  if (o.kind === 'review') return [where, ['버전', `v${o.ver} 제출 사본 · ${o.docId ?? ''} — 검토용 · 승인 전(공식 아님)`], ['승인', '—']];
  if (o.kind !== 'confirmed') return [where, ['버전', `v${o.ver} 작업 중 — 초안(공식 아님)`], ['승인', '—']];
  return [where, ['버전', `v${o.ver} 확정본${o.docId ? ` · ${o.docId}` : ''}`], ['승인', '—']];
}

/** 진행 문구(목업 o-go) — 확정본 ERD는 서버가 공식 ERD를 그린다 */
export const progressOf = (k: CardKey, kind: DdlBasisKind, label: string): string => `${k === 'erd' && kind === 'confirmed' ? '서버에서 공식 ERD를 그리는 중' : '만드는 중'}… (${label})`;

/** 표준 준수검사 미리보기 요약 — 목업 compute() P.cmp. 미적용 규칙은 있을 때만, 분모 0이면 ‘미산정’ */
export function complianceSummaryOf(c: Compliance): string {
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

export function recentRowOf(x: ExportItem, areaName: string): { when: string; what: string; basis: string; by: string } {
  const d = new Date(x.at);
  const p = (n: number) => String(n).padStart(2, '0');
  const review = x.basisKind === 'review';
  return {
    when: Number.isNaN(d.getTime()) ? x.at : `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`,
    what: `${kindName(x)}${review ? ' (검토용)' : ''}`,
    basis: `${areaName} · ${review ? `v${x.ver} 제출 사본 — 검토용` : `v${x.ver} 확정본`}`,
    by: x.byName ?? x.by,
  };
}
