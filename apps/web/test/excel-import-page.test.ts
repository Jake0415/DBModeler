// @vitest-environment jsdom
// 사전 엑셀 일괄 화면(SC-13, /excel-import) 1 ~ 4단계 — 방식 · 종류 → 올리기 → 열 매핑 → 검증·비교(진행률) → 결과 자리(분류 건수 · 표).
// 가짜 서버(dictBatchServer.ts — 계약 조각 dict-batch.openapi.json 모양)로 응답만 정한다. 기준: docs/ux/mockups/excel-import.html · docs/ux/07-dict-excel-roundtrip.md.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { batchOf, fakeBatches, sentTo, type FakeBatches } from './dictBatchServer';

function setup(meId = 'tmod', path = '/excel-import', prep?: (f: FakeBatches) => void, strict = false) {
  const f = fakeBatches(meOf(meId));
  f.readSteps = 1;
  prep?.(f);
  const r = renderApp(path, f.responder, undefined, undefined, { strict });
  return { f, r };
}

const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const stepNow = () => $('#steps [aria-current="step"]')?.textContent ?? '';
const onStep = () => $('.stepview.on')?.getAttribute('data-step');
const next = () => fireEvent.click($('#next')!);
const toasts = () => $('#toasts')?.textContent ?? '';
const xlsx = (name = '요구사항관리_용어_2차.xlsx', size = 38 * 1024) => {
  const f = new File(['x'], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
async function pick(f: File) {
  const input = await findEl<HTMLInputElement>('#file-in');
  Object.defineProperty(input, 'files', { value: [f], configurable: true });
  fireEvent.change(input);
}
/** 파일 끌어 놓기(dataTransfer.types에 Files) */
function dropOn(el: Element, files: File[]) {
  const dataTransfer = { files, types: ['Files'], dropEffect: 'none' };
  fireEvent.dragEnter(el, { dataTransfer });
  fireEvent.dragOver(el, { dataTransfer });
  fireEvent.drop(el, { dataTransfer });
}
/** 1 → 2 → 파일 → 3(열 매핑)까지 */
async function toMapping(f = xlsx()) {
  await findEl('#next');
  next();
  await pick(f);
  await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
  next();
  await waitFor(() => expect(onStep()).toBe('3'));
  await findEl('#map-body tr');
}
/** 3 → 4 → 5(검증 완료)까지 */
async function toResult() {
  await toMapping();
  next();
  await waitFor(() => expect(onStep()).toBe('5'));
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('틀 · 단계 막대', () => {
  it('[SC-13][BH-excel-import-140][BH-excel-import-001] 제목 · 탭 제목 ‘사전 엑셀 일괄’ · 6단계 · 지금 단계 aria-current · 머리 배지', async () => {
    setup();
    await findEl('#steps');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('사전 엑셀 일괄');
    await waitFor(() => expect(document.title).toBe('사전 엑셀 일괄 · NeoDB'));
    expect([...document.querySelectorAll('#steps .step')].map((s) => s.textContent)).toEqual(['1방식·종류', '2업로드', '3열 매핑', '4검증·비교', '5결과 검토·보정', '6신청']);
    expect(stepNow()).toBe('1방식·종류');
    expect($('#crumb')!.textContent).toBe('기관 사전 · 표준용어');
  });

  it('[BH-excel-import-001][BH-excel-import-002] 지난 단계는 체크 · 돌아가기 단추(제목에 포커스), 검증 중에는 돌아가기 없음', async () => {
    const { f } = setup();
    f.readSteps = 3;
    await toMapping();
    const done = [...document.querySelectorAll('#steps .step.done')];
    expect(done.length).toBe(2);
    expect(done.every((d) => d.querySelector('svg'))).toBe(true);
    expect(document.querySelectorAll('#steps button[data-goto]').length).toBe(2);
    next();
    await waitFor(() => expect(onStep()).toBe('4'));
    expect(document.querySelectorAll('#steps button[data-goto]').length).toBe(0);
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    // 5단계: 1 · 2 · 3은 돌아가기, 4(검증·비교)는 없음
    expect([...document.querySelectorAll('#steps button[data-goto]')].map((b) => b.getAttribute('data-goto'))).toEqual(['1', '2', '3']);
    fireEvent.click($('#steps button[data-goto="3"]')!);
    await waitFor(() => expect(onStep()).toBe('3'));
    expect(document.activeElement?.textContent).toBe('열 매핑 확인');
  });

  it('[BH-excel-import-019] 1단계 [파일 올리기] = 2단계 · 1단계에서 [이전] 흐리게', async () => {
    setup();
    await findEl('#next');
    expect($<HTMLButtonElement>('#prev')!.disabled).toBe(true);
    expect($('#next')!.textContent).toBe('파일 올리기');
    next();
    await waitFor(() => expect(stepNow()).toBe('2업로드'));
    expect($<HTMLButtonElement>('#prev')!.disabled).toBe(false);
    fireEvent.click($('#prev')!);
    await waitFor(() => expect(stepNow()).toBe('1방식·종류'));
  });
});

describe('1단계 — 방식 · 종류', () => {
  it('[BH-excel-import-006][BH-excel-import-007] 종류 단추 aria-pressed · 설명 · 추가 검사 안내 · 머리 배지가 그 종류로', async () => {
    setup();
    const kinds = await findEl('#kinds');
    expect(kinds.querySelector('[aria-pressed="true"]')!.textContent).toBe('표준용어');
    expect($('#kind-desc')!.textContent).toBe('용어명·도메인·설명 (약어는 계산)');
    expect($('#kind-note')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '표준단어' }));
    await waitFor(() => expect(kinds.querySelector('[aria-pressed="true"]')!.textContent).toBe('표준단어'));
    expect($('#kind-desc')!.textContent).toBe('단어명·약어·영문명·형식단어·동의어·금칙어');
    expect($('#kind-note')!.textContent).toBe('단어 양식은 영문약어명 중복(W-DUPABBR)·비슷한 약어(W-SIMABBR, 경고)·약어 길이(W-ABBRLEN)를 추가로 검사합니다.');
    expect($('#crumb')!.textContent).toBe('기관 사전 · 표준단어');
    fireEvent.click(screen.getByRole('button', { name: '코드값' }));
    await waitFor(() => expect($('#kind-note')!.textContent).toContain('코드값은 코드 그룹별로 한 결재 항목이 됩니다'));
    fireEvent.click(screen.getByRole('button', { name: '표준도메인' }));
    await waitFor(() => expect($('#kind-note')!.textContent).toContain('데이터 타입(D-BADTYPE: N·C·V·D·T)'));
  });

  it('[BH-excel-import-010] ?kind=코드 로 열면 코드값이 고른 채', async () => {
    setup('tmod', '/excel-import?kind=코드');
    const kinds = await findEl('#kinds');
    expect(kinds.querySelector('[aria-pressed="true"]')!.textContent).toBe('코드값');
    expect($('#crumb')!.textContent).toBe('기관 사전 · 코드값');
  });

  it('[BH-excel-import-003][BH-excel-import-004] 방식 카드 — 기본 왕복(편집용 파일) · 새 항목 등록 · ?mode=init 이면 초기 적재 배너', async () => {
    setup();
    const cards = await waitFor(() => {
      const c = document.querySelectorAll<HTMLElement>('.modecard');
      if (c.length !== 2) throw new Error('카드');
      return c;
    });
    expect(cards[0]!.className).toContain('on');
    expect(cards[0]!.querySelector('input')!.checked).toBe(true);
    fireEvent.click(cards[1]!);
    await waitFor(() => expect(cards[1]!.className).toContain('on'));
    expect(cards[1]!.querySelector('input')!.checked).toBe(true);
    cleanup();
    setup('tmod', '/excel-import?mode=init');
    await findEl('#next');
    expect(document.querySelectorAll('.modecard')[1]!.className).toContain('on');
    next();
    await pick(xlsx());
    await waitFor(() => expect($('#bl-t')!.textContent).toBe('초기 적재 — 기준본 없이 새 항목만 등록합니다. 빠짐·충돌 판정은 하지 않습니다.'));
  });

  it('[BH-excel-import-008] 파일을 고른 뒤 종류를 바꾸면 고른 파일이 풀리고 토스트', async () => {
    setup();
    await findEl('#next');
    next();
    await pick(xlsx());
    await findEl('#filecard');
    fireEvent.click($('#steps button[data-goto="1"]')!);
    fireEvent.click(await waitFor(() => screen.getByRole('button', { name: '코드값' })));
    await waitFor(() => expect(toasts()).toContain('종류를 코드값으로 바꿨습니다 — 그 양식 파일을 다시 선택하세요'));
    next();
    await waitFor(() => expect(stepNow()).toBe('2업로드'));
    expect($('#filecard')).toBeNull();
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(true);
  });

  it('[BH-excel-import-011][BH-excel-import-020] 띠 · 상자 클릭 · Enter · [파일 선택] = 파일 선택 창(XLSX · XLS · CSV만)', async () => {
    setup();
    const input = await findEl<HTMLInputElement>('#file-in');
    expect(input.getAttribute('accept')).toBe('.xlsx,.xls,.csv');
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click($('#drop1')!);
    fireEvent.keyDown($('#drop1')!, { key: 'Enter' });
    fireEvent.click($('#drop1 [data-pickfile]')!);
    expect(click).toHaveBeenCalledTimes(3);
    next();
    const d2 = await findEl('#drop2');
    fireEvent.keyDown(d2, { key: ' ' });
    fireEvent.click(d2);
    expect(click).toHaveBeenCalledTimes(5);
  });

  it('[BH-excel-import-012][BH-excel-import-026] 1단계 띠에 끌어 놓으면 고른 방식 · 종류로 2단계에서 받음 · 끄는 동안 상자 강조', async () => {
    setup('tmod', '/excel-import?kind=단어');
    const d1 = await findEl('#drop1');
    fireEvent.dragEnter(d1, { dataTransfer: { files: [], types: ['Files'] } });
    expect(document.body.classList.contains('dragging')).toBe(true);
    fireEvent.dragOver(d1, { dataTransfer: { files: [], types: ['Files'], dropEffect: 'none' } });
    expect(d1.className).toContain('over');
    dropOn(d1, [xlsx('단어.xlsx')]);
    await waitFor(() => expect(stepNow()).toBe('2업로드'));
    expect(document.body.classList.contains('dragging')).toBe(false);
    expect($('#fc-name')!.textContent).toBe('단어.xlsx');
    expect($('#crumb')!.textContent).toBe('기관 사전 · 표준단어');
  });

  it('[BH-excel-import-025] 여러 개를 끌어 놓으면 첫 파일만', async () => {
    setup();
    dropOn(await findEl('#drop1'), [xlsx('a.xlsx'), xlsx('b.xlsx')]);
    await waitFor(() => expect(toasts()).toContain('파일 2개 중 첫 파일만 올립니다 — 한 번에 한 파일'));
    expect($('#fc-name')!.textContent).toBe('a.xlsx');
  });

  it('[BH-excel-import-013][BH-excel-import-018] 편집용 엑셀(사전에서) · 업로드 이력 전체 링크', async () => {
    setup();
    const dl = await waitFor(() => screen.getByRole('link', { name: '편집용 엑셀 (사전에서)' }));
    expect(dl.getAttribute('href')).toBe('/dictionary#download');
    expect(screen.getByRole('link', { name: '업로드 이력 전체' }).getAttribute('href')).toBe('/uploads');
  });

  it('[BH-excel-import-015] 최근 업로드 4개 — 상태 배지 · 보류 배지 · 연결 신청 · 이어서 작업 / 보기', async () => {
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.recent = [
        batchOf({ id: 'b1', no: 'UP-2026-0009', state: '임시 저장', status: 'ready', rowsTotal: 14 }),
        batchOf({ id: 'b2', no: 'UP-2026-0008', state: '보완', status: 'submitted', holdLeft: 2, docs: [{ id: 'REQ-2026-0016', step: 'rejected', title: '', part: 0, n: 3, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }] }),
        batchOf({ id: 'b3', no: 'UP-2026-0006', state: '반영됨', status: 'submitted', by: 'tda' }),
      ];
    });
    const rows = await waitFor(() => {
      const r = document.querySelectorAll('#recent tr');
      if (r.length !== 3) throw new Error('행');
      return [...r];
    });
    expect(rows[0]!.textContent).toContain('UP-2026-0009');
    expect(rows[0]!.textContent).toContain('용어 · 14행');
    expect(rows[0]!.querySelector('a.btn')!.getAttribute('href')).toBe('/excel-import?resume=b1');
    expect(rows[1]!.querySelector('.badge.b-danger')!.textContent).toBe('반려·회수 — 보완 필요');
    expect(rows[1]!.querySelector('.badge.b-warning')!.textContent).toBe('보류 2 남음');
    expect(rows[1]!.querySelector('a[href="/approvals?doc=REQ-2026-0016"]')).not.toBeNull();
    expect(rows[2]!.querySelector('a:last-child')!.textContent).toBe('보기');
    expect(rows[2]!.querySelector('td:last-child a')!.getAttribute('href')).toBe('/uploads?b=b3');
    const q = new URL(sentTo(f, 'GET', /^\/api\/v1\/dict-batches$/)[0]!.url, 'http://x').searchParams;
    expect([q.get('who'), q.get('limit')]).toEqual(['me', '4']);
  });

  it('[BH-excel-import-015][BH-excel-import-017] 볼 수 있는 업로드가 없으면 ‘최근 업로드가 없습니다’ · DA(excel.viewall)는 전체', async () => {
    const { f } = setup('tda');
    await waitFor(() => expect($('#recent')!.textContent).toBe('최근 업로드가 없습니다'));
    expect(new URL(sentTo(f, 'GET', /^\/api\/v1\/dict-batches$/)[0]!.url, 'http://x').searchParams.get('who')).toBe('all');
  });
});

