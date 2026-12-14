/**
 * 마이페이지 › 내 작업(T-P4-204 — 목업 mypage.html 57 ~ 60 · 스크립트 158 ~ 166줄, BH-mypage-035 ~ 037).
 * 내가 만든 결재 문서 · 엑셀 묶음 · 후보 등록 · 설정 · 관리 기록을 최신순 표(일시 · 구분 · 작업 · 상태 · [열기])로 모은다.
 * - 결재 문서 = 결재함 ‘내 신청’(useBoxList) · 엑셀 묶음 = dictBatchesList(who=me) · 후보 = candidatesList 중 내가 등록한 것 ·
 *   설정 · 관리 = 감사 로그 중 내가 한 것. 읽을 권한이 없는 목록(PERMS canNow — dict.view · audit.view)은 부르지 않는다.
 *   감사 로그를 볼 권한이 없는 사람의 설정 · 관리 기록은 서버에 ‘내 기록만’ 읽기가 없어 빠진다(BE 후속 — 보고).
 * - 수정 1(TP4204-02 · 03): 목록은 다음 쪽까지 이어 읽고(상한에 닿으면 #work-more 안내), 후보는 내가 등록한 사용처마다 한 행(workSource).
 * - 수정 2(재리뷰 1 R01 · R02): 사용처가 1개인 남의 후보도 상세를 읽고, 후보 목록 · 상세 실패는 후보 자리(#work-cand-error)에만 알린다(다른 행 유지).
 * - 수정 3(재리뷰 2 R201): 출처마다 자기 응답이 오면 행을 그린다 — 후보를 처음 읽거나 다시 읽는 동안(pending)에도 결재 · 엑셀 · 감사 행은 남고,
 *   후보 자리에는 로딩 표시(#work-cand-loading — 읽는 중에는 오류 안내를 지운다).
 * - 제목 · 파일명 · 이름 · 감사 대상은 글자로만(React 텍스트).
 */
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { DICT_BATCH_KIND_NAME, type DictBatchKind } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { failureSentence } from '../../session/failure';
import { STEP_NAME, TYPE_NAME, fmtAt } from '../approvals/apprRules';
import { useBoxList } from '../approvals/useAppr';
import { KIND_LABEL, STATE_LABEL } from '../candidates/candRules';
import type { CandPlace } from '@neodb/api-client';
import { candRowsOf, collectPages, mapLimited, mayHaveMine, placeText, type CandRow } from './workSource';

export interface WorkRow {
  key: string;
  at: string;
  g: string;
  t: string;
  id?: string;
  st: string;
  href: string;
}

const LIMIT = 100;
/** 감사 로그 한 쪽(서버 최대 200) */
const AUDIT_LIMIT = 200;
/** 목록마다 이어 읽는 최대 쪽 수 — 넘으면 안내(#work-more) */
const MAX_PAGES = 5;
/** 후보 상세를 동시에 읽는 수 */
const DETAIL_PARALLEL = 4;

/** 묶음의 보류 남은 행(목업 app.js batchHoldLeft — 임시 저장 · 취소는 없음) */
const holdOf = (b: { state: string; holdLeft: number }) => (b.holdLeft && b.state !== '임시 저장' && b.state !== '취소' ? ` · 보류 ${b.holdLeft} 남음` : '');

/** 최신순(같으면 그대로) — 시각이 없는 것은 맨 뒤 */
export const byNewest = (a: WorkRow, b: WorkRow): number => (b.at || '0').localeCompare(a.at || '0');

class ListError extends Error {
  constructor(
    readonly status: number,
    readonly error: { code: string; message: string },
  ) {
    super(error.message);
  }
}

