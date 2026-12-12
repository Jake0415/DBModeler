// @vitest-environment jsdom
// T-P4-005 산출물 남은 화면 — 화면 시험(가짜 서버 outputsServer.ts):
// 양식 · 표지(BH-outputs-019 — 목업 72 ~ 73줄 · 209줄 토스트), 미리보기 자료(BH-outputs-014 · F-1302 — 목업 compute 173 ~ 178줄),
// 회수된 제출 사본의 미리보기 머리 · 안내(F-1268), 고를 버전 없음(F-1270), 기호 칸 글자 그대로(BH-outputs-032 · F-1276).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { CONF, ENDED, MODEL_OK, fakeOutputs, hash64, installFetch, sentOf, type FakeOutputs } from './outputsServer';
import { meOf } from './fixtures';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const EXPORTS = '/api/v1/areas/a1/exports';
const prevText = () => $('#o-prev').textContent ?? '';
const prevRows = () => [...document.querySelectorAll('#o-prev tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? ''));
const card = (k: string) => $(`#cards .ocard[data-k="${k}"]`);

beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open(path: string, setup?: (f: FakeOutputs) => void, ready = '#o-ver option') {
  const f = fakeOutputs(meOf('tmodin'));
  setup?.(f);
  installFetch(f);
  renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector(ready)).not.toBeNull());
  return f;
}