describe('2단계 — 올리기', () => {
  it('[BH-excel-import-031] 파일을 고르지 않으면 [열 매핑 확인] 흐리게 · ‘파일을 선택하세요’', async () => {
    setup();
    await findEl('#next');
    next();
    await waitFor(() => expect($('#next')!.textContent).toBe('열 매핑 확인'));
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(true);
    expect($('#hint')!.textContent).toBe('파일을 선택하세요');
  });

  it('[BH-excel-import-021] XLSX · XLS · CSV가 아니면 오류 배너 · 파일 카드 없음 · 다음 흐리게', async () => {
    setup();
    await findEl('#next');
    next();
    await pick(xlsx('용어.hwp'));
    const b = await findEl('#type-err');
    expect(b.textContent).toBe('올릴 수 없습니다 — ‘용어.hwp’ · XLSX · XLS · CSV 파일만 올릴 수 있습니다. 사전에서 내려받은 편집용 엑셀이나 빈 양식을 쓰세요.');
    expect(b.querySelector('b')!.textContent).toBe('올릴 수 없습니다 — ‘용어.hwp’');
    expect($('#filecard')).toBeNull();
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(true);
  });

  it('[BH-excel-import-022] 20MB를 넘으면 상한 배너', async () => {
    setup();
    await findEl('#next');
    next();
    await pick(xlsx('큰.xlsx', 21 * 1024 * 1024));
    const b = await findEl('#big-err');
    expect(b.textContent).toBe('올릴 수 없습니다 — 21.0MB · 상한 20MB를 넘었습니다. 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.');
    expect($('#filecard')).toBeNull();
  });

  it('[BH-excel-import-022] 서버가 413(VALIDATION_FILE_TOO_LARGE)이면 그 문구로 상한 배너', async () => {
    setup('tmod', '/excel-import', (x) => {
      x.upload.push({ status: 413, body: { code: 'VALIDATION_FILE_TOO_LARGE', message: '올릴 수 없습니다 — 21.0MB · 상한 20MB를 넘었습니다. 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.', field: 'file' } });
    });
    await findEl('#next');
    next();
    await pick(xlsx());
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    const b = await findEl('#big-err');
    expect(b.querySelector('b')!.textContent).toBe('올릴 수 없습니다 — 21.0MB');
    expect(onStep()).toBe('2');
  });

  it('[BH-excel-import-023] 서버가 읽다가 10만 행을 넘으면(failed FILE_TOO_MANY_ROWS) 2단계로 돌아가 상한 배너', async () => {
    setup('tmod', '/excel-import', (x) => {
      x.fail = { code: 'FILE_TOO_MANY_ROWS', msg: '올릴 수 없습니다 — 120,000행 · 상한 10만 행을 넘었습니다(파일 6.1MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.' };
    });
    await findEl('#next');
    next();
    await pick(xlsx());
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    const b = await findEl('#big-err');
    expect(b.querySelector('b')!.textContent).toBe('올릴 수 없습니다 — 120,000행');
    expect(b.textContent).toContain('상한 10만 행을 넘었습니다(파일 6.1MB)');
    expect(onStep()).toBe('2');
    expect($('#filecard')).toBeNull();
  });

  it('[T-P3-117][BH-excel-import-023] 머리글이 먼저 저장된 뒤 상한을 넘은 것이 드러나도 — 3단계에서 [검증 시작]을 누르지 않아도 바로 상한 배너', async () => {
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.readSteps = 2;
      x.fail = { code: 'FILE_TOO_MANY_ROWS', msg: '올릴 수 없습니다 — 120,000행 · 상한 10만 행을 넘었습니다(파일 6.1MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.' };
    });
    await toMapping();
    expect(f.state.batch!.status).toBe('reading');
    const b = await waitFor(() => {
      const el = $('#big-err');
      if (!el) throw new Error('배너 없음');
      return el;
    }, { timeout: 4000 });
    expect(b.querySelector('b')!.textContent).toBe('올릴 수 없습니다 — 120,000행');
    expect(onStep()).toBe('2');
    expect($('#filecard')).toBeNull();
  }, 10000);

  /** 3단계 자동 조회(머리글을 받은 뒤의 묶음 GET)만 바꿔 답한다 — hit(몇 번째)가 응답을 주면 그것, null이면 보통 응답 */
  function setupWatch(hit: (n: number, init: RequestInit) => ReturnType<FakeBatches['responder']> | null, prep: (f: FakeBatches) => void) {
    const f = fakeBatches(meOf('tmod'));
    prep(f);
    let gets = 0;
    renderApp('/excel-import', (url, init) => {
      if ((init.method ?? 'GET') === 'GET' && /\/dict-batches\/b-new$/.test(url) && ++gets > 1) {
        const a = hit(gets - 1, init);
        if (a) return a;
      }
      return f.responder(url, init);
    });
    return { f, gets: () => gets };
  }
  const LIMIT_FAIL = { code: 'FILE_TOO_MANY_ROWS', msg: '올릴 수 없습니다 — 120,000행 · 상한 10만 행을 넘었습니다(파일 6.1MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.' };
  const netDown = () => {
    throw new TypeError('network');
  };

  it('[T-P3-117][BH-excel-import-023] 3단계 자동 조회가 잠깐 실패해도(네트워크 · 503) 다시 물어 상한 배너를 보인다 — 실패 알림 없음', async () => {
    setupWatch(
      (n) => (n === 1 ? netDown() : n === 2 ? { status: 503, body: { code: 'SERVER_INTERNAL', message: '잠시 뒤' } } : null),
      (f) => {
        f.readSteps = 2;
        f.fail = LIMIT_FAIL;
      },
    );
    await toMapping();
    await waitFor(() => expect($('#big-err')).not.toBeNull(), { timeout: 7000 });
    expect(onStep()).toBe('2');
    expect(toasts()).not.toContain('검증 상태를 받지 못했습니다');
  }, 15000);

  it('[T-P3-117] 3단계 자동 조회가 계속 실패하면 4번 만에 멈추고 한 번 알린다 — 3단계에 머문다', async () => {
    const { gets } = setupWatch(
      () => netDown(),
      (f) => {
        f.readSteps = 50;
      },
    );
    await toMapping();
    await waitFor(() => expect(toasts()).toContain('검증 상태를 받지 못했습니다'), { timeout: 8000 });
    const n = gets();
    expect(n).toBe(1 + 4);
    await new Promise((r) => setTimeout(r, 1300));
    expect(gets()).toBe(n);
    expect(onStep()).toBe('3');
  }, 15000);

  it('[T-P3-117] 3단계를 떠나면 진행 중인 자동 조회를 취소한다 — 알림 없음', async () => {
    let signal: AbortSignal | null | undefined;
    setupWatch(
      (n, init) => {
        if (n > 1) return null;
        signal = init.signal;
        return new Promise((_ok, no) => init.signal?.addEventListener('abort', () => no(new DOMException('취소', 'AbortError'))));
      },
      (f) => {
        f.readSteps = 50;
      },
    );
    await toMapping();
    await waitFor(() => expect(signal).toBeInstanceOf(AbortSignal), { timeout: 4000 });
    expect(signal!.aborted).toBe(false);
    fireEvent.click($('#prev')!);
    await waitFor(() => expect(onStep()).toBe('2'));
    expect(signal!.aborted).toBe(true);
    expect(toasts()).not.toContain('검증 상태를 받지 못했습니다');
  }, 12000);

  it('[T-P3-117] 3단계에서 기다리는 동안 검증이 끝나도 3단계에 머물고, 끝난 뒤에는 더 묻지 않는다 — [검증 시작]으로 5단계', async () => {
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.readSteps = 2;
    });
    await toMapping();
    await waitFor(() => expect(f.state.batch!.status).toBe('ready'), { timeout: 4000 });
    const gets = () => sentTo(f, 'GET', /\/dict-batches\/b-new$/).length;
    const n = gets();
    await new Promise((r) => setTimeout(r, 1300));
    expect(gets()).toBe(n);
    expect(onStep()).toBe('3');
    next();
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
  }, 12000);

  it('[BH-excel-import-024] 올바른 파일 — 파일 카드(형식 배지 · 이름 · 크기) · 기준본 배너 · 토스트 · 다음 사용 가능', async () => {
    setup();
    await findEl('#next');
    next();
    await pick(xlsx('용어.csv', 38 * 1024));
    const card = await findEl('#filecard');
    expect(card.querySelector('.badge')!.textContent).toBe('CSV');
    expect($('#fc-name')!.textContent).toBe('용어.csv');
    expect($('#fc-meta')!.textContent).toBe('38KB · 표준용어 양식');
    expect($('#bl-t')!.textContent).toContain('편집용 파일 기준');
    await waitFor(() => expect(toasts()).toContain('‘용어.csv’ 올림 — 38KB'));
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(false);
    expect($('#hint')!.textContent).toBe('');
  });

  it('[BH-excel-import-028] [예시 파일로 해 보기] = 종류별 예시 파일 카드로 다음 단계', async () => {
    const { f } = setup('tmod', '/excel-import?kind=단어');
    await findEl('#next');
    next();
    fireEvent.click(await waitFor(() => screen.getByRole('button', { name: '예시 파일로 해 보기' })));
    await waitFor(() => expect($('#fc-name')!.textContent).toBe('예시_표준단어.csv'));
    next();
    await waitFor(() => expect(onStep()).toBe('3'));
    expect(sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/)[0]!.form).toMatchObject({ kind: 'word', file: 'file:예시_표준단어.csv' });
  });

  it('[BH-excel-import-030] [바꾸기] = 파일 카드가 사라지고 다시 고름 · 보정이 있는 저장 묶음이면 새 묶음 안내', async () => {
    setup('tmod', '/excel-import', (x) => (x.readyFixRev = 2));
    await toResult();
    fireEvent.click($('#steps button[data-goto="2"]')!);
    fireEvent.click(await findEl('#repick'));
    await waitFor(() => expect(toasts()).toContain('새 파일은 새 업로드 묶음으로 검증합니다 — UP-2026-0007의 보정·선택은 그 묶음에 그대로 남습니다(업로드 이력에서 이어서 작업)'));
    expect($('#filecard')).toBeNull();
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(true);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 표준용어');
  });
});