export function WorkTab() {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const canDict = canNow(me, 'dict.view', today);
  const canAudit = canNow(me, 'audit.view', today);
  const docs = useBoxList('mine');
  const batches = useQuery({
    queryKey: ['my', me.id, 'work', 'batches'],
    enabled: canDict,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      return collectPages(async (cursor) => {
        const r = await api.call('dictBatchesList', { query: { who: 'me', limit: LIMIT, ...(cursor ? { cursor } : {}) }, signal });
        if (!r.ok) throw new ListError(r.status, r.error);
        return r.data;
      }, MAX_PAGES);
    },
  });
  const cands = useQuery({
    queryKey: ['my', me.id, 'work', 'cands'],
    enabled: canDict,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const all = await collectPages(async (cursor) => {
        const r = await api.call('candidatesList', { query: { state: 'all', limit: LIMIT, ...(cursor ? { cursor } : {}) }, signal });
        if (!r.ok) throw new ListError(r.status, r.error);
        return r.data;
      }, MAX_PAGES);
      // 사용처(등록자 · 엔터티 · 속성)는 상세에만 있다 — 내 사용처가 있을 수 있는 후보만 읽는다.
      // 재리뷰 1 R02: 상세 하나가 실패해도 나머지 행은 살린다 — 실패 수만 세어 후보 자리에 안내(내가 만든 후보는 이름만으로 한 행)
      let failed = 0;
      const rows = await mapLimited(all.items.filter((c) => mayHaveMine(c, me.id)), DETAIL_PARALLEL, async (c): Promise<CandRow[]> => {
        let places: CandPlace[] | null = null;
        try {
          const r = await api.call('candidatesGet', { path: { id: c.id }, signal });
          if (r.ok) places = r.data.places;
          else if (r.status !== 404) failed++;
        } catch (e) {
          if (signal.aborted) throw e;
          failed++;
        }
        return candRowsOf(c, places, me.id);
      });
      return { items: rows.flat(), more: all.more, failed };
    },
  });
  const audit = useQuery({
    queryKey: ['my', me.id, 'work', 'audit'],
    enabled: canAudit,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      // 기간 = 전체(목업은 모든 기록) — 기본(최근 30일)이면 그 전 내 기록이 빠진다
      return collectPages(async (cursor) => {
        const r = await api.call('auditLogListEvents', { query: { limit: AUDIT_LIMIT, period: 'all', ...(cursor ? { cursor } : {}) }, signal });
        if (!r.ok) throw new ListError(r.status, r.error);
        return r.data;
      }, MAX_PAGES);
    },
  });
  // 후보는 따로 — 실패해도 다른 목록의 행은 보이고 후보 자리에만 안내(재리뷰 1 R02)
  const qs = [docs, ...(canDict ? [batches] : []), ...(canAudit ? [audit] : [])];
  const failed = qs.find((q) => q.isError);
  // 재리뷰 2 R201: 후보 쿼리의 상태(처음 로딩 · 다시 시도 대기 = pending)는 후보 자리에만 — 다른 출처의 행은 자기 응답으로 그린다.
  // 읽는 중(처음 · 다시 시도)에는 오류 안내를 지우고 로딩 표시, 읽기가 끝난 뒤 목록 실패 · 상세 일부 실패면 오류 안내.
  // F-1473(재리뷰 3 R302): 오프라인에서 다시 시도하면 쿼리가 대기(paused — isFetching=false, 오류도 지워짐)가 된다 — 대기도 ‘읽는 중’으로 본다(ErrorPage TP4FEG6-01과 같게)
  const candWaiting = cands.fetchStatus !== 'idle';
  const candLoading = canDict && candWaiting;
  const candFailed = canDict && !candWaiting && (cands.isError || (cands.data?.failed ?? 0) > 0);
  // F-1472(재리뷰 1 R03): 읽을 권한(PERMS canNow)이 없는 출처는 같은 계정 캐시가 남아 있어도 행 · 잘림 안내에 쓰지 않는다
  const batchData = canDict ? batches.data : undefined;
  const candData = canDict ? cands.data : undefined;
  const auditData = canAudit ? audit.data : undefined;
  if (failed)
    return (
      <div className="banner danger" role="alert">
        <div className="grow">{failureSentence('불러오지 못했습니다', undefined)}</div>
        <button type="button" className="btn sm" onClick={() => qs.forEach((q) => q.isError && void q.refetch())}>
          다시 시도
        </button>
      </div>
    );
  // 후보 첫 조회가 끝나면 빈 표도 표시한다. 재조회 · 재시도 중에는 이전 표를 유지한다.
  const canShowEmpty = qs.every((q) => q.data !== undefined) && (!canDict || cands.isFetched);
  const busy = qs.some((q) => q.data === undefined) || candLoading;
  const w: WorkRow[] = [];
  for (const d of docs.data?.items ?? []) w.push({ key: `d:${d.id}`, at: d.createdAt, g: TYPE_NAME[d.type], t: d.title, id: d.id, st: STEP_NAME[d.step] ?? d.step, href: `/approvals?box=mine&doc=${encodeURIComponent(d.id)}` });
  for (const b of batchData?.items ?? [])
    w.push({
      key: `b:${b.id}`,
      at: b.createdAt,
      g: '엑셀 묶음',
      t: `${b.fileName} · ${DICT_BATCH_KIND_NAME[b.kind as DictBatchKind] ?? b.kind} ${b.rowsTotal}행`,
      id: b.no,
      st: `${b.state}${holdOf(b)}`,
      href: `/uploads?b=${encodeURIComponent(b.id)}`,
    });
  // 목업 161줄 — 내가 등록한 사용처마다 한 행 ‘종류 '이름' · 엔터티.속성’(다시 읽는 중에는 지난 결과를 그대로 — 결과가 오면 통째로 바뀌어 겹치지 않는다)
  (candData?.items ?? []).forEach(({ cand: c, place: l }, i) =>
    w.push({ key: `c:${c.id}:${i}`, at: l?.at ?? c.createdAt, g: '후보 등록', t: `${KIND_LABEL[c.kind]} '${c.name}'${l ? ` · ${placeText(l)}` : ''}`, st: STATE_LABEL[c.state], href: `/candidates?c=${encodeURIComponent(c.id)}` }),
  );
  for (const a of (auditData?.items ?? []).filter((x) => x.actor.id === me.id)) w.push({ key: `a:${a.id}`, at: a.at, g: '설정·관리', t: `${a.act} · ${a.target}`, st: '기록됨', href: '/audit' });
  w.sort(byNewest);
  // 상한까지 읽고도 남은 목록 — 그 전 작업이 빠졌을 수 있다(빈 목록으로 오도하지 않게)
  const cut = ([[batchData, '엑셀 묶음'], [candData, '후보 등록'], [auditData, '설정·관리']] as const).filter(([d]) => d?.more).map(([, n]) => n);
  return (
    <>
      <div className="caption muted u-mb-8">
        내가 만든 결재 문서·엑셀 묶음·후보 등록·설정 변경을 시간순으로 모았습니다. 지금 내 차례인 결재는 <Link to="/approvals">결재함</Link>에 있습니다.
      </div>
      {candLoading && (
        <div className="caption muted u-mb-8" id="work-cand-loading" role="status">
          후보 등록 기록을 불러오는 중…
        </div>
      )}
      {candFailed && (
        <div className="banner danger u-mb-8" id="work-cand-error" role="alert">
          <div className="grow">{failureSentence('후보 등록 기록 일부를 불러오지 못했습니다', undefined)}</div>
          <button type="button" className="btn sm" onClick={() => void cands.refetch()}>
            다시 시도
          </button>
        </div>
      )}
      {cut.length > 0 && (
        <div className="caption muted u-mb-8" id="work-more" role="note">
          목록이 길어 최근 항목까지만 모았습니다({cut.join(' · ')}). 그 전 작업은 각 화면에서 찾아보세요.
        </div>
      )}
      <table className="tbl" aria-busy={busy || undefined}>
        <thead>
          <tr>
            <th>일시</th>
            <th>구분</th>
            <th>작업</th>
            <th>상태</th>
            <th aria-label="열기" />
          </tr>
        </thead>
        <tbody id="work-body">
          {w.length ? (
            w.map((x) => (
              <tr key={x.key}>
                <td className="mono">{x.at ? fmtAt(x.at) : '—'}</td>
                <td>
                  <span className="badge">{x.g}</span>
                </td>
                <td>
                  {x.t}
                  {x.id ? (
                    <>
                      {' '}
                      <span className="mono caption">{x.id}</span>
                    </>
                  ) : null}
                </td>
                <td className="caption">{x.st}</td>
                <td>
                  <Link to={x.href} aria-label={`${x.g} ${x.t} 열기`}>
                    열기
                  </Link>
                </td>
              </tr>
            ))
          ) : canShowEmpty ? (
            <tr className="er first">
              <td colSpan={5} className="caption muted u-tc u-p-24">
                아직 작업이 없습니다
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </>
  );
}
