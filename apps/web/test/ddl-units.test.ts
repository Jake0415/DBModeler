// DDL · 산출물 화면의 순수 함수 — 기준 배지 · 띠 · 내려받기 이유(기준 → 권한) · 점검 띠 · 고칠 곳 링크 · 줄 세기 · 실패 문구 · 준수율 요약 · 파일 이름.
import { describe, expect, it } from 'vitest';
import { gateBPasses } from '@neodb/rules';
import {
  badgeOf,
  basisChoiceOf,
  basisOptionsOf,
  defaultAreaOf,
  basisQueryOf,
  confirmedVerOf,
  copyToastOf,
  ddlHref,
  dlWhyOf,
  downloadFailOf,
  downloadToastOf,
  exportAccessOf,
  fixLinksOf,
  gbBannerOf,
  hiddenOf,
  parseDdlSearch,
  sqlLinesOf,
  srcBannerOf,
} from '../src/pages/ddl/ddlRules';
import { ddlQuery, fileNameOf, piiCountOf, snapshotDenied, staleOf, stateConflictOf } from '../src/pages/ddl/outputsPort';
import { reasonHintOf } from '../src/pages/ddl/ReasonDialog';
import { complianceSummaryOf, ddlCardHref, exportBasisOf, goWhyOf, noteOf, PICK_MAX_WHY, recentRowOf, verOptionsOf } from '../src/pages/outputs/outputsRules';
import { CONF, ENDED, REVIEW, WORK, exportItem, uuidOf } from './outputsServer';
import { meOf } from './fixtures';
import { EXPORT_PICK_MAX, TEST_ACCOUNTS } from '@neodb/domain';

const TODAY = '2026-12-03';
const localWhen = (iso: string) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const gate = (block: number, warn: number) => ({
  block: Array.from({ length: block }, (_, i) => ({ id: 'GB-TBL-PHYS' as const, lvl: 'block' as const, msg: `b${i}`, entityId: 'e1', fix: 'std' as const })),
  warn: Array.from({ length: warn }, (_, i) => ({ id: 'GB-STD-NONCOMP' as const, lvl: 'warn' as const, msg: `w${i}`, entityId: 'e1', attrId: 'a1', fix: 'std' as const })),
  counts: { tables: 2, relations: 1, block, warn },
});

describe('주소 · 기준', () => {
  it('[BH-ddl-032][BH-ddl-027] ?area · ?ver · ?snap · ?src=work → 서버 쿼리(비우면 서버가 최신 확정본)', () => {
    expect(parseDdlSearch('?area=a1')).toEqual({ area: 'a1', ver: null, snap: null, work: false, focus: null });
    expect(basisQueryOf(parseDdlSearch('?area=a1'))).toEqual({});
    expect(basisQueryOf(parseDdlSearch('?area=a1&ver=2'))).toEqual({ basis: 'confirmed', ver: 2 });
    expect(basisQueryOf(parseDdlSearch('?area=a1&snap=REQ-1'))).toEqual({ snap: 'REQ-1' });
    expect(basisQueryOf(parseDdlSearch('?area=a1&src=work'))).toEqual({ basis: 'work' });
    expect(basisQueryOf(parseDdlSearch('?area=a1&ver=x&focus=e1'))).toEqual({});
    expect(parseDdlSearch('?area=a1&focus=e1').focus).toBe('e1');
  });
  it('[BH-ddl-033] 기준 선택지 = 지금 기준 · 최신 확정본 · 작업본(작업 중일 때) · 제출 사본(응답이 review일 때) — 고르면 주소', () => {
    expect(confirmedVerOf({ ver: 4, state: 'edit', baseVer: 3, rev: 1, work: null })).toBe(3);
    expect(confirmedVerOf({ ver: 4, state: 'confirmed', baseVer: 3, rev: 1, work: null })).toBe(4);
    expect(confirmedVerOf({ ver: 1, state: 'edit', baseVer: null, rev: 1, work: null })).toBe(0);
    const edit = { ver: 4, state: 'edit' as const, baseVer: 3, rev: 1, work: null };
    expect(basisOptionsOf(CONF, edit)).toEqual([
      ['conf', 'v3 확정본 (공식)'],
      ['work', 'v4 작업본 — 미리보기(승인 전)'],
    ]);
    expect(basisOptionsOf(REVIEW, { ver: 4, state: 'review', baseVer: 3, rev: 1, work: null })).toEqual([
      ['conf', 'v3 확정본 (공식)'],
      ['snap:REQ-2026-0011', 'v4 제출 사본 — 검토용(결재 중)'],
    ]);
    // 링크로 연 다른 사본(반려 · 이전 확정본)은 그 배지로 덧붙인다
    expect(basisOptionsOf(ENDED, edit).at(-1)).toEqual(['snap:REQ-2026-0009', 'v4 제출 사본 · REQ-2026-0009 (회수됨)']);
    expect(basisOptionsOf({ ...CONF, ver: 2, docId: null }, edit).at(-1)).toEqual(['ver:2', 'v2 확정본']);
    expect(basisChoiceOf(CONF, 3)).toBe('conf');
    expect(basisChoiceOf(WORK, 3)).toBe('work');
    expect(basisChoiceOf(REVIEW, 3)).toBe('snap:REQ-2026-0011');
    expect(basisChoiceOf({ ...CONF, ver: 2, docId: null }, 3)).toBe('ver:2');
    expect(ddlHref('a1', 'conf')).toBe('/ddl?area=a1');
    expect(ddlHref('a1', 'work')).toBe('/ddl?area=a1&src=work');
    expect(ddlHref('a1', 'snap:REQ 1')).toBe('/ddl?area=a1&snap=REQ%201');
    expect(ddlHref('a1', 'ver:2')).toBe('/ddl?area=a1&ver=2');
  });
});

