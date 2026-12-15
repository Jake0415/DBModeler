// T-P5-006 — 홈 집계(homeGetSummary)로 채우는 행: 재검사 실패(BH-home-012) · 연결 신청 대기(021) · 업무 영역 ‘{번호} 완료 후 확정’(026) · 막힘 사유(040)
import { describe, expect, it } from 'vitest';
import type { Area, HomeSummary } from '@neodb/api-client';
import { todoRows } from '../src/pages/home/todo';
import { COMP_PAR, mapLimit } from '../src/pages/home/useHome';
import { areaRow, blockItems, recentStartPath } from '../src/pages/home/sections';

const T = '2026-12-03';

describe('todoRows — 집계 행', () => {
  it('[BH-home-012] DA — 재검사 실패 이력 진행 중 문서가 있으면 ‘재검사 실패 · 신청자 보완’ N건 · 실패 · 첫 문서 링크(목업 home.html 102줄 w 95), 0건이면 줄 없음', () => {
    const rows = todoRows({ today: T, roles: ['da'], until: null, recheckFail: { n: 2, first: 'D-2026-0007' } });
    expect(rows).toEqual([{ w: 95, t: '재검사 실패 · 신청자 보완', n: 2, old: null, st: { tone: 'err', text: '실패' }, go: ['D-2026-0007', '/approvals?doc=D-2026-0007'] }]);
    expect(todoRows({ today: T, roles: ['da'], until: null, recheckFail: { n: 0, first: null } })).toEqual([]);
    // DA가 아니면(집계가 null — 서버도 DA만 준다) 줄 없음
    expect(todoRows({ today: T, roles: ['modeler'], until: null, recheckFail: { n: 3, first: 'D-1' } })).toEqual([]);
  });

  it('[BH-home-012] 볼 수 있는 첫 문서가 없으면 바로 가기는 결재함', () => {
    expect(todoRows({ today: T, roles: ['da'], until: null, recheckFail: { n: 1, first: null } })[0]!.go).toEqual(['결재함', '/approvals?box=all']);
  });

  it('[BH-home-021] 모델러 — 작업 중 영역의 끝나지 않은 연결 신청 → ‘확정 전 완료할 연결 신청’ N건 · 첫 신청 번호 링크(목업 119줄 w 70), 0건이면 줄 없음', () => {
    const rows = todoRows({ today: T, roles: ['modeler'], until: null, linkPending: { n: 3, first: 'D-2026-0011' } });
    expect(rows).toEqual([{ w: 70, t: '확정 전 완료할 연결 신청', n: 3, old: null, go: ['D-2026-0011', '/approvals?doc=D-2026-0011'] }]);
    expect(todoRows({ today: T, roles: ['modeler'], until: null, linkPending: { n: 0, first: null } })).toEqual([]);
    expect(todoRows({ today: T, roles: ['da'], until: null, linkPending: { n: 1, first: 'D-1' } })).toEqual([]);
  });

  it('[BH-home-012][BH-home-021] 급한 순서 — 재검사 실패(95)는 보완 필요(85) 위, 연결 신청(70)은 아래', () => {
    const rows = todoRows({
      today: T,
      roles: ['da', 'modeler'],
      until: null,
      mine: [],
      recheckFail: { n: 1, first: 'D-9' },
      linkPending: { n: 1, first: 'D-8' },
    });
    expect(rows.map((r) => r.t)).toEqual(['재검사 실패 · 신청자 보완', '보완 필요 · 내 신청', '확정 전 완료할 연결 신청']);
  });
});

const area = (o: Partial<Area> = {}): Area =>
  ({
    id: 'a1',
    name: '영역1',
    systemCode: 'ERP',
    off: false,
    tables: 3,
    bad: 0,
    version: { ver: 1, state: 'edit' },
    ...o,
  }) as Area;

