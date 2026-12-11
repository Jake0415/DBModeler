// 표준 사전 가짜 서버 — 화면 시험용(iamServer.ts 방식). 계약 dict.openapi.json 세 operation만:
//   dictionarySearchItems(GET /api/v1/dictionary/search — q · kind · src · limit · cursor, 키셋 커서는 다음 위치 숫자)
//   dictionaryGetItem(GET /api/v1/dictionary/{kind}/{id}) · dictionaryListCommonEditions(GET /api/v1/dictionary/common-editions)
// 쪽 넘기기는 D-032대로(빈 검색 = cursor, 검색어 = page). 검색 판정은 서버 몫이라 여기서는 이름 · 약어 · 설명 포함(2글자 이하는 앞부분)만 흉내 낸다. 차례로 정한 응답(queue)이 있으면 그것을 먼저 준다.
import type { CommonEdition, DictItemDetail, DictSearchItem, DictSearchPage, Me } from '@neodb/api-client';
import type { DictKind } from '@neodb/domain';
import type { Responder } from './render';
import { fireEvent } from '@testing-library/react';

export type Canned = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;

/** 검색 결과 한 줄 */
export const searchItem = (o: Partial<DictSearchItem> & { id: string }): DictSearchItem => ({
  kind: 'term',
  src: 'org',
  status: 'active',
  name: `항목${o.id}`,
  abbr: `AB_${o.id}`,
  domainName: null,
  description: '',
  ver: 1,
  ...o,
});

const rel0 = { items: [], total: 0 };

