/**
 * ddl.html ‘DBMS 비교’ 패널(PN-37 · BH-ddl-028 ~ 031, DB 카탈로그 C2) — 순수 규칙(목업 ddl.html 159 ~ 182줄).
 * 비교 계산은 서버(dbcatGetAreaSummary — 이 영역 · 고른 원천의 최신 판 · 고른 기준), 화면은 글 · 줄 · 링크만 만든다.
 */
import type { DbcatAreaSummary, DbcatMatchRow, DbcatSource } from '@neodb/api-client';
import { fmtAt } from '../db-catalog/rules';
import { pctText } from '../system/catLinks';

export type CmpBasis = 'conf' | 'work';

/** 비교 대상 선택지 — 판이 있는 원천만, 원천 고르기 공용 규칙(picked)이 맨 앞(C2X-12 — 시스템 홈과 같은 원천이 기본) */
export function cmpSourcesOf(items: DbcatSource[], picked: string | null): Array<{ id: string; label: string }> {
  const L = items.filter((x) => x.lastSnap);
  const ord = picked && L.some((x) => x.id === picked) ? [...L.filter((x) => x.id === picked), ...L.filter((x) => x.id !== picked)] : L;
  return ord.map((x) => ({ id: x.id, label: `${x.env} · 판 ${x.lastSnap!.id} (${fmtAt(x.lastSnap!.collectedAt)})` }));
}

/** 기준 모델 선택지(목업 164줄) — 확정본이 없으면 그 칸은 흐림(disabled), 기본 = 확정본(없으면 작업본) */
export function cmpBasisOptions(confVer: number, ver: number): Array<{ v: CmpBasis; label: string; disabled: boolean }> {
  return [
    { v: 'conf', label: `v${confVer || '—'} 확정본`, disabled: !confVer },
    { v: 'work', label: `v${ver} 작업본`, disabled: false },
  ];
}
export const cmpBasisDefault = (confVer: number): CmpBasis => (confVer ? 'conf' : 'work');

/** 줄 머리 숫자(목업 175줄) — 이 영역 일치율 · 모델에만 · DB에만 · 다름 */
export function cmpLineOf(s: DbcatAreaSummary | null): Array<[string, string]> {
  if (!s || !s.snapshotId) return [['—', '이 영역 일치율'], ['—', '모델에만'], ['—', 'DB에만'], ['—', '다름']];
  const c = s.counts ?? { model: 0, db: 0, diff: 0 };
  return [[s.used ? pctText(s.rate) : '—', '이 영역 일치율'], [String(c.model), '모델에만'], [String(c.db), 'DB에만'], [String(c.diff), '다름']];
}

export const KIND_BADGE: Record<'diff' | 'model' | 'db', [string, string]> = { diff: ['다름', 'b-warning'], model: ['모델에만', 'b-info'], db: ['DB에만', ''] };

/** 판이 없거나 볼 권한이 없을 때 표 한 줄(목업 171줄) */
export const cmpEmptyText = (canCat: boolean, sysName: string): string =>
  canCat ? `${sysName}은(는) 아직 수집한 판이 없습니다 — DB 카탈로그에서 추출 SQL을 내려받아 시작하세요` : 'DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다';
export const CMP_NO_CONF = '이 업무 영역은 확정본이 없어 비교에서 빠졌습니다 — [기준 모델]을 작업본으로 바꾸세요';
export const CMP_SAME = '이 업무 영역은 판과 같습니다(제외 빼고)';
export const cmpMoreText = (n: number): string => `외 ${n}건 — [DB 카탈로그에서 자세히]`;
export const cmpUnassignedText = (n: number): string => `영역 미배정(DB에만 있는 테이블) 컬럼 ${n}개는 DB 카탈로그의 시스템 단위에서 봅니다`;
export const CMP_ALTER_TOAST = '변경분(ALTER) 프리셋으로 바꿨습니다 — 미리보기에서 확인하고 내려받으세요';
export const CMP_ALTER_TITLE = '모델 버전 사이의 변경분 프리셋 — DB와의 차이를 맞추는 글은 [DB 카탈로그에서 자세히] › [ALTER 초안 내려받기]';

/** ‘외 n건’ — 다른 행 전체(모델에만 + DB에만 + 다름)에서 보이는 6행을 뺀 수(0이면 줄 없음) */
export const cmpMoreOf = (s: DbcatAreaSummary): number => (s.counts ? Math.max(0, s.counts.model + s.counts.db + s.counts.diff - s.rows.length) : 0);

/** 영역 미배정 컬럼 수 — 시스템 비교 결과에서 영역이 없는 DB에만 행(목업 174줄 un) */
export const unassignedOf = (rows: DbcatMatchRow[]): number => rows.filter((r) => !r.area && r.kind === 'db').length;

/** [DB 카탈로그에서 자세히](BH-ddl-031) — 판이 있으면 원천 · 모델 비교 탭 · 작업본이면 basis=work, 판이 없으면 시스템만 */
export function cmpDetailHref(code: string, src: string | null, basis: CmpBasis): string {
  const p = new URLSearchParams({ system: code });
  if (src) {
    p.set('src', src);
    p.set('tab', 'match');
    if (basis === 'work') p.set('basis', 'work');
  }
  return `/db-catalog?${p.toString()}`;
}