/** 사본 본문 — 버전마다(엔터티 · 관계 · 표준 상태 s). 버전 목록은 확정본 v2 · v3(각자 사본 해시) */
const V2_HASH = hash64('22cc0303');
type Body = { entities: unknown[]; relations: unknown[] };
function withSnapshots(f: FakeOutputs, bodies: Record<number, Body>) {
  const base = f.responder;
  f.responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    const m = /^\/api\/v1\/areas\/a1\/versions\/([0-9]+)\/snapshot$/.exec(u.pathname);
    if (u.pathname === '/api/v1/areas/a1/versions' && (init.method ?? 'GET') === 'GET') {
      f.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
      const row = (ver: number, state: string, docId: string, hash: string) => ({ ver, state, docId, docVisible: true, baseVer: null, freeze: null, rev: 1, snapshot: { areaId: 'a1', at: '2026-12-01T00:00:00.000Z', baseHash: null, hash, ver }, work: null });
      return { status: 200, body: { items: [{ ver: 4, state: 'edit', docId: null, docVisible: true, baseVer: 3, freeze: null, rev: 1, snapshot: null, work: null }, row(3, 'confirmed', 'AP-2026-0012', CONF.snapshotHash!), row(2, 'confirmed', 'AP-2026-0005', V2_HASH)] } };
    }
    if (m && bodies[Number(m[1])]) {
      f.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
      const ver = Number(m[1]);
      return { status: 200, body: { body: { schemaVer: 1, views: [], memos: [], ...bodies[ver] }, docId: null, kind: 'confirmed', meta: { areaId: 'a1', at: '2026-12-01T00:00:00.000Z', baseHash: null, hash: ver === 3 ? CONF.snapshotHash : V2_HASH, ver } } };
    }
    return base(url, init);
  };
}
const A = (o: Record<string, unknown>) => ({ phys: '', type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const E = (o: Record<string, unknown>) => ({ phys: '', desc: '', ref: null, imp: null, attrs: [], ...o });
const V3: Body = {
  entities: [
    E({ id: 'e1', name: '사원', phys: 'EMP', attrs: [A({ id: 'a11', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 10, pk: true, nn: true, dom: '번호N10', s: 'ok' }), A({ id: 'a12', name: '등록일시', phys: 'REG_DT', type: 'T', dom: '일시T', s: 'ok' })] }),
    E({ id: 'e2', name: '부서', phys: 'DEPT', attrs: [A({ id: 'a21', name: '등록일시', phys: 'REG_DT', type: 'T', dom: '일시T', s: 'ok' }), A({ id: 'a22', name: '비고', phys: '', type: null })] }),
  ],
  relations: [{ id: 'r1', from: 'e1', to: 'e2', kind: 'mn', name: '', card: '', opt: '', onDelete: 'none', imp: null, fk: [] }],
};
const V2: Body = { entities: [E({ id: 'e1', name: '사원', phys: 'EMP', attrs: [A({ id: 'a11', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 8, pk: true, nn: true })] })], relations: [] };

describe('[BH-outputs-019] 양식 · 표지 — 고른 값이 만들기 요청과 결과 토스트에', () => {
  it('[BH-outputs-019] 기본은 기관 양식 · 표지 켬 — 본문에 칸 없이 보내고 결과 토스트 ‘ · 기관 양식 · 표지 포함’', async () => {
    const f = await open('/outputs?area=a1');
    expect($<HTMLSelectElement>('#o-tpl').value).toBe('org');
    expect($<HTMLSelectElement>('#o-tpl').selectedOptions[0]!.text).toBe('기관 양식 (KDA 산출물 양식 v2)');
    expect($<HTMLInputElement>('#o-cover').checked).toBe(true);
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('인사관리_테이블 정의서_v3.xlsx을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기관 양식 · 표지 포함')).toBeTruthy();
    const body = sentOf(f, 'POST', EXPORTS)[0]!.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('template');
    expect(body).not.toHaveProperty('cover');
  });

  it('[BH-outputs-019] 기본 양식 · 표지 끔 — 본문 template basic · cover false, 결과 토스트 ‘ · 기본 양식’(표지 포함 없음)', async () => {
    const f = await open('/outputs?area=a1');
    fireEvent.change($('#o-tpl'), { target: { value: 'basic' } });
    fireEvent.click($('#o-cover'));
    expect($<HTMLInputElement>('#o-cover').checked).toBe(false);
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('인사관리_테이블 정의서_v3.xlsx을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기본 양식')).toBeTruthy();
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).toMatchObject({ kind: 'table_def', template: 'basic', cover: false });
  });

  it('[BH-outputs-019] 서버가 만든 행에 남긴 options(template · cover)가 토스트에 먼저 반영된다', async () => {
    await open('/outputs?area=a1', (g) => {
      const base = g.responder;
      g.responder = async (url, init) => {
        const r = await base(url, init);
        const u = new URL(url, 'http://x');
        // 만든 행(exportsGet)이 서버 기본값을 남김 — 화면이 보낸 값과 다르게 두어 어느 쪽을 읽는지 확인
        if (/^\/api\/v1\/exports\/[^/]+$/.test(u.pathname) && r && typeof r === 'object' && 'status' in r && r.status === 200) return { ...r, body: { ...(r.body as object), options: { template: 'basic', cover: true } } };
        return r;
      };
    });
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click($('#o-go'));
    expect(await screen.findByText(/을\(를\) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기본 양식 · 표지 포함$/)).toBeTruthy();
  });
});

