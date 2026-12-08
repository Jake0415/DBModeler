/**
 * 산출물 화면(SC-38 최소분 · ST-R08)의 순수 함수 — 카드 표, 기준 버전 선택지 · 기준 쿼리, DDL 카드 링크(BH-outputs-006),
 * 기준별 안내(#o-note), 만들기를 못 하는 이유(P3 카드 → 기준 → 권한), 준수율 요약, 최근 만든 산출물 행. 문구는 목업 outputs.html 그대로.
 */
import type { ModelVersion } from '@neodb/api-client';
import type { DdlBasisKind } from '@neodb/domain';
import { confirmedVerOf, dlWhyOf, type ExportAccess } from '../ddl/ddlRules';
import type { BasisQuery, Compliance, ExportItem } from '../ddl/outputsPort';

export type CardKey = 'tbl' | 'cmp' | 'term' | 'sec' | 'erd' | 'rev' | 'chg';

/** 표준화 산출물 카드(목업 39 ~ 46줄) — DDL 카드는 따로(DDL 화면으로) */
export const OUT_CARDS: ReadonlyArray<{ k: CardKey; title: string; desc: string; fmts: readonly string[] }> = [
  { k: 'tbl', title: '테이블 정의서', desc: '테이블·컬럼·타입·PK/FK·필수·설명. 기관 양식 시트 구성', fmts: ['xlsx', 'pdf'] },
  { k: 'cmp', title: '표준 준수검사 결과', desc: '준수율 요약 + 엔터티별·속성별 상태, 예외 사유 목록', fmts: ['xlsx'] },
  { k: 'term', title: '용어 사용 현황', desc: '이 영역이 쓰는 표준 용어·도메인과 사용 위치', fmts: ['xlsx'] },
  { k: 'sec', title: '개인정보 컬럼 목록', desc: '개인정보·암호화 지정 컬럼, 도메인 상속/직접 지정 구분', fmts: ['xlsx', 'pdf'] },
  { k: 'erd', title: 'ERD', desc: '논리·물리 ERD, 확정본 배치 + 표제란', fmts: ['pdf', 'png', 'svg'] },
  { k: 'rev', title: '모델 검토 결과', desc: '명칭 중복·미입력·관계·물리 정보 점검 결과', fmts: ['xlsx'] },
  { k: 'chg', title: '변경 이력', desc: '버전 간 엔터티·속성·관계 변경 내역', fmts: ['xlsx', 'html'] },
];

export const cardKeyOf = (k: string | null): CardKey => (OUT_CARDS.some((c) => c.k === k) ? (k as CardKey) : 'tbl');

/** 지금 만들 수 있는 카드 — 테이블 정의서(EXPORT_KINDS table_def)뿐. 나머지는 P3 */
export const CREATABLE: readonly CardKey[] = ['tbl'];
export const P3_REASON = '이 산출물은 아직 만들 수 없습니다 — 지금은 테이블 정의서만 만듭니다';

/** 기준 버전 선택지 — 최신 확정본 · 작업본(작업 중일 때) · 주소로 연 제출 사본(조정자 결정 ③ — 이전 확정본은 601 · 602 뒤) */
export function verOptionsOf(v: ModelVersion, snap: string | null): Array<[string, string]> {
  const confVer = confirmedVerOf(v);
  const opts: Array<[string, string]> = [];
  if (confVer) opts.push(['conf', `v${confVer} 확정본 (공식)`]);
  if (v.state === 'edit') opts.push(['work', `v${v.ver} 작업본 — 미리보기(승인 전)`]);
  if (snap) opts.push([`snap:${snap}`, `제출 사본 · ${snap}`]);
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

/** [만들기]를 못 하는 이유 — 아직 없는 카드(P3) → 기준 → 권한. 빈 문자열 = 만들 수 있음 */
export function goWhyOf(k: CardKey, kind: DdlBasisKind, access: ExportAccess): string {
  if (!CREATABLE.includes(k)) return P3_REASON;
  return dlWhyOf({ kind }, access, '산출물');
}

/** 표준 준수검사 미리보기 요약 — 목업 compute() P.cmp. 미적용 규칙은 있을 때만, 분모 0이면 ‘미산정’ */
export function complianceSummaryOf(c: Compliance): string {
  const rate = c.rate === null ? '미산정' : `${c.rate}%`;
  return `요약 · 준수율 ${rate} (미준수 ${c.bad}, 예외 ${c.ex}, 신청 중 ${c.req}, 비대상 ${c.na}${c.off ? `, 미적용 규칙 ${c.off}개` : ''})`;
}

const KIND_NAME: Record<ExportItem['kind'], string> = { ddl: 'DDL 스크립트', table_def: '테이블 정의서' };

/** 최근 만든 산출물 한 행 — 일시는 이 브라우저 시각(MM/DD HH:mm) */
/** DDL 내려받기 기록 — 702는 .sql 파일을 보관하지 않아(fileKey 없음) 다시 받기가 409. 그 행은 흐리게 + 이유(TP2703b-01) */
export const DDL_FILE_WHY = 'DDL은 파일을 보관하지 않습니다 — DDL 화면에서 다시 내려받으세요';
/** 그 행의 다시 받기를 막는 이유 — 권한 이유가 먼저, 그다음 파일 없는 종류(DDL) */
export const fileWhyOf = (x: Pick<ExportItem, 'kind'>, accessWhy: string): string => accessWhy || (x.kind === 'ddl' ? DDL_FILE_WHY : '');

export function recentRowOf(x: ExportItem, areaName: string): { when: string; what: string; basis: string; by: string } {
  const d = new Date(x.at);
  const p = (n: number) => String(n).padStart(2, '0');
  const review = x.basisKind === 'review';
  return {
    when: Number.isNaN(d.getTime()) ? x.at : `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`,
    what: `${KIND_NAME[x.kind]}${review ? ' (검토용)' : ''}`,
    basis: `${areaName} · ${review ? `v${x.ver} 제출 사본 — 검토용` : `v${x.ver} 확정본`}`,
    by: x.byName ?? x.by,
  };
}