describe('3단계 — 열 매핑', () => {
  it('[BH-excel-import-032] 파일명 · 필수 n/n 연결 · 자동 연결 표(자동 · 조회 전용 · 왕복 식별 · 확인 필요 · 구 양식 별칭) · 성공 배너', async () => {
    const { f } = setup();
    await toMapping();
    const up = sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/)[0]!;
    expect(up.form).toEqual({ kind: 'term', mode: 'roundtrip', file: 'file:요구사항관리_용어_2차.xlsx' });
    expect(up.headers['idempotency-key']).toBeTruthy();
    expect($('#map-file')!.textContent).toBe('요구사항관리_용어_2차.xlsx');
    expect($('#map-req')!.textContent).toBe('2/2');
    expect($('#map-note')!.textContent).toBe('확인 필요 1 담당자 열은 가져오지 않음으로 둡니다');
    await waitFor(() => expect($('#map-body tr td:nth-child(2)')!.textContent).toBe('산출물제출일자'));
    const cells = [...document.querySelectorAll('#map-body tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(cells.map((c) => c[0])).toEqual(['용어명', '표준도메인', '용어설명', '영문약어', '항목ID', '담당자']);
    expect(cells.map((c) => c[3])).toEqual(['자동', '자동', '자동', '조회 전용', '왕복 식별', '확인 필요']);
    expect(cells[1]![2]).toBe('도메인명 * (구 양식 별칭)');
    expect(cells[3]![2]).toBe('용어 영문약어명 계산 값 — 참고만');
    expect($('#map-ok')!.textContent).toBe('필수 항목이 모두 연결됐습니다. 숨김 열(항목 ID)로 사전과 짝을 찾고, 숨김 열이 없는 행은 이름+약어으로 짝을 찾습니다.');
    expect($('#next')!.textContent).toBe('검증 시작');
  });

  it('[BH-excel-import-033] ‘확인 필요’ 열의 선택을 바꾸면 [검증 시작] 때 열 매핑으로 보낸다(If-Match = rev)', async () => {
    const { f } = setup();
    await toMapping();
    const sel = await findEl<HTMLSelectElement>('#map-body select');
    expect(sel.getAttribute('aria-label')).toBe('담당자 열 매핑');
    expect([...sel.options].map((o) => o.textContent)[0]).toBe('(가져오지 않음)');
    fireEvent.change(sel, { target: { value: 'desc' } });
    next();
    await waitFor(() => expect(sentTo(f, 'PUT', /\/mapping$/).length).toBe(1));
    const put = sentTo(f, 'PUT', /\/mapping$/)[0]!;
    expect(put.body).toEqual({ overrides: { '5': 'desc' } });
    expect(put.headers['if-match']).toBe('2');
    await waitFor(() => expect(onStep()).toBe('5'));
  });

  it('[BH-excel-import-034] [파일 바꾸기] = 2단계', async () => {
    setup();
    await toMapping();
    fireEvent.click($('#map-repick')!);
    await waitFor(() => expect(onStep()).toBe('2'));
  });

  it('[BH-excel-import-027] 3단계 이후 끌어 놓은 파일은 받지 않고 안내', async () => {
    const { f } = setup();
    await toMapping();
    dropOn($('#content')!, [xlsx('다른.xlsx')]);
    await waitFor(() => expect(toasts()).toContain('파일은 1 · 2단계에서 올립니다 — [파일 바꾸기]로 돌아가세요'));
    expect(onStep()).toBe('3');
    expect(sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/).length).toBe(1);
  });
});

