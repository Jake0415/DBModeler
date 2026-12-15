// @vitest-environment jsdom
// T-P5-207 DB 카탈로그 연결 화면 — 시스템 홈 요약 칸 · ddl ‘DBMS 비교’ 패널 · 설정 [예약 풀기] 막음의 순수 규칙 + 예약 풀기 화면.
// 화면 동작(BH-system-074 · 075, BH-ddl-018 · 019 · 028 ~ 031, BH-outputs-033)은 실제 서버 E2E(e2e/behaviors/p5-207-catalog-links.spec.ts)가 단언한다.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DbcatAreaSummary, DbcatSource, DbcatSystemSummary } from '@neodb/api-client';
import { renderApp } from './render';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { meOf } from './fixtures';
import { catCellOf, catHref, kstDate, pctText } from '../src/pages/system/catLinks';
import { CMP_NO_CONF, cmpBasisDefault, cmpBasisOptions, cmpDetailHref, cmpEmptyText, cmpLineOf, cmpMoreOf, cmpMoreText, cmpSourcesOf, cmpUnassignedText, unassignedOf } from '../src/pages/ddl/cmpRules';
import { CODE_HELD, lifeFailure } from '../src/pages/settings/system/SysLife';

afterEach(cleanup);

const SUM: DbcatSystemSummary = {
  source: { id: 'SRC-RQMS-OP', env: '운영', status: '사용' },
  snapshot: { id: 'CAT-RQMS-OP-2', seq: 2, collectedAt: '2026-11-16T16:12:00Z' },
  days: 28,
  stale: true,
  match: { rate: 40, same: 4, total: 10 },
  conform: { rate: 30.44, ok: 7, judged: 23 },
};

describe('시스템 홈 ‘DB 카탈로그’ 칸 규칙(목업 system.html 123 ~ 124줄)', () => {
  it('[BH-system-075] 숫자 · 판 일자(KST) · 14일 넘음 · [비교] · [준수] 링크(원천 · 판)', () => {
    const c = catCellOf('RQMS', SUM);
    expect(c).toEqual({
      kind: 'ok',
      match: '40.0%',
      conform: '30.4%',
      env: '운영',
      day: '2026-11-17',
      staleDays: 28,
      matchHref: '/db-catalog?system=RQMS&src=SRC-RQMS-OP&snap=CAT-RQMS-OP-2&tab=match',
      conformHref: '/db-catalog?system=RQMS&src=SRC-RQMS-OP&snap=CAT-RQMS-OP-2&tab=conform',
    });
    expect(catCellOf('RQMS', { ...SUM, stale: false, days: 3 })).toMatchObject({ staleDays: null });
    expect(catCellOf('RQMS', { ...SUM, match: null, conform: { rate: null, ok: 0, judged: 0 } })).toMatchObject({ match: '—', conform: '—' });
  });
  it('[BH-system-075] 원천 없음 · 판 없음(‘DB 카탈로그에서 시작’ 링크는 원천을 넘김)', () => {
    expect(catCellOf('RQMS', { ...SUM, source: null, snapshot: null })).toEqual({ kind: 'nosrc' });
    expect(catCellOf('RQMS', { ...SUM, snapshot: null, days: null, stale: false })).toEqual({ kind: 'nosnap', start: '/db-catalog?system=RQMS&src=SRC-RQMS-OP' });
  });
  it('[BH-system-075] 글 도우미 — 비율 · KST 날짜 · 주소', () => {
    expect([pctText(null), pctText(undefined), pctText(Number.NaN), pctText(56.666)]).toEqual(['—', '—', '—', '56.7%']);
    expect(kstDate('2026-12-14T15:30:00Z')).toBe('2026-12-15');
    expect(catHref('A B')).toBe('/db-catalog?system=A+B');
  });
});