describe('배지 · 띠(M-7)', () => {
  it('[BH-ddl-032][BH-ddl-034][BH-ddl-035][BH-ddl-038][SC-37] 기준 4종 배지 · 색', () => {
    expect(badgeOf(CONF)).toEqual({ text: 'v3 확정본 · AP-2026-0012', tone: 'success' });
    expect(badgeOf({ ...CONF, docId: null })).toEqual({ text: 'v3 확정본', tone: 'success' });
    expect(badgeOf(WORK)).toEqual({ text: 'v4 작업본 — 미리보기 · 승인 전(비공식)', tone: 'warning' });
    expect(badgeOf(REVIEW)).toEqual({ text: 'v4 제출 사본 · REQ-2026-0011 — 검토용', tone: 'warning' });
    expect(badgeOf(ENDED)).toEqual({ text: 'v4 제출 사본 · REQ-2026-0009 (회수됨)', tone: 'warning' });
    expect(badgeOf({ ...ENDED, step: 'rejected' }).text).toBe('v4 제출 사본 · REQ-2026-0009 (반려됨)');
  });
  it('[BH-ddl-034][BH-ddl-032] 작업본 띠 — 확정본 있음 · 없음 두 문구 + [vN 확정본으로 보기]', () => {
    expect(srcBannerOf(CONF, 3)).toBeNull();
    expect(srcBannerOf(WORK, 3)).toEqual({ tone: 'warning', head: '미리보기 — 승인 전(비공식).', rest: '결재를 거치지 않은 작업본의 DDL입니다. 운영 반영용 DDL은 승인된 확정본에서 내려받으세요.', confVer: 3 });
    expect(srcBannerOf(WORK, 0)).toEqual({ tone: 'warning', head: '미리보기 — 승인 전(비공식).', rest: '결재를 거치지 않은 작업본의 DDL입니다. 아직 확정본이 없어 작업본 미리보기를 보여 줍니다 — 확정 신청이 승인되면 내려받을 수 있습니다.', confVer: 0 });
  });
  it('[BH-ddl-035][BH-ddl-038] 검토용 띠(info) · 반려/회수 띠(warning)', () => {
    expect(srcBannerOf(REVIEW, 3)).toEqual({ tone: 'info', head: '검토용 — 결재 중인 제출 사본(REQ-2026-0011).', rest: '신청자와 결재 담당자만 보고 내려받을 수 있습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.', confVer: 3 });
    expect(srcBannerOf(ENDED, 3)).toEqual({ tone: 'warning', head: '회수됨 제출 사본(REQ-2026-0009) — 공식 DDL이 아닙니다.', rest: '미리보기만 할 수 있습니다.', confVer: 3 });
    expect(srcBannerOf({ ...ENDED, step: undefined }, 3)!.head).toBe('반려 · 회수된 제출 사본(REQ-2026-0009) — 공식 DDL이 아닙니다.');
  });
  it('[BH-ddl-005][BH-ddl-004][BH-ddl-038] 열람 제한 — 결재 중 · 반려/회수 · 기본(확정본 없음)', () => {
    expect(hiddenOf('REQ-2026-0011', undefined, 4)).toEqual({
      badge: 'REQ-2026-0011 결재 중 · 열람 제한',
      head: 'REQ-2026-0011 결재 중 · 열람 제한.',
      rest: '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.',
      toast: '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다',
      ended: false,
    });
    expect(hiddenOf('REQ-2026-0009', 'rejected', 4)).toEqual({
      badge: 'REQ-2026-0009 반려됨 · 열람 제한',
      head: 'REQ-2026-0009 반려됨 · 열람 제한.',
      rest: '반려됨 제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다.',
      toast: '반려됨 제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다',
      ended: true,
    });
    expect(hiddenOf(null, undefined, 4).badge).toBe('v4 결재 중 · 열람 제한');
    expect(hiddenOf(null, undefined, 4).head).toBe('결재 중 · 열람 제한.');
  });
});