describe('4단계 — 검증·비교', () => {
  it('[BH-excel-import-035][BH-excel-import-036][BH-excel-import-039] [검증 시작] = 진행 막대 · ‘n / N행 확인 · p% · 단계’ · 단계 표시 · 이전 · 다음 흐리게 · 안내', async () => {
    const { f } = setup();
    f.readSteps = 4;
    await toMapping();
    next();
    await waitFor(() => expect(onStep()).toBe('4'));
    await waitFor(() => expect($('#prog-t')!.textContent).toBe('64 / 128행 확인 · 50% · 기준본·현재 사전 비교'));
    expect($('#prog-bar')!.getAttribute('aria-valuenow')).toBe('50');
    expect([...document.querySelectorAll('#stages span')].map((s) => s.className)).toEqual(['done', 'done', 'on', '']);
    expect($<HTMLButtonElement>('#prev')!.disabled).toBe(true);
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(true);
    expect($('#hint')!.textContent).toBe('검증이 끝나면 결과 검토로 넘어갑니다');
    expect($('#val-note')!.textContent).toContain('검증은 서버에서 계속됩니다');
  });

  it('[BH-excel-import-037] 검증 완료 = 5단계 · 토스트 · 상태 칩에 포커스 · 분류 건수와 표 · 저장 표시 · 머리 배지', async () => {
    setup();
    await toResult();
    await waitFor(() => expect(toasts()).toContain('검증·비교 완료 — UP-2026-0007로 임시 저장했습니다'));
    await waitFor(() => expect(document.activeElement?.id).toBe('chips'));
    const chips = [...document.querySelectorAll('#chips [role="group"] .chip')].map((c) => c.textContent);
    expect(chips).toEqual(['전체 16', '오류 4', '충돌 1', '후보 선택 1', '신규 3', '변경 2']);
    expect([...document.querySelectorAll('#more-f option')].map((o) => o.textContent)).toEqual(['더보기…', '동일 1', '같은 내용 결재 중 1', '다른 내용 결재 중 1', '선행 승인 1', '빠짐 1']);
    await waitFor(() => expect(document.querySelectorAll('#grid-body tr[data-n]').length).toBe(2));
    const r2 = [...document.querySelectorAll('#grid-body tr[data-n]')[1]!.querySelectorAll('td')].map((td) => td.textContent);
    expect(r2).toEqual(['3', '오류', '프로젝트종료일자', '', '연월일C9', '', "D-NOTFOUND 도메인 '연월일C9' 없음"]);
    expect($('#saved')!.textContent).toMatch(/^UP-2026-0007 · 임시 저장 \d\d:\d\d$/);
    expect($('#crumb')!.textContent).toBe('기관 사전 · 표준용어 · UP-2026-0007');
    expect($('#next')!.textContent).toBe('신청 준비');
  });

  it('[BH-excel-import-038] [취소] = 검증을 멈추고 3단계 · 토스트 · 묶음 취소', async () => {
    const { f } = setup();
    f.readSteps = 50;
    await toMapping();
    next();
    await waitFor(() => expect(onStep()).toBe('4'));
    fireEvent.click(await findEl('#cancel-val'));
    await waitFor(() => expect(onStep()).toBe('3'));
    await waitFor(() => expect(toasts()).toContain('검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)'));
    expect(sentTo(f, 'POST', /\/discard$/).length).toBe(1);
    // 다시 [검증 시작] = 새로 올린다
    f.readSteps = 1;
    next();
    await waitFor(() => expect(onStep()).toBe('5'));
    expect(sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/).length).toBe(2);
  });

  it('[BH-excel-import-005][BH-excel-import-009] 저장된 묶음이 있으면 방식 · 종류를 바꾸지 않고 안내', async () => {
    setup();
    await toResult();
    fireEvent.click($('#steps button[data-goto="1"]')!);
    const cards = await waitFor(() => [...document.querySelectorAll<HTMLElement>('.modecard')]);
    fireEvent.click(cards[1]!);
    await waitFor(() => expect(toasts()).toContain('이미 저장된 묶음은 방식을 바꿀 수 없습니다 — 새 업로드로 시작하세요'));
    expect(cards[0]!.className).toContain('on');
    fireEvent.click(screen.getByRole('button', { name: '표준단어' }));
    await waitFor(() => expect(toasts()).toContain('UP-2026-0007는 용어 묶음이라 종류를 바꿀 수 없습니다 — 새 업로드로 시작하세요'));
    expect($('#kinds [aria-pressed="true"]')!.textContent).toBe('표준용어');
  });
});