const src = (id: string, env: DbcatSource['env'], snap: { id: string; at: string } | null): DbcatSource => ({
  id,
  systemCode: 'ERP',
  env,
  dbms: 'Oracle',
  schemas: ['ERP'],
  status: '사용',
  method: 'file',
  ex: { tables: [], cols: [], views: true },
  exIsDefault: true,
  snapCount: snap ? 1 : 0,
  lastSnap: snap ? { id: snap.id, seq: 1, collectedAt: snap.at } : null,
  rev: 1,
  createdAt: '2026-12-01T00:00:00Z',
  createdBy: null,
  updatedAt: '2026-12-01T00:00:00Z',
  updatedBy: null,
});
const AREA: DbcatAreaSummary = {
  sourceId: 'SRC-ERP-OP',
  snapshotId: 'CAT-ERP-OP-1',
  basis: 'conf',
  used: { area: 'a1', name: '인사', ver: 1, label: 'v1 확정본', basis: 'conf', seq: null },
  counts: { model: 3, db: 2, diff: 4 },
  rate: 44.44,
  rows: Array.from({ length: 6 }, (_, i) => ({ area: 'a1', areaName: '인사', t: `T${i}`, s: 'ERP', c: 'C', kind: 'diff' as const, mt: 'V(1)', dt: 'V(2)', items: ['길이' as const] })),
};

describe('ddl ‘DBMS 비교’ 패널 규칙(목업 ddl.html 159 ~ 182줄)', () => {
  it('[BH-ddl-028] 비교 대상 = 판이 있는 원천(고른 원천이 맨 앞) ‘<환경> · 판 <id> (<시각>)’ · 기준 모델 = 확정본(없으면 흐림) · 작업본', () => {
    const items = [src('SRC-ERP-DV', '개발', { id: 'CAT-ERP-DV-1', at: '2026-12-01T01:00:00Z' }), src('SRC-ERP-QA', '검증', null), src('SRC-ERP-OP', '운영', { id: 'CAT-ERP-OP-3', at: '2026-12-10T02:05:00Z' })];
    expect(cmpSourcesOf(items, 'SRC-ERP-OP')).toEqual([
      { id: 'SRC-ERP-OP', label: '운영 · 판 CAT-ERP-OP-3 (2026-12-10 11:05)' },
      { id: 'SRC-ERP-DV', label: '개발 · 판 CAT-ERP-DV-1 (2026-12-01 10:00)' },
    ]);
    expect(cmpSourcesOf(items, 'SRC-ERP-QA').map((x) => x.id)).toEqual(['SRC-ERP-DV', 'SRC-ERP-OP']);
    expect(cmpBasisOptions(0, 1)).toEqual([
      { v: 'conf', label: 'v— 확정본', disabled: true },
      { v: 'work', label: 'v1 작업본', disabled: false },
    ]);
    expect(cmpBasisOptions(1, 2)[0]).toEqual({ v: 'conf', label: 'v1 확정본', disabled: false });
    expect([cmpBasisDefault(0), cmpBasisDefault(3)]).toEqual(['work', 'conf']);
  });
  it('[BH-ddl-029] 줄 머리 · 외 n건 · 영역 미배정 · 확정본 없음 · 판 없음 / 권한 없음 글', () => {
    expect(cmpLineOf(AREA)).toEqual([['44.4%', '이 영역 일치율'], ['3', '모델에만'], ['2', 'DB에만'], ['4', '다름']]);
    expect(cmpLineOf(null).map((x) => x[0])).toEqual(['—', '—', '—', '—']);
    expect(cmpLineOf({ ...AREA, used: null, counts: null, rate: null, rows: [] })).toEqual([['—', '이 영역 일치율'], ['0', '모델에만'], ['0', 'DB에만'], ['0', '다름']]);
    expect(cmpMoreOf(AREA)).toBe(3);
    expect(cmpMoreOf({ ...AREA, counts: null })).toBe(0);
    expect(cmpMoreText(3)).toBe('외 3건 — [DB 카탈로그에서 자세히]');
    expect(unassignedOf([{ ...AREA.rows[0]!, area: null, kind: 'db' }, { ...AREA.rows[0]!, area: null, kind: 'ex' }, { ...AREA.rows[0]!, kind: 'db' }])).toBe(1);
    expect(cmpUnassignedText(2)).toBe('영역 미배정(DB에만 있는 테이블) 컬럼 2개는 DB 카탈로그의 시스템 단위에서 봅니다');
    expect(CMP_NO_CONF).toBe('이 업무 영역은 확정본이 없어 비교에서 빠졌습니다 — [기준 모델]을 작업본으로 바꾸세요');
    expect(cmpEmptyText(true, '통합ERP')).toBe('통합ERP은(는) 아직 수집한 판이 없습니다 — DB 카탈로그에서 추출 SQL을 내려받아 시작하세요');
    expect(cmpEmptyText(false, '통합ERP')).toBe('DB 카탈로그를 볼 권한이 없어 비교 결과를 보여 줄 수 없습니다');
  });
  it('[BH-ddl-031] [DB 카탈로그에서 자세히] 주소 — 원천 · tab=match · 작업본이면 basis=work, 판 없으면 시스템만', () => {
    expect(cmpDetailHref('ERP', 'SRC-ERP-OP', 'conf')).toBe('/db-catalog?system=ERP&src=SRC-ERP-OP&tab=match');
    expect(cmpDetailHref('ERP', 'SRC-ERP-OP', 'work')).toBe('/db-catalog?system=ERP&src=SRC-ERP-OP&tab=match&basis=work');
    expect(cmpDetailHref('ERP', null, 'work')).toBe('/db-catalog?system=ERP');
  });
});