describe('areaRow — 연결 신청 대기(BH-home-026)', () => {
  it('[BH-home-026] 미준수 0 · 엔터티 있음 · 연결 신청 진행 중 → ‘{번호} 완료 후 확정’(확정 신청 대신, 목업 146줄)', () => {
    const r = areaRow({ area: area(), sys: { name: 'ERP', dbms: 'PostgreSQL 16' }, comp: { tot: 4, bad: 0, rate: 100 }, canEdit: true, linkWait: ['D-1', 'D-2'] }, null, T);
    expect(r.next).toEqual({ k: 'wait', text: 'D-1, D-2 완료 후 확정' });
  });

  it('[BH-home-026] 볼 수 없는 신청만 있으면(빈 번호 목록) 번호 없이 ‘연결 신청 완료 후 확정’ — 확정 신청으로 떨어지지 않는다', () => {
    const r = areaRow({ area: area(), sys: { name: 'ERP', dbms: 'PostgreSQL' }, comp: { tot: 4, bad: 0, rate: 100 }, canEdit: true, linkWait: [] }, null, T);
    expect(r.next).toEqual({ k: 'wait', text: '연결 신청 완료 후 확정' });
  });

  it('[BH-home-026] 미준수 · 빈 영역 · 확정 분기가 연결 신청보다 먼저(목업 순서), 집계가 없으면 확정 신청', () => {
    const base = { sys: { name: 'ERP', dbms: 'PostgreSQL' }, canEdit: true, linkWait: ['D-1'] };
    expect(areaRow({ ...base, area: area(), comp: { tot: 4, bad: 1, rate: 75 } }, null, T).next).toEqual({ k: 'std' });
    expect(areaRow({ ...base, area: area({ tables: 0 }), comp: null }, null, T).next).toEqual({ k: 'empty', edit: true });
    expect(areaRow({ ...base, area: area({ version: { ver: 2, state: 'confirmed' } } as Partial<Area>), comp: null }, null, T).next).toEqual({ k: 'next' });
    expect(areaRow({ area: area(), sys: base.sys, canEdit: true, comp: { tot: 4, bad: 0, rate: 100 } }, null, T).next).toEqual({ k: 'confirm' });
  });
});

describe('F-1471 SSO 시작 화면 ‘최근 업무 영역’', () => {
  it('[F-1471] SSO로 돌아온 /?start=recent — 사람을 안 뒤 그 사람이 마지막에 연 영역(/model?area=…), 없으면 /model', () => {
    expect(recentStartPath('?start=recent', 'a9')).toBe('/model?area=a9');
    expect(recentStartPath('?start=recent', '')).toBe('/model');
    expect(recentStartPath('', 'a9')).toBeNull();
    expect(recentStartPath('?start=home', 'a9')).toBeNull();
  });
});

describe('mapLimit — 준수율 동시 요청 제한(F-1525)', () => {
  it('[F-1525] 동시에 COMP_PAR(4)개까지만 돌고 모두 한 번씩 처리한다', async () => {
    let live = 0;
    let peak = 0;
    const done: number[] = [];
    await mapLimit(
      Array.from({ length: 11 }, (_, i) => i),
      COMP_PAR,
      async (x) => {
        live++;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 2));
        done.push(x);
        live--;
      },
    );
    expect(COMP_PAR).toBe(4);
    expect(peak).toBe(4);
    expect(done.sort((a, b) => a - b)).toEqual(Array.from({ length: 11 }, (_, i) => i));
    await mapLimit([], COMP_PAR, async () => {});
  });
});

type Blocks = NonNullable<HomeSummary['blocks']>;

describe('blockItems — 막힘 사유(BH-home-040)', () => {
  const blocks: Blocks = [
    { kind: '반려 사유', n: 1, texts: [{ text: "도메인 '금액' 길이 부족", docs: ['D-1'], more: 0 }] },
    {
      kind: '사전 신청 검사 문제',
      n: 5,
      texts: [
        { text: '용어 A 금칙어', docs: ['D-2', 'D-3', 'D-4'], more: 1 },
        { text: '용어 B 금칙어', docs: ['D-6'], more: 0 },
      ],
    },
  ];

  it('[BH-home-040] 문서 수 순 상위 5 — 글이 하나면 실제 문구 + N건 + 문서 링크(최대 3), 여럿이면 유형 + 하위 목록(글 · 문서) · 넘치면 ‘외 N건 — 결재함에서 보기’', () => {
    const items = blockItems(blocks);
    expect(items).toEqual([
      {
        head: '사전 신청 검사 문제',
        n: 5,
        docs: [],
        sub: [
          { text: '용어 A 금칙어', doc: 'D-2' },
          { text: '용어 A 금칙어', doc: 'D-3' },
          { text: '용어 A 금칙어', doc: 'D-4' },
        ],
        more: 2,
      },
      { head: "도메인 '금액' 길이 부족", n: 1, docs: ['D-1'], sub: [], more: 0 },
    ]);
  });

  it('[BH-home-040] 6개 이상이면 상위 5개만 · 빈 목록은 빈 배열', () => {
    const many: Blocks = Array.from({ length: 7 }, (_, i) => ({ kind: `유형${i}`, n: i + 1, texts: [{ text: `글${i}`, docs: [`D-${i}`], more: 0 }] }));
    expect(blockItems(many).map((b) => b.n)).toEqual([7, 6, 5, 4, 3]);
    expect(blockItems([])).toEqual([]);
  });
});