describe('권한(dict.view 올리기 · dict.request 고치기 · 신청)', () => {
  it('[SC-13] 사전 신청 권한 없는 역할(기관 담당자) — 조회 전용 배너, 올려 오류 확인은 됨, 신청 쪽 단추 숨김(DOM 0) · ‘조회 전용’ 저장 표시', async () => {
    const { f } = setup('town');
    const ban = await findEl('#ro-banner');
    expect(ban.textContent).toContain('조회 전용 — 시험 기관 담당자님 역할은 사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다. 파일을 올려 오류를 확인하고 가이드를 내려받을 수는 있지만, 고치기와 신청은 할 수 없습니다.');
    expect(ban.querySelector('a')!.getAttribute('href')).toBe('/uploads');
    await toResult();
    expect(sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/).length).toBe(1);
    expect($('#next')).toBeNull();
    expect($('#saved')!.textContent).toBe('조회 전용');
  });

  it('[SC-13] 모델러(dict.request)는 조회 전용 배너 없음', async () => {
    setup('tmod');
    await findEl('#steps');
    expect($('#ro-banner')).toBeNull();
  });

  it('[SC-13] 올리기 403이면 공통 403 화면(사전 엑셀 일괄)', async () => {
    setup('tmod', '/excel-import', (x) => x.upload.push({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } }));
    await findEl('#next');
    next();
    await pick(xlsx());
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/error\?code=403/));
    expect(new URLSearchParams(screen.getByTestId('location').textContent!.split('?')[1]).get('what')).toBe('사전 엑셀 일괄');
  });
});