describe('설정 › 시스템 [예약 풀기] — CAT-9 카탈로그 보관 코드', () => {
  it('[BH-settings-154] 409 DBCAT_CODE_HELD → 목업 이유 글(원천 수를 알면 n개)', () => {
    const r = (detail: unknown) => ({ status: 409, error: { code: 'DBCAT_CODE_HELD', message: '예약을 풀지 않았습니다. 이 코드의 DB 카탈로그 원천 · 판이 보관되어 …', detail } });
    expect(lifeFailure(r({ code: 'GONE' }))).toEqual({ kind: 'toast', text: CODE_HELD(null) });
    expect(CODE_HELD(null)).toBe('이 코드의 DB 카탈로그 원천이 남아 있습니다 — 영구 삭제한 시스템의 카탈로그는 보관하므로 이 코드는 다시 쓸 수 없습니다');
    expect(lifeFailure(r({ code: 'GONE', sources: 2 }))).toEqual({ kind: 'toast', text: '이 코드의 DB 카탈로그 원천 2개가 남아 있습니다 — 영구 삭제한 시스템의 카탈로그는 보관하므로 이 코드는 다시 쓸 수 없습니다' });
  });
  it('[BH-settings-154] 화면 — [예약 풀기] 확인 → 409 DBCAT_CODE_HELD면 풀지 않고 이유 알림 · 코드는 목록에 남음', async () => {
    const f = fakeCatalog(meOf('tadm'), [sys({ code: 'ERP', name: '통합ERP', rev: 3 })], [area({ id: 'a1', name: '인사관리' })]);
    f.reserved.push({ code: 'GONE', name: '없앤시스템', purgedAt: '2026-12-01T00:00:00.000Z' });
    renderApp('/settings#sys', f.responder);
    await waitFor(() => expect(document.querySelector('#resv-list .badge')?.textContent).toBe('GONE'));
    f.queue.release = [{ status: 409, body: { code: 'DBCAT_CODE_HELD', message: '예약을 풀지 않았습니다. 이 코드의 DB 카탈로그 원천 · 판이 보관되어 있어 …', detail: { code: 'GONE' } } }];
    fireEvent.click(screen.getByRole('button', { name: '코드 GONE 예약 풀기' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '코드 GONE 예약 풀기' })).getByRole('button', { name: '예약 풀기' }));
    expect(await screen.findByText(CODE_HELD(null))).toBeTruthy();
    expect(sentOf(f, 'DELETE', '/api/v1/system-codes/reserved/GONE')).toHaveLength(1);
    expect(document.querySelector('#resv-list .badge')?.textContent).toBe('GONE');
  });
});