describe('내려받기 이유 — 기준 먼저, 그다음 권한(목업 154줄)', () => {
  it('[BH-ddl-024][BH-ddl-025][BH-ddl-021] 9계정 — out.export 판정은 canUser(담당 밖 모델러 = scope, 역할 없음 = role)', () => {
    const want: Record<string, 'ok' | 'scope' | 'role'> = { tadm: 'role', tda: 'ok', tda2: 'ok', tmod: 'ok', tmodin: 'ok', town: 'ok', taud: 'ok', tview: 'role', tbiz: 'role' };
    for (const [id, w] of Object.entries(want)) expect(exportAccessOf(meOf(id, TODAY), TODAY, 'ERP'), id).toBe(w);
    expect(exportAccessOf(meOf('tmod', TODAY), TODAY, 'RQMS')).toBe('scope');
    expect(exportAccessOf(meOf('tmodin', TODAY), TODAY, 'RQMS')).toBe('scope');
    expect(exportAccessOf(meOf('tda', TODAY), TODAY, 'RQMS')).toBe('ok');
    expect(exportAccessOf(meOf('texp', TODAY), TODAY, 'ERP')).toBe('role');
    expect(TEST_ACCOUNTS.length).toBeGreaterThanOrEqual(9);
  });
  it('[BH-ddl-034][BH-ddl-038][BH-ddl-005][BH-ddl-024][BH-ddl-025] 이유 문구 · 순서', () => {
    expect(dlWhyOf({ kind: 'confirmed' }, 'ok')).toBe('');
    expect(dlWhyOf({ kind: 'review' }, 'ok')).toBe('');
    expect(dlWhyOf({ kind: 'work' }, 'role')).toBe('승인된 확정본만 내려받을 수 있습니다');
    expect(dlWhyOf({ kind: 'ended' }, 'scope')).toBe('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
    expect(dlWhyOf({ kind: 'hidden', ended: false }, 'ok')).toBe('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다');
    expect(dlWhyOf({ kind: 'hidden', ended: true }, 'ok')).toBe('그 결재 문서를 볼 수 있는 사람만 내려받을 수 있습니다');
    expect(dlWhyOf({ kind: 'confirmed' }, 'scope')).toBe('담당 시스템의 DDL만 내려받을 수 있습니다');
    expect(dlWhyOf({ kind: 'confirmed' }, 'scope', '산출물')).toBe('담당 시스템의 산출물만 내려받을 수 있습니다');
    expect(dlWhyOf({ kind: 'confirmed' }, 'role')).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
  });
});

describe('출력 전 점검(게이트 B)', () => {
  it('[OUT-R02][BH-ddl-021] 띠 색 · 문구 — 차단(작업본 · 사본) · 경고만 · 없음, 차단 0 ↔ gateBPasses', () => {
    expect(gbBannerOf(gate(1, 2), 'work')).toEqual({ tone: 'danger', head: '출력 전 점검: 차단 1 · 경고 2.', rest: '차단 항목(물리명·타입 누락 · 이름 중복 · 이름 변경 순서 등)이 있어 내려받기가 막힙니다 — 오른쪽 점검 행의 [모델에서 열기] · [표준 맞추기]로 고치세요.' });
    expect(gbBannerOf(gate(1, 0), 'confirmed').rest).toBe('이 사본에 차단 항목(물리명·타입 누락 · 이름 중복 · 이름 변경 순서 등)이 있어 내려받기가 막힙니다 — 사본은 고칠 수 없으니 작업본에서 고쳐 다시 확정 신청하세요(점검 행의 [모델에서 열기]로 위치 확인).');
    expect(gbBannerOf(gate(0, 2), 'confirmed')).toEqual({ tone: 'warning', head: '출력 전 점검: 차단 0 · 경고 2.', rest: '표준 위반은 경고로 남고 예외 사유와 함께 출력합니다.' });
    expect(gbBannerOf(gate(0, 0), 'confirmed')).toEqual({ tone: 'success', head: '출력 전 점검: 차단 0 · 경고 0.', rest: '문제 없음.' });
    expect(gateBPasses(gate(0, 3))).toBe(true);
    expect(gateBPasses(gate(1, 0))).toBe(false);
  });
  it('[OUT-R02][BH-ddl-020] 고칠 곳 — 모델에서 열기(사본이면 &snap=) · 표준 맞추기(std · 작업본만)', () => {
    const fb = gate(1, 0).block[0]!;
    const fw = gate(0, 1).warn[0]!;
    expect(fixLinksOf('a1', fb, WORK)).toEqual({ model: '/model?area=a1&focus=e1', std: '/standardize?area=a1&f=todo&from=ddl&e=e1' });
    expect(fixLinksOf('a1', fw, WORK).std).toBe('/standardize?area=a1&f=todo&from=ddl&e=e1&a=a1');
    expect(fixLinksOf('a1', fb, REVIEW)).toEqual({ model: '/model?area=a1&focus=e1&snap=REQ-2026-0011', std: null });
    expect(fixLinksOf('a1', fb, CONF)).toEqual({ model: '/model?area=a1&focus=e1&snap=AP-2026-0012', std: null });
    expect(fixLinksOf('a1', { ...fb, fix: 'model' }, WORK).std).toBeNull();
    expect(fixLinksOf('a1', { id: 'GB-SCOPE-SYS', lvl: 'block', msg: 'x', fix: null }, WORK)).toEqual({ model: null, std: null });
  });
});

describe('복사 · 내려받기', () => {
  it('[BH-ddl-022][BH-ddl-023] 줄 수는 sql을 줄 단위로(F-413) · 토스트 문구', () => {
    expect(sqlLinesOf('a\nb\r\nc')).toEqual(['a', 'b', 'c']);
    expect(sqlLinesOf('a\nb\n')).toEqual(['a', 'b']);
    expect(sqlLinesOf('')).toEqual([]);
    expect(copyToastOf(7)).toBe('SQL 7줄을 클립보드에 복사했습니다');
    expect(downloadToastOf('ERP_인사관리_v3.sql', 7)).toBe('ERP_인사관리_v3.sql을(를) 내려받았습니다 — 7줄 · UTF-8 · 감사 로그에 기록');
  });
  it('[BH-ddl-023] Content-Disposition 이름 · 쿼리(FK는 CREATE에서만 · 테이블은 선택한 테이블일 때만)', () => {
    expect(fileNameOf("attachment; filename*=UTF-8''ERP_%EC%9D%B8%EC%82%AC_v3.sql", 'x.sql')).toBe('ERP_인사_v3.sql');
    expect(fileNameOf('attachment; filename="A_v1.sql"', 'x.sql')).toBe('A_v1.sql');
    expect(fileNameOf("attachment; filename*=UTF-8''%E0%A4%A", 'x.sql')).toBe('x.sql');
    expect(fileNameOf(null, 'x.sql')).toBe('x.sql');
    const o = { preset: 'create' as const, scope: 'pick' as const, tables: ['e1', 'e2'], comments: false, fk: true };
    expect(ddlQuery({ snap: 'S' }, o)).toEqual({ basis: undefined, ver: undefined, snap: 'S', preset: 'create', scope: 'pick', tables: 'e1,e2', comments: false, fk: true });
    expect(ddlQuery({}, { ...o, preset: 'alter', scope: 'area' })).toMatchObject({ tables: undefined, fk: false });
  });
  it('[F-489][BH-ddl-039] 검토용 내려받기 403 — 사본 열람 거절(detail.reason snapshot)만 열람 제한 안내, 일반 FORBIDDEN(detail.perm)은 권한 변경 안내', () => {
    const e = (code: string, detail?: unknown) => ({ code, message: '요청을 처리하지 않았습니다. 원인입니다. 다시 하세요', ...(detail ? { detail } : {}) }) as Parameters<typeof downloadFailOf>[1];
    const PERM_CHANGED = { text: '내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다', reload: true };
    const SNAP_DENIED = { text: '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다', reload: true };
    expect(downloadFailOf(403, e('FORBIDDEN', { perm: 'out.export' }), REVIEW)).toEqual(PERM_CHANGED);
    expect(downloadFailOf(403, e('FORBIDDEN'), REVIEW)).toEqual(PERM_CHANGED);
    expect(downloadFailOf(403, e('FORBIDDEN_SCOPE', { reason: 'snapshot' }), REVIEW)).toEqual(PERM_CHANGED);
    expect(downloadFailOf(403, e('FORBIDDEN', { reason: 'snapshot' }), REVIEW)).toEqual(SNAP_DENIED);
    expect(downloadFailOf(403, e('FORBIDDEN', { reason: 'snapshot' }), CONF)).toEqual(SNAP_DENIED);
  });

  it('[BH-ddl-039] 실패 — 409 세 가지 · 403 · 네트워크: 문구와 다시 읽기', () => {
    const e = (code: string, detail?: unknown) => ({ code, message: '요청을 처리하지 않았습니다. 원인입니다. 다시 하세요', ...(detail ? { detail } : {}) }) as Parameters<typeof downloadFailOf>[1];
    // 702 실제 detail — STALE { kind, snapshotHash }(종류가 바뀌었을 때만 괄호), STATE { reason, step? }
    expect(downloadFailOf(409, e('CONFLICT_STALE_REVISION', { kind: 'confirmed', snapshotHash: CONF.snapshotHash }), REVIEW)).toEqual({ text: 'REQ-2026-0011의 상태가 바뀌어(확정됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다', reload: true });
    expect(downloadFailOf(409, e('CONFLICT_STALE_REVISION', { kind: 'review', snapshotHash: REVIEW.snapshotHash }), REVIEW).text).toBe('REQ-2026-0011의 상태가 바뀌어 내려받지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(downloadFailOf(409, e('CONFLICT_STATE', { reason: 'ended', step: 'withdrawn' }), REVIEW).text).toBe('REQ-2026-0011의 상태가 바뀌어(회수됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(downloadFailOf(409, e('CONFLICT_STATE', { reason: 'ended' }), REVIEW).text).toBe('REQ-2026-0011의 상태가 바뀌어(반려 · 회수됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(downloadFailOf(409, e('CONFLICT_STALE_REVISION', { kind: 'ended', snapshotHash: null }), REVIEW).text).toBe('REQ-2026-0011의 상태가 바뀌어(반려 · 회수됨) 내려받지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(downloadFailOf(409, e('CONFLICT_STATE'), REVIEW).text).toBe('REQ-2026-0011의 상태가 바뀌어 내려받지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(downloadFailOf(409, e('CONFLICT_STALE_REVISION'), { ...CONF, docId: null })).toEqual({ text: 'v3 확정본이 바뀌어 내려받지 않았습니다 — 지금 상태로 다시 열었습니다', reload: true });
    const gb = downloadFailOf(409, { code: 'CONFLICT_GATE_BLOCKED', message: '내려받지 않았습니다. 출력 전 점검에 차단 항목이 있습니다. 고치세요' }, CONF);
    expect(gb).toEqual({ text: '내려받지 않았습니다. 출력 전 점검에 차단 항목이 있습니다. 고치세요', reload: true });
    expect(downloadFailOf(403, e('FORBIDDEN_STALE_PERMISSION'), CONF)).toEqual({ text: '내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다', reload: true });
    expect(downloadFailOf(403, e('FORBIDDEN'), CONF).text).toBe('내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다');
    expect(downloadFailOf(403, e('FORBIDDEN', { reason: 'snapshot' }), REVIEW).text).toBe('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다');
    const net = downloadFailOf(0, e('SERVER_INTERNAL'), CONF);
    expect(net.reload).toBe(false);
    expect(net.text.startsWith('내려받지 않았습니다. ')).toBe(true);
  });
});

describe('산출물(SC-38 최소분)', () => {
  it('[ST-R08][SC-38] 준수율 요약 — 미적용 규칙은 있을 때만 · rate null = 미산정', () => {
    const c = { basis: CONF, rate: 82, bad: 9, ex: 3, na: 2, req: 1, tot: 50, rule: 1, gone: 1, off: 2 };
    expect(complianceSummaryOf(c)).toBe('요약 · 준수율 82% (미준수 9, 예외 3, 신청 중 1, 비대상 2, 미적용 규칙 2개)');
    expect(complianceSummaryOf({ ...c, off: 0 })).toBe('요약 · 준수율 82% (미준수 9, 예외 3, 신청 중 1, 비대상 2)');
    expect(complianceSummaryOf({ ...c, rate: null, tot: 0 })).toBe('요약 · 준수율 미산정 (미준수 9, 예외 3, 신청 중 1, 비대상 2, 미적용 규칙 2개)');
  });
  it('[SC-38][ST-R08] 기준 버전 선택지 · 기준 쿼리 · DDL 화면 링크(BH-outputs-006) · 안내 · 만들기 이유', () => {
    const edit = { ver: 4, state: 'edit' as const, baseVer: 3, rev: 1, work: null };
    expect(verOptionsOf(edit, null)).toEqual([
      ['conf', 'v3 확정본 (공식)'],
      ['work', 'v4 작업본 — 미리보기(승인 전)'],
    ]);
    expect(verOptionsOf({ ...edit, baseVer: null }, null)).toEqual([['work', 'v4 작업본 — 미리보기(승인 전)']]);
    expect(verOptionsOf({ ...edit, state: 'review' }, null, { id: 'REQ-1', kind: 'review', ver: 4 }).at(-1)).toEqual(['snap:REQ-1', 'v4 제출 사본 — 검토용(결재 중)']);
    expect(exportBasisOf('conf', 3)).toEqual({ basis: 'confirmed', ver: 3 });
    expect(exportBasisOf('work', 3)).toEqual({ basis: 'work' });
    expect(exportBasisOf('snap:REQ-1', 3)).toEqual({ snap: 'REQ-1' });
    expect(ddlCardHref('a1', 'conf', 3)).toBe('/ddl?area=a1&ver=3');
    expect(ddlCardHref('a1', 'work', 3)).toBe('/ddl?area=a1&src=work');
    expect(ddlCardHref('a1', 'snap:REQ-1', 3)).toBe('/ddl?area=a1&snap=REQ-1');
    expect(noteOf('confirmed', 3, null)).toEqual({ tone: '', head: '', text: '공식 산출물은 확정본으로만 만듭니다.' });
    expect(noteOf('review', 3, 'REQ-1').tone).toBe('info');
    expect(noteOf('review', 3, 'REQ-1').text).toBe('결재 중인 제출 사본(REQ-1)입니다. 신청자와 결재 담당자만 보고 내려받을 수 있고, 모든 시트에 ‘검토용 — 승인 전’ 표시가 붙습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.');
    expect(noteOf('work', 3, null)).toEqual({ tone: 'warning', head: '미리보기 — 승인 전(비공식).', text: '작업본은 미리보기만 할 수 있습니다 — 공식 산출물은 승인된 확정본에서 만드세요.' });
    expect(noteOf('work', 0, null).text).toBe('이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다 — 확정 신청이 승인되면 만들 수 있습니다.');
    expect(goWhyOf('tbl', 'confirmed', 'ok')).toBe('');
    expect(goWhyOf('tbl', 'work', 'ok')).toBe('승인된 확정본만 내려받을 수 있습니다');
    expect(goWhyOf('tbl', 'confirmed', 'scope')).toBe('담당 시스템의 산출물만 내려받을 수 있습니다');
    expect(goWhyOf('tbl', 'confirmed', 'role')).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
    expect(goWhyOf('erd', 'confirmed', 'ok')).toBe('');
    expect(goWhyOf('cmp', 'confirmed', 'ok')).toBe('');
    expect(goWhyOf('sec', 'confirmed', 'ok', { roles: ['modeler'] })).toBe('개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다');
    expect(goWhyOf('sec', 'confirmed', 'ok', { roles: ['da'] })).toBe('');
    expect(goWhyOf('sec', 'work', 'scope', { roles: ['modeler'] })).toBe('승인된 확정본만 내려받을 수 있습니다');
    expect(goWhyOf('tbl', 'confirmed', 'ok', { pickN: 0 })).toBe('범위에 넣을 테이블을 고르세요 — 왼쪽 트리나 아래 목록에서');
    expect(goWhyOf('tbl', 'work', 'ok', { pickN: 0 })).toBe('승인된 확정본만 내려받을 수 있습니다');
    // TP3503-03: 선택한 테이블 상한(@neodb/domain EXPORT_PICK_MAX = 2,000) — 2,000은 통과, 2,001은 흐리게 + 이유
    expect(goWhyOf('tbl', 'confirmed', 'ok', { pickN: EXPORT_PICK_MAX })).toBe('');
    expect(goWhyOf('tbl', 'confirmed', 'ok', { pickN: EXPORT_PICK_MAX + 1 })).toBe(PICK_MAX_WHY);
    expect(PICK_MAX_WHY).toBe('선택한 테이블은 2,000개까지입니다 — 고른 테이블을 줄이거나 범위를 업무 영역 전체로 바꾸세요');
    expect(goWhyOf('tbl', 'confirmed', 'ok', { pickN: null })).toBe('');
  });
  it('[ST-R08] 최근 만든 산출물 행 — 일시 · 이름 · 기준 · 만든 사람', () => {
    expect(recentRowOf(exportItem({ id: uuidOf(1), at: '2026-12-08T09:05:00Z' }), '인사관리')).toEqual({ when: localWhen('2026-12-08T09:05:00Z'), what: '테이블 정의서', basis: '인사관리 · v3 확정본', by: '김모델' });
    expect(recentRowOf(exportItem({ id: uuidOf(3), byName: undefined }), '인사관리').by).toBe('tmodin');
    expect(recentRowOf(exportItem({ id: uuidOf(2), kind: 'ddl', basisKind: 'review', ver: 4 }), '인사관리')).toMatchObject({ what: 'DDL 스크립트 (검토용)', basis: '인사관리 · v4 제출 사본 — 검토용' });
  });
});

describe('702 오류 detail 좁히기(F-433)', () => {
  it('[F-433][BH-ddl-005] 403 FORBIDDEN detail.reason snapshot만 사본 열람 거절 · step은 반려 · 회수만', () => {
    expect(snapshotDenied(403, { code: 'FORBIDDEN', detail: { reason: 'snapshot' } })).toEqual({});
    expect(snapshotDenied(403, { code: 'FORBIDDEN', detail: { reason: 'snapshot', step: 'rejected' } })).toEqual({ step: 'rejected' });
    expect(snapshotDenied(403, { code: 'FORBIDDEN', detail: { reason: 'snapshot', step: 'done' } })).toEqual({});
    expect(snapshotDenied(403, { code: 'FORBIDDEN' })).toBeNull();
    expect(snapshotDenied(403, { code: 'FORBIDDEN_SCOPE', detail: { reason: 'snapshot' } })).toBeNull();
    expect(snapshotDenied(409, { code: 'FORBIDDEN', detail: { reason: 'snapshot' } })).toBeNull();
  });
  it('[F-433][BH-ddl-039] 409 CONFLICT_STATE { reason, step? } | { status } · CONFLICT_STALE_REVISION { kind, snapshotHash }', () => {
    expect(stateConflictOf({ code: 'CONFLICT_STATE', detail: { reason: 'ended', step: 'withdrawn' } })).toEqual({ reason: 'ended', step: 'withdrawn' });
    expect(stateConflictOf({ code: 'CONFLICT_STATE', detail: { reason: 'work' } })).toEqual({ reason: 'work' });
    expect(stateConflictOf({ code: 'CONFLICT_STATE', detail: { status: 'running' } })).toEqual({ status: 'running' });
    expect(stateConflictOf({ code: 'CONFLICT_STATE', detail: [1] })).toEqual({});
    expect(stateConflictOf({ code: 'CONFLICT_STALE_REVISION' })).toBeNull();
    expect(staleOf({ code: 'CONFLICT_STALE_REVISION', detail: { kind: 'confirmed', snapshotHash: CONF.snapshotHash } })).toEqual({ kind: 'confirmed', snapshotHash: CONF.snapshotHash });
    expect(staleOf({ code: 'CONFLICT_STALE_REVISION', detail: { kind: 'x', snapshotHash: null } })).toEqual({ snapshotHash: null });
    expect(staleOf({ code: 'CONFLICT_STATE' })).toBeNull();
  });
  it('[F-433][BH-ddl-023] 400 사유 요구의 detail.piiCount · 사유 창 안내', () => {
    expect(piiCountOf({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason', detail: { piiCount: 2 } })).toBe(2);
    expect(piiCountOf({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' })).toBeNull();
    expect(piiCountOf({ code: 'VALIDATION_REQUIRED_INPUT', detail: { piiCount: -1 } })).toBeNull();
    expect(reasonHintOf(2)).toBe('개인정보 컬럼 2개가 들어 있습니다 — 내려받기 기록과 함께 감사 로그에 남습니다');
    expect(reasonHintOf(null)).toBe('내려받기 기록과 함께 감사 로그에 남습니다');
    expect(reasonHintOf(0)).toBe('내려받기 기록과 함께 감사 로그에 남습니다');
  });
});

describe('기준 선택 이전 확정본 · 기본 영역(T-P2-G6F07)', () => {
  const sum = (ver: number, state: 'edit' | 'review' | 'confirmed', docId: string | null) => ({ ver, state, docId, baseVer: null, rev: 1, freeze: null, snapshot: null, work: null });
  it('[BH-ddl-027] 이전 확정본(문서를 볼 수 있는 계정) — 문서가 있으면 ‘v1 확정본 (공식) · <문서>’(snap:), 없으면 ver: · ‘결재 문서 기록 없음’(ddl.html 138)', () => {
    const edit = { ver: 4, state: 'edit' as const, baseVer: 3, rev: 1, work: null };
    const vers = [sum(1, 'confirmed', 'REQ-1'), sum(2, 'confirmed', null), sum(3, 'confirmed', 'REQ-3'), sum(4, 'edit', null)];
    expect(basisOptionsOf(CONF, edit, vers, () => true)).toEqual([
      ['conf', 'v3 확정본 (공식)'],
      ['ver:2', 'v2 확정본 (공식) · 결재 문서 기록 없음'],
      ['snap:REQ-1', 'v1 확정본 (공식) · REQ-1'],
      ['work', 'v4 작업본 — 미리보기(승인 전)'],
    ]);
    // 이전 확정본 사본을 열면 그 선택지가 선택(따로 덧붙이지 않음)
    const v1 = { ...CONF, ver: 1, docId: 'REQ-1' };
    expect(basisChoiceOf(v1, 3)).toBe('snap:REQ-1');
    expect(basisOptionsOf(v1, edit, vers, () => true).filter((o) => o[0] === 'snap:REQ-1')).toHaveLength(1);
    // 목록을 아직 모르면 예전 그대로
    expect(basisOptionsOf(CONF, edit, undefined)).toEqual([
      ['conf', 'v3 확정본 (공식)'],
      ['work', 'v4 작업본 — 미리보기(승인 전)'],
    ]);
  });
  it('[TPG6F07-04][BH-ddl-027] 결재 문서를 볼 수 없는 계정 — 이전 확정본은 번호 없이 ‘vN 확정본 (공식)’ · ver=, 같은 버전 항목은 1개', () => {
    const edit = { ver: 4, state: 'edit' as const, baseVer: 3, rev: 1, work: null };
    const vers = [sum(1, 'confirmed', 'REQ-1'), sum(2, 'confirmed', null), sum(3, 'confirmed', 'REQ-3'), sum(4, 'edit', null)];
    expect(basisOptionsOf(CONF, edit, vers, () => false)).toEqual([
      ['conf', 'v3 확정본 (공식)'],
      ['ver:2', 'v2 확정본 (공식) · 결재 문서 기록 없음'],
      ['ver:1', 'v1 확정본 (공식)'],
      ['work', 'v4 작업본 — 미리보기(승인 전)'],
    ]);
    // v1을 열었을 때 DDL 응답이 번호를 안 줬으면(볼 수 없음) ver:1 하나, 줬으면(볼 수 있음) 그 번호로 하나
    const v1Hidden = { ...CONF, ver: 1, docId: null };
    expect(basisChoiceOf(v1Hidden, 3)).toBe('ver:1');
    expect(basisOptionsOf(v1Hidden, edit, vers, () => false).filter((o) => /v1 /.test(o[1]))).toEqual([['ver:1', 'v1 확정본 (공식)']]);
    expect(basisOptionsOf(v1Hidden, edit, vers, () => true).filter((o) => /v1 /.test(o[1]))).toEqual([['ver:1', 'v1 확정본 (공식)']]);
    const v1Seen = { ...CONF, ver: 1, docId: 'REQ-1' };
    expect(basisOptionsOf(v1Seen, edit, vers, () => false).filter((o) => /v1 /.test(o[1]))).toEqual([['snap:REQ-1', 'v1 확정본 (공식) · REQ-1']]);
    expect(ddlHref('a1', 'ver:1')).toBe('/ddl?area=a1&ver=1');
  });
  it('[TPG6F07-05][MS-ddl-1] 주소에 system이 있으면 그 시스템 안에서만 기본 영역 — 없으면 null(다른 시스템으로 가지 않음)', () => {
    const a = (id: string) => ({ id, off: false });
    const list = [{ code: 'A', areas: [a('a1')] }, { code: 'B', areas: [a('b1')] }];
    expect(defaultAreaOf(list, () => true, 'B')).toBe('b1');
    expect(defaultAreaOf([{ code: 'A', areas: [a('a1')] }, { code: 'B', areas: [] }], () => true, 'B')).toBeNull();
    expect(defaultAreaOf(list, () => true, 'Z')).toBeNull();
    expect(defaultAreaOf(list, () => true)).toBe('a1');
  });
  it('[MS-ddl-1][R-18] 주소에 area가 없으면 기본 영역 = 편집할 수 있는 첫 영역, 없으면 볼 수 있는 첫 영역(app.js defArea 261)', () => {
    const a = (id: string, off = false) => ({ id, off });
    expect(defaultAreaOf([{ code: 'RQ', areas: [a('r1')] }, { code: 'ERP', areas: [a('e1', true), a('e2')] }], (c) => c === 'ERP')).toBe('e2');
    expect(defaultAreaOf([{ code: 'RQ', areas: [a('r1', true), a('r2')] }], () => false)).toBe('r2');
    expect(defaultAreaOf([{ code: 'RQ', areas: [] }], () => true)).toBeNull();
  });
});