/* ---- 리뷰 1 수정(TP3104-01 ~ 07) ---- */
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 필수 열(도메인명)이 빠진 용어 파일 머리글 */
const NO_DOM = {
  columns: [
    { index: 0, header: '용어명', key: 'name', status: 'auto' as const },
    { index: 1, header: '용어설명', key: 'desc', status: 'auto' as const },
    { index: 2, header: '담당자', key: null, status: 'ignored' as const },
  ],
  missing: ['dom'],
  req: '1/2',
  legacy: false,
};

describe('리뷰 1 수정', () => {
  it('[BH-excel-import-032] StrictMode(main.tsx와 같은 감싸기)에서도 올리기 응답이 반영돼 열 매핑으로 간다', async () => {
    setup('tmod', '/excel-import', undefined, true);
    await toMapping();
    expect($('#map-file')!.textContent).toBe('요구사항관리_용어_2차.xlsx');
    expect($('#next')!.textContent).toBe('검증 시작');
  });

  it('[BH-excel-import-033] 읽는 중(reading)에 고른 매핑은 읽기가 끝난 뒤에 보낸다 — 409 없이 검증까지', async () => {
    const { f } = setup();
    f.readSteps = 3;
    await toMapping();
    expect(f.state.batch!.status).toBe('reading');
    fireEvent.change(await findEl<HTMLSelectElement>('#map-body select'), { target: { value: 'desc' } });
    next();
    await waitFor(() => expect(sentTo(f, 'PUT', /\/mapping$/).length).toBe(1), { timeout: 6000 });
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 8000 });
    expect(sentTo(f, 'PUT', /\/mapping$/)[0]!.headers['if-match']).toBe('2');
    expect(toasts()).not.toContain('열 매핑을 저장하지 못했습니다');
  }, 20000);

  it('[BH-excel-import-032][BH-excel-import-033] 필수 열이 빠지면(HEADER_MISSING) 파일을 지우지 않고 3단계 — 경고 · [검증 시작] 흐리게 + 이유, 열을 고르면 보낸다', async () => {
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.fail = { code: 'HEADER_MISSING', msg: '필수 열이 없습니다' };
      x.headerMap.term = NO_DOM;
    });
    await toMapping();
    await waitFor(() => expect(f.state.batch!.status).toBe('failed'));
    expect(onStep()).toBe('3');
    expect($('#map-ok')).toBeNull();
    await waitFor(() => expect($('#map-warn')!.textContent).toBe('필수 항목 ‘도메인명’이 연결되지 않았습니다 — 표에서 그 열을 고르세요'));
    expect($('#map-req')!.textContent).toBe('1/2');
    const nx = $<HTMLButtonElement>('#next')!;
    expect(nx.disabled).toBe(true);
    expect($('#hint')!.textContent).toBe('필수 항목을 모두 연결하세요');
    fireEvent.change(screen.getByRole('combobox', { name: '담당자 열 매핑' }), { target: { value: 'dom' } });
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    expect($('#map-ok')).not.toBeNull();
    next();
    await waitFor(() => expect(sentTo(f, 'PUT', /\/mapping$/).length).toBe(1));
    expect(sentTo(f, 'PUT', /\/mapping$/)[0]!.body).toEqual({ overrides: { '2': 'dom' } });
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
  });

  it('[BH-excel-import-038] 서버가 이미 끝났어도(ready) [취소]는 취소 요청을 보내고, 응답을 받은 뒤 3단계 · 토스트', async () => {
    const { f } = setup();
    await toResult();
    fireEvent.click($('#steps button[data-goto="3"]')!);
    await waitFor(() => expect(onStep()).toBe('3'));
    next();
    expect(onStep()).toBe('4');
    fireEvent.click($('#cancel-val')!);
    await waitFor(() => expect(sentTo(f, 'POST', /\/discard$/).length).toBe(1));
    await waitFor(() => expect(toasts()).toContain('검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)'));
    expect(onStep()).toBe('3');
  });

  it('[BH-excel-import-038] 취소가 409로 거절되고 다시 받은 묶음이 신청됨(submitted)이면 이유만 보이고 5단계 · 임시 저장 완료 안내 없음(TP3104-R1-02)', async () => {
    const { f } = setup();
    f.readSteps = 50;
    f.discard.push({
      status: 409,
      body: { code: 'CONFLICT_STATE', message: '취소하지 않았습니다. 이미 신청한 묶음입니다. 결재함에서 회수하세요' },
      then: (b) => Object.assign(b!, { status: 'submitted', state: '신청', submittedAt: '2026-11-16T00:20:00Z', rev: b!.rev + 1 }),
    });
    await toMapping();
    next();
    await waitFor(() => expect(onStep()).toBe('4'));
    fireEvent.click($('#cancel-val')!);
    await waitFor(() => expect(toasts()).toContain('검증을 취소하지 못했습니다. 이미 신청한 묶음입니다. 결재함에서 회수하세요'));
    await waitFor(() => expect(sentTo(f, 'GET', /^\/api\/v1\/dict-batches\/b-new$/).some((s) => f.sent.indexOf(s) > f.sent.findIndex((x) => /\/discard$/.test(x.url)))).toBe(true));
    await pause(300);
    expect(onStep()).not.toBe('5');
    expect(onStep()).toBe('3');
    expect(toasts()).toContain('검증을 마치지 않았습니다 — UP-2026-0007은(는) ‘신청’ 상태입니다');
    expect(toasts()).not.toContain('임시 저장했습니다');
    expect(toasts()).not.toContain('검증을 취소했습니다');
  });

  it('[BH-excel-import-038] 취소가 403(계약 한 문장 사유)으로 거절되면 그 사유를 그대로 보이고 복귀 없음(TP3104-R1-03)', async () => {
    const { f } = setup();
    f.readSteps = 50;
    f.discard.push({ status: 403, body: { code: 'FORBIDDEN', message: '올린 사람만 취소할 수 있습니다' } });
    await toMapping();
    next();
    await waitFor(() => expect(onStep()).toBe('4'));
    fireEvent.click($('#cancel-val')!);
    await waitFor(() => expect(toasts()).toContain('올린 사람만 취소할 수 있습니다'));
    expect(toasts()).toContain('검증을 취소하지 못했습니다');
    expect(screen.getByTestId('location').textContent).toBe('/excel-import');
    expect(toasts()).not.toContain('검증을 취소했습니다');
    expect(onStep()).toBe('4');
  });

  it('[BH-excel-import-002][BH-excel-import-033] 필수 열을 직접 연결해 검증한 뒤 3단계로 돌아와도 서버가 확정한 매핑 그대로 — 경고 · 잠금 없음(TP3104-R1-01)', async () => {
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.fail = { code: 'HEADER_MISSING', msg: '필수 열이 없습니다' };
      x.headerMap.term = NO_DOM;
    });
    await toMapping();
    await waitFor(() => expect(f.state.batch!.status).toBe('failed'));
    fireEvent.change(screen.getByRole('combobox', { name: '담당자 열 매핑' }), { target: { value: 'dom' } });
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    fireEvent.click($('#steps button[data-goto="3"]')!);
    await waitFor(() => expect(onStep()).toBe('3'));
    expect($('#map-warn')).toBeNull();
    expect($('#map-ok')).not.toBeNull();
    expect($('#map-req')!.textContent).toBe('2/2');
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(false);
    next();
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    expect(sentTo(f, 'PUT', /\/mapping$/).length).toBe(1);
  });

  it('[BH-excel-import-033] 필수 열을 직접 연결해 검증 → 3단계 재진입 → 다른 열을 고치면 두 번째 PUT도 확정 매핑(필수 열) 포함 — 미리보기와 같은 전체 overrides(TP3104-R2-01)', async () => {
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.fail = { code: 'HEADER_MISSING', msg: '필수 열이 없습니다' };
      x.headerMap.term = { ...NO_DOM, columns: [...NO_DOM.columns, { index: 3, header: '비고', key: null, status: 'ignored' as const }] };
    });
    await toMapping();
    await waitFor(() => expect(f.state.batch!.status).toBe('failed'));
    fireEvent.change(screen.getByRole('combobox', { name: '담당자 열 매핑' }), { target: { value: 'dom' } });
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    expect(sentTo(f, 'PUT', /\/mapping$/)[0]!.body).toEqual({ overrides: { '2': 'dom' } });
    fireEvent.click($('#steps button[data-goto="3"]')!);
    await waitFor(() => expect(onStep()).toBe('3'));
    fireEvent.change(screen.getByRole('combobox', { name: '비고 열 매핑' }), { target: { value: 'abbr' } });
    expect($('#map-warn')).toBeNull();
    expect($('#map-req')!.textContent).toBe('2/2');
    expect($<HTMLButtonElement>('#next')!.disabled).toBe(false);
    next();
    await waitFor(() => expect(sentTo(f, 'PUT', /\/mapping$/).length).toBe(2));
    // 미리보기가 쓴 매핑 그대로 — 서버가 확정한 필수 열(담당자 → 도메인명) + 지금 고친 열
    expect(sentTo(f, 'PUT', /\/mapping$/)[1]!.body).toEqual({ overrides: { '2': 'dom', '3': 'abbr' } });
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    expect(f.state.batch!.errorCode).toBeNull();
    expect($('#map-warn')).toBeNull();
  });

  it('[BH-excel-import-033] 같은 키 후보 열이 둘(도메인명 · 표준도메인)인 파일 — 뒤 열을 dom으로 고른 뒤 재진입해 다른 열을 고쳐도 두 번째 PUT · 서버 매핑 모두 뒤 열 = dom(TP3104-R3-01)', async () => {
    const DUP = {
      columns: [
        { index: 0, header: '용어명', key: 'name', status: 'auto' as const },
        { index: 1, header: '도메인명', key: 'dom', status: 'auto' as const },
        { index: 2, header: '표준도메인', key: 'dom', status: 'duplicate' as const },
        { index: 3, header: '비고', key: null, status: 'ignored' as const },
      ],
      missing: [],
      req: '2/2',
      legacy: false,
    };
    const { f } = setup('tmod', '/excel-import', (x) => {
      x.headerMap.term = DUP;
    });
    await toMapping();
    fireEvent.change(screen.getByRole('combobox', { name: '표준도메인 열 매핑' }), { target: { value: 'dom' } });
    next();
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    expect(sentTo(f, 'PUT', /\/mapping$/)[0]!.body).toEqual({ overrides: { '2': 'dom' } });
    // 가짜 서버도 rules mapHeaders로 계산 — 뒤 열 override, 앞 열 duplicate
    expect(f.headerMap.term!.columns.map((c) => c.status)).toEqual(['auto', 'duplicate', 'override', 'ignored']);
    fireEvent.click($('#steps button[data-goto="3"]')!);
    await waitFor(() => expect(onStep()).toBe('3'));
    fireEvent.change(screen.getByRole('combobox', { name: '비고 열 매핑' }), { target: { value: 'abbr' } });
    expect($('#map-req')!.textContent).toBe('2/2');
    next();
    await waitFor(() => expect(sentTo(f, 'PUT', /\/mapping$/).length).toBe(2));
    // 미리보기와 같은 전체 overrides — 확정된 뒤 열 = dom이 열 기준으로 남는다
    expect(sentTo(f, 'PUT', /\/mapping$/)[1]!.body).toEqual({ overrides: { '2': 'dom', '3': 'abbr' } });
    await waitFor(() => expect(onStep()).toBe('5'), { timeout: 4000 });
    expect(f.headerMap.term!.columns.map((c) => [c.key, c.status])).toEqual([
      ['name', 'auto'],
      ['dom', 'duplicate'],
      ['dom', 'override'],
      ['abbr', 'override'],
    ]);
  });

  it('[BH-excel-import-008] 올리는 중 [이전]으로 종류를 바꾸면 늦게 온 올리기 응답은 반영하지 않는다', async () => {
    const { f } = setup();
    let release!: () => void;
    f.uploadGate = new Promise<void>((r) => (release = r));
    await findEl('#next');
    next();
    await pick(xlsx());
    await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/).length).toBe(1));
    fireEvent.click($('#prev')!);
    await waitFor(() => expect(stepNow()).toBe('1방식·종류'));
    fireEvent.click(screen.getByRole('button', { name: '코드값' }));
    await waitFor(() => expect(toasts()).toContain('종류를 코드값으로 바꿨습니다'));
    release();
    await pause(300);
    expect(onStep()).toBe('1');
    expect($('#crumb')!.textContent).toBe('기관 사전 · 코드값');
    expect(sentTo(f, 'GET', /^\/api\/v1\/dict-batches\/b-new$/).length).toBe(0);
  });

  it('[BH-excel-import-014] [빈 양식] = 고른 종류의 빈 양식 XLSX를 내려받는다(POST dict-exports · scope blank)', async () => {
    const created: Blob[] = [];
    const U = URL as unknown as Record<string, unknown>;
    U.createObjectURL = (b: Blob) => (created.push(b), 'blob:x');
    U.revokeObjectURL = () => {};
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    try {
      const { f } = setup('tmod', '/excel-import?kind=단어');
      fireEvent.click(await waitFor(() => screen.getByRole('button', { name: '빈 양식' })));
      await waitFor(() => expect(saved).toEqual([expect.stringMatching(/^KDA표준사전_단어_[0-9]{8}-[0-9]{4}_빈양식[.]xlsx$/)]));
      const req = sentTo(f, 'POST', /^\/api\/v1\/dict-exports$/);
      expect(req.length).toBe(1);
      expect(req[0]!.body).toEqual({ kind: 'word', scope: 'blank' });
      expect(created.length).toBe(1);
      await waitFor(() => expect(toasts()).toContain(`${saved[0]} 내려받음 — 안내·목록 시트 포함`));
    } finally {
      delete U.createObjectURL;
      delete U.revokeObjectURL;
    }
  });

  it('[BH-excel-import-002] 단계 막대로 제목 없는 2단계에 돌아와도 현재 단계 표시에 포커스', async () => {
    setup();
    await toMapping();
    fireEvent.click($('#steps button[data-goto="2"]')!);
    await waitFor(() => expect(onStep()).toBe('2'));
    await waitFor(() => expect(document.activeElement).toBe($('#steps [aria-current="step"]')));
    expect(document.activeElement?.textContent).toBe('2업로드');
  });

  it('[BH-excel-import-005] 조회 전용 계정도 저장된 묶음의 방식은 바꾸지 않는다', async () => {
    setup('town');
    await toResult();
    fireEvent.click($('#steps button[data-goto="1"]')!);
    const cards = await waitFor(() => [...document.querySelectorAll<HTMLElement>('.modecard')]);
    fireEvent.click(cards[1]!);
    await waitFor(() => expect(toasts()).toContain('이미 저장된 묶음은 방식을 바꿀 수 없습니다 — 새 업로드로 시작하세요'));
    expect(cards[0]!.className).toContain('on');
  });
});