/** 종류별 상세 한 건 — 기본 값은 단위 시험의 기대와 묶여 있다 */
export function detailOf(kind: DictKind, over: Partial<DictItemDetail> = {}): DictItemDetail {
  const base: DictItemDetail = {
    id: `${kind}-1`,
    kind,
    src: 'org',
    editionVer: null,
    status: 'active',
    ver: 3,
    name: '고객번호',
    abbr: 'CUST_NO',
    eng: 'Customer Number',
    description: '고객을 구별하는 번호',
    synonyms: ['손님번호', '고객ID'],
    forbidden: [],
    enactRound: '2',
    updatedAt: '2026-11-20T03:00:00.000Z',
    word: null,
    domain: null,
    term: null,
    code: null,
    relations: { words: rel0, terms: rel0, domain: null, codes: rel0 },
    usages: [],
    history: [],
    pending: [],
  };
  if (kind === 'term')
    Object.assign(base, {
      term: { allowed: '숫자 20자리', storeFmt: '', showFmt: '' },
      relations: {
        words: {
          items: [
            { id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST' },
            { id: 'W-2', kind: 'word', name: '번호', abbr: 'NO' },
          ],
          total: 2,
        },
        terms: rel0,
        domain: { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '' },
        codes: rel0,
      },
    });
  if (kind === 'word') Object.assign(base, { name: '번호', abbr: 'NO', word: { isFormat: true, domainClass: '번호', entityWord: false, entitySuffix: null } });
  if (kind === 'domain')
    Object.assign(base, {
      name: '금액N15,2',
      abbr: '',
      domain: { group: '금액', domainClass: '금액', dataType: 'NUMERIC', length: 15, scale: 2, unit: '원', allowed: '', storeFmt: '', showFmt: '', security: { personal: false, protectLevel: null, encrypted: false, encryptMethod: null } },
    });
  if (kind === 'code')
    Object.assign(base, {
      src: 'common',
      name: '성별코드',
      abbr: 'SEX_CD',
      enactRound: '3차',
      code: {
        scope: 'common',
        targetSystem: null,
        structure: 'flat',
        codeType: '행정표준',
        orgName: '행정안전부',
        partial: false,
        values: [
          { value: '1', meaning: '남자', parentValue: null, sort: 1, validFrom: null, validTo: null, status: 'active' },
          { value: '9', meaning: '기타', parentValue: null, sort: 3, validFrom: null, validTo: null, status: 'retired' },
        ],
      },
    });
  return { ...base, ...over };
}

/** 공통표준 판 한 건 — 기본은 초기 적재 8차(2025.11) */
export const commonEdition = (o: Partial<CommonEdition> = {}): CommonEdition => ({
  ver: '2025.11',
  round: 8,
  baseDate: '2025-11-01',
  words: 3284,
  terms: 13176,
  entityTerms: 0,
  domains: 129,
  codes: 59,
  sourceHash: 'h',
  loadedAt: '2025-11-30T00:00:00.000Z',
  current: true,
  ...o,
});

export interface FakeDict {
  responder: Responder;
  items: DictSearchItem[];
  details: Record<string, DictItemDetail>;
  editions: CommonEdition[];
  /** 검색 응답의 총건수 · 상한 · mode를 덮어쓴다(1,000건 상한 시험) */
  over: Partial<Pick<DictSearchPage, 'total' | 'totalCapped' | 'mode'>>;
  /** 요청별 차례 응답 — 키: search · item · editions */
  queue: Partial<Record<'search' | 'item' | 'editions', Canned[]>>;
  /** 받은 검색 질의 */
  searches: URLSearchParams[];
  /** 받은 상세 경로(kind/id) */
  gets: string[];
}

const low = (s: string) => s.toLowerCase();

/** auth = 인증 가짜 서버(authServer · iamServer) — 사전 경로가 아니면 넘긴다 */
export function fakeDict(auth: { responder: Responder; me?: Me | null }, items: DictSearchItem[] = [], details: DictItemDetail[] = [], editions: CommonEdition[] = [commonEdition()]): FakeDict {
  const f: FakeDict = {
    items,
    details: Object.fromEntries(details.map((d) => [`${d.kind}/${d.id}`, d])),
    editions,
    over: {},
    queue: {},
    searches: [],
    gets: [],
    responder: (url, init) => {
      const u = new URL(url, 'http://x');
      const path = u.pathname;
      const take = (k: 'search' | 'item' | 'editions') => {
        const r = f.queue[k]?.shift();
        if (r === 'network') throw new TypeError('Failed to fetch');
        return r;
      };
      if (path === '/api/v1/dictionary/common-editions') return take('editions') ?? { status: 200, body: { items: f.editions } };
      if (path === '/api/v1/dictionary/search') {
        const q = u.searchParams;
        f.searches.push(q);
        const r = take('search');
        if (r) return r;
        const text = (q.get('q') ?? '').trim();
        const kind = q.get('kind') ?? 'all';
        const src = q.get('src') ?? 'all';
        const limit = Number(q.get('limit') ?? 50);
        const pageNo = Number(q.get('page') ?? 1);
        // D-032: 검색어가 있으면 page로만(nextCursor 늘 null) — 검색어 + cursor, 2쪽 이상 + cursor는 400
        if (q.get('cursor') && (text || pageNo > 1)) return { status: 400, body: { code: 'VALIDATION_FORMAT', message: '검색하지 않았습니다. 목록 위치를 확인하세요', field: 'cursor' } };
        const start = q.get('cursor') ? Number(q.get('cursor')) : (pageNo - 1) * limit;
        const short = text.length > 0 && text.length <= 2;
        const hit = (it: DictSearchItem) =>
          !text || (short ? it.name.startsWith(text) || low(it.abbr).startsWith(low(text)) : [it.name, it.abbr, it.description].some((s) => low(s).includes(low(text))));
        const all = f.items.filter((it) => hit(it) && (kind === 'all' || it.kind === kind) && (src === 'all' || it.src === src));
        const page: DictSearchPage = {
          items: all.slice(start, start + limit),
          total: all.length,
          totalCapped: false,
          nextCursor: !text && start + limit < all.length ? String(start + limit) : null,
          mode: !text ? 'all' : short ? 'prefix' : 'contains',
          ...f.over,
        };
        return { status: 200, body: page };
      }
      // 연관(dictionaryGetRelated) — 상세 relations로 만든다(재검토 사유 없음)
      const rm = /^\/api\/v1\/dictionary\/([^/]+)\/([^/]+)\/related$/.exec(path);
      const rd = rm && f.details[`${rm[1]}/${decodeURIComponent(rm[2]!)}`];
      if (rd) {
        const R = rd.relations;
        const rows = [...R.words.items.map((x) => ['구성 단어', x] as const), ...R.terms.items.map((x) => ['이 항목을 쓰는 용어', x] as const), ...(R.domain ? [['도메인', R.domain] as const] : [])];
        return { status: 200, body: { items: rows.map(([relation, x]) => ({ relation, id: x.id, kind: x.kind, name: x.name, abbr: x.abbr, why: null })), total: rows.length, bad: 0, domainCandidates: [], at: '2026-12-01T00:00:00.000Z' } };
      }
      const m = /^\/api\/v1\/dictionary\/([^/]+)\/([^/]+)$/.exec(path);
      if (m) {
        const key = `${m[1]}/${decodeURIComponent(m[2]!)}`;
        f.gets.push(key);
        const r = take('item');
        if (r) return r;
        const d = f.details[key];
        return d ? { status: 200, body: d } : { status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다' } };
      }
      return auth.responder(url, init);
    },
  };
  return f;
}

/**
 * T-P2-103d: 사전 결과 표가 받은 행 수 — 가상화로 DOM에는 창 안 행만 있으므로 그린 행 + 위아래 여유 칸(행 높이 36 — jsdom은 배치가 없어 기본값)으로 센다.
 */
export function loadedRows(): number {
  const pad = [...document.querySelectorAll<HTMLElement>('#rows tr.vpad td')].reduce((t, td) => t + (parseFloat(td.style.height) || 0), 0);
  return document.querySelectorAll('#rows tr[data-id]').length + Math.round(pad / 36);
}

/** 결과 상자를 맞춰 스크롤(행 높이 36 — jsdom 기본값). 값을 넣을 수 있게 둔다(새 검색 때 화면이 맨 위로 되돌린다 — F-430) */
export function scrollRowsTo(px: number): void {
  const sc = document.querySelector('#rows')!.closest('.scroll') as HTMLElement;
  Object.defineProperty(sc, 'scrollTop', { configurable: true, writable: true, value: px });
  fireEvent.scroll(sc);
}

/**
 * F-426: 이어 받은 새 구간이 실제로 그려지는지 — 그 행(index)으로 스크롤한 뒤 그 자리부터 그려진 결과 행의 키를 순서대로.
 * loadedRows()는 여유 칸 높이로 건수를 복원하므로 행이 그려지지 않는 회귀를 놓칠 수 있다.
 */
export function drawnFrom(index: number): string[] {
  scrollRowsTo(index * 36);
  return [...document.querySelectorAll<HTMLElement>('#rows tr[data-id]')]
    .filter((tr) => Number(tr.getAttribute('aria-rowindex')) - 2 >= index)
    .map((tr) => tr.dataset.id ?? '');
}