describe('[BH-outputs-014] 미리보기 자료 — 고른 기준의 사본에서(용어 · 검토 · 변경 이력)', () => {
  it('[BH-outputs-014] 용어 사용 현황 — 표준 용어별 ‘물리명 · 도메인 · 사용 위치 수’(많이 쓴 순), 머리 ‘표준 용어 N’', async () => {
    await open('/outputs?area=a1&k=term', (g) => withSnapshots(g, { 3: V3, 2: V2 }));
    await waitFor(() => expect(prevText()).toContain('용어 사용 현황 · v3 확정본 · 표준 용어 2'));
    expect([...document.querySelectorAll('#o-prev thead th')].map((t) => t.textContent)).toEqual(['용어', '물리명', '도메인', '사용 위치 수']);
    expect(prevRows()).toEqual([
      ['등록일시', 'REG_DT', '일시T', '2'],
      ['사원번호', 'EMP_NO', '번호N10', '1'],
    ]);
  });

  it('[BH-outputs-014] 모델 검토 결과 — M:N 미해소 · 타입 미정, 머리 ‘확인 필요 N’', async () => {
    await open('/outputs?area=a1&k=rev', (g) => withSnapshots(g, { 3: V3, 2: V2 }));
    await waitFor(() => expect(prevText()).toContain('모델 검토 결과 · v3 확정본 · 확인 필요 3'));
    expect(prevRows()).toEqual([
      ['관계', '사원 ↔ 부서', 'M:N 미해소'],
      ['식별자', '부서', '식별자 없음'],
      ['물리 정보', '부서.비고', '타입 미정'],
    ]);
  });

  it('[BH-outputs-014] 변경 이력 — 직전 확정본(v2) 사본을 그 해시로 읽어 ‘구분 · 대상 · 이전 → 이후’', async () => {
    const f = await open('/outputs?area=a1&k=chg', (g) => withSnapshots(g, { 3: V3, 2: V2 }));
    await waitFor(() => expect(prevText()).toContain('변경 이력 · v3 확정본 · 직전 확정본 대비 5건'));
    expect(prevRows()).toEqual([
      ['변경', '사원.사원번호', '타입 N(8) → N(10)'],
      ['변경', '사원.사원번호', '도메인 — → 번호N10'],
      ['추가', '사원.등록일시', '속성 추가'],
      ['추가', '부서', '엔터티 추가'],
      ['추가', '사원 → 부서', '관계 추가'],
    ]);
    expect(sentOf(f, 'GET', '/api/v1/areas/a1/versions/2/snapshot').some((s) => new URL(s.url, 'http://x').searchParams.get('hash') === V2_HASH)).toBe(true);
  });

  it('[BH-outputs-014] 이전 확정본이 없으면 ‘비교할 이전 확정본 없음’ · 검토할 것이 없으면 ‘확인할 항목 없음’', async () => {
    await open('/outputs?area=a1&k=chg', (g) => {
      withSnapshots(g, { 3: { entities: [V2.entities[0]!], relations: [] } });
      const base = g.responder;
      // 버전 목록에 v3 확정본만
      g.responder = async (url, init) => {
        const r = await base(url, init);
        if (new URL(url, 'http://x').pathname === '/api/v1/areas/a1/versions' && r && typeof r === 'object' && 'body' in r) return { ...r, body: { items: (r.body as { items: Array<{ ver: number }> }).items.filter((x) => x.ver !== 2) } };
        return r;
      };
    });
    await waitFor(() => expect(prevText()).toContain('변경 이력 · v3 확정본 · 비교할 이전 확정본 없음'));
    expect(prevRows()).toEqual([['이 산출물에 실을 항목이 없습니다']]);
    fireEvent.click(card('rev'));
    await waitFor(() => expect(prevText()).toContain('모델 검토 결과 · v3 확정본 · 확인할 항목 없음'));
  });

  it('[BH-outputs-014] 사본을 못 읽으면 [다시 시도] — 다시 읽으면 보인다', async () => {
    const f = await open('/outputs?area=a1&k=term', (g) => {
      g.queue.snapshot = [{ status: 500, body: { code: 'INTERNAL', message: 'x' } }];
    });
    await waitFor(() => expect(prevText()).toContain('컬럼을 불러오지 못했습니다'));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(prevText()).toContain('용어 사용 현황 · v3 확정본 · 표준 용어'));
    expect(sentOf(f, 'GET', '/api/v1/areas/a1/versions/3/snapshot').length).toBeGreaterThanOrEqual(2);
  });
});

describe('[F-1268] 회수된 제출 사본을 고른 채 — 미리보기 머리 · 안내가 그 사본 상태', () => {
  it('[F-1268][BH-outputs-031] 회수된 제출 사본 주소 — 머리 ‘v4 제출 사본 · 문서 (회수됨)’, 안내 ‘회수됨 제출 사본(문서) — 공식 산출물이 아닙니다’(작업본 아님)', async () => {
    await open(`/outputs?area=a1&snap=${ENDED.docId}`, (g) => {
      g.copies[`snap:${ENDED.docId}`] = { basis: ENDED, model: MODEL_OK };
    });
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe(`snap:${ENDED.docId}`));
    await waitFor(() => expect(prevText()).toContain(`테이블 정의서 · v4 제출 사본 · ${ENDED.docId} (회수됨)`));
    expect(prevText()).not.toContain('작업본');
    expect($('#o-note').textContent).toBe(`회수됨 제출 사본(${ENDED.docId}) — 공식 산출물이 아닙니다. 미리보기만 할 수 있습니다.`);
    expect($('#o-note').className).toContain('warning');
    expect($('#o-go').getAttribute('aria-disabled')).toBe('true');
    expect($('#o-go').getAttribute('title')).toBe('반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만');
  });
});

describe('[F-1270] 고를 기준 버전이 없음 — 읽지 않고, 불러오는 중으로 남지 않는다', () => {
  const hidden = (g: FakeOutputs) => {
    g.area = { ...g.area, version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } };
  };
  it('[F-1270][BH-outputs-020] 선택지 없음 — 미리보기 머리 ‘v1 결재 중 · 열람 제한’ · 빈 표, 범위 목록 · 준수율이 ‘불러오는 중’에 머물지 않음', async () => {
    const f = await open('/outputs?area=a1', hidden, '#o-note');
    await waitFor(() => expect($('#o-note').textContent).toContain('v1 결재 중 · 열람 제한.'));
    expect($<HTMLSelectElement>('#o-ver').options).toHaveLength(0);
    expect(prevText()).toContain('테이블 정의서 · v1 결재 중 · 열람 제한 · 테이블 없음');
    expect(prevText()).not.toContain('작업본');
    expect(prevRows()).toEqual([['이 산출물에 실을 항목이 없습니다']]);
    fireEvent.click(card('cmp'));
    expect(prevText()).toContain('표준 준수검사 결과 · v1 결재 중 · 열람 제한');
    expect(prevText()).not.toContain('불러오는 중');
    fireEvent.click(card('erd'));
    expect(prevText()).not.toContain('작업 중 배치');
    fireEvent.change($('#o-scope'), { target: { value: 'pick' } });
    expect($('#o-pick').textContent).toContain('이 버전에는 테이블이 없습니다');
    expect($('#o-pick').textContent).not.toContain('불러오는 중');
    // 기준이 없으니 준수율 · 사본은 읽지 않는다
    expect(sentOf(f, 'GET', '/api/v1/areas/a1/compliance')).toHaveLength(0);
    expect(f.sent.filter((s) => /\/snapshot/.test(s.url))).toHaveLength(0);
  });
});

describe('[BH-outputs-032] 기호가 든 논리명 · 물리명 · 기본값 — 미리보기에 글자 그대로', () => {
  it('[BH-outputs-032] 테이블 정의서 시트의 논리명 · 물리명 · 기본값 · 정의 칸 — 마크업으로 해석하지 않음', async () => {
    const sym = { entities: [E({ id: 'e1', name: '사원<b>', phys: 'EMP', attrs: [A({ id: 'a11', name: '<i>번호</i>', phys: 'NO&"X\'', type: 'N', len: 4, pk: true, defaultValue: "'<0>'", desc: '<script>x</script>' })] })], relations: [] };
    await open('/outputs?area=a1', (g) => {
      // 준수율의 테이블 목록(트리 · 시트 머리)도 같은 이름 — 가짜 서버는 확정본 모델에서 목록을 만든다
      g.copies.conf = { basis: CONF, model: { entities: [{ id: 'e1', name: '사원<b>', phys: 'EMP', desc: '', attrs: [{ id: 'a11', name: '<i>번호</i>', phys: 'NO&"X\'', type: 'N', len: 4, scale: null, pk: true, nn: true, desc: '' }] }], relations: [] } };
      withSnapshots(g, { 3: sym });
    });
    await waitFor(() => expect(prevRows()[0]?.[1]).toBe('<i>번호</i>'));
    expect(prevText()).toContain('시트 1/1 · EMP 사원<b>');
    const row = prevRows()[0]!;
    expect(row[0]).toBe('NO&"X\'');
    expect(row[5]).toBe("'<0>'");
    expect(row[7]).toBe('<script>x</script>');
    expect($('#o-prev').querySelector('i, b, script')).toBeNull();
  });
});

