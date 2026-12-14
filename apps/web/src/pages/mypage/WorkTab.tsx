/**
 * 마이페이지 › 내 작업(T-P4-204 — 목업 mypage.html 57 ~ 60 · 스크립트 158 ~ 166줄, BH-mypage-035 ~ 037).
 * 내가 만든 결재 문서 · 엑셀 묶음 · 후보 등록 · 설정 · 관리 기록을 최신순 표(일시 · 구분 · 작업 · 상태 · [열기])로 모은다.
 * - 결재 문서 = 결재함 ‘내 신청’(useBoxList) · 엑셀 묶음 = dictBatchesList(who=me) · 후보 = candidatesList 중 내가 등록한 것 ·
 *   설정 · 관리 = 감사 로그 중 내가 한 것. 읽을 권한이 없는 목록(PERMS canNow — dict.view · audit.view)은 부르지 않는다.
 *   감사 로그를 볼 권한이 없는 사람의 설정 · 관리 기록은 서버에 ‘내 기록만’ 읽기가 없어 빠진다(BE 후속 — 보고).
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
      const r = await api.call('dictBatchesList', { query: { who: 'me', limit: LIMIT }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data.items;
    },
  });
  const cands = useQuery({
    queryKey: ['my', me.id, 'work', 'cands'],
    enabled: canDict,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('candidatesList', { query: { state: 'all', limit: LIMIT }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data.items;
    },
  });
  const audit = useQuery({
    queryKey: ['my', me.id, 'work', 'audit'],
    enabled: canAudit,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('auditLogListEvents', { query: { limit: LIMIT }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data.items;
    },
  });
  const qs = [docs, ...(canDict ? [batches, cands] : []), ...(canAudit ? [audit] : [])];
  const failed = qs.find((q) => q.isError);
  if (failed)
    return (
      <div className="banner danger" role="alert">
        <div className="grow">{failureSentence('불러오지 못했습니다', undefined)}</div>
        <button type="button" className="btn sm" onClick={() => qs.forEach((q) => q.isError && void q.refetch())}>
          다시 시도
        </button>
      </div>
    );
  const ready = qs.every((q) => q.data !== undefined);
  const w: WorkRow[] = [];
  if (ready) {
    for (const d of docs.data!.items) w.push({ key: `d:${d.id}`, at: d.createdAt, g: TYPE_NAME[d.type], t: d.title, id: d.id, st: STEP_NAME[d.step] ?? d.step, href: `/approvals?box=mine&doc=${encodeURIComponent(d.id)}` });
    for (const b of batches.data ?? [])
      w.push({
        key: `b:${b.id}`,
        at: b.createdAt,
        g: '엑셀 묶음',
        t: `${b.fileName} · ${DICT_BATCH_KIND_NAME[b.kind as DictBatchKind] ?? b.kind} ${b.rowsTotal}행`,
        id: b.no,
        st: `${b.state}${holdOf(b)}`,
        href: `/uploads?b=${encodeURIComponent(b.id)}`,
      });
    for (const c of (cands.data ?? []).filter((x) => x.createdBy.id === me.id))
      w.push({ key: `c:${c.id}`, at: c.createdAt, g: '후보 등록', t: `${KIND_LABEL[c.kind]} '${c.name}'`, st: STATE_LABEL[c.state], href: `/candidates?c=${encodeURIComponent(c.id)}` });
    for (const a of (audit.data ?? []).filter((x) => x.actor.id === me.id)) w.push({ key: `a:${a.id}`, at: a.at, g: '설정·관리', t: `${a.act} · ${a.target}`, st: '기록됨', href: '/audit' });
    w.sort(byNewest);
  }
  return (
    <>
      <div className="caption muted u-mb-8">
        내가 만든 결재 문서·엑셀 묶음·후보 등록·설정 변경을 시간순으로 모았습니다. 지금 내 차례인 결재는 <Link to="/approvals">결재함</Link>에 있습니다.
      </div>
      <table className="tbl" aria-busy={!ready || undefined}>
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
          {ready &&
            (w.length ? (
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
            ) : (
              <tr className="er first">
                <td colSpan={5} className="caption muted u-tc u-p-24">
                  아직 작업이 없습니다
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </>
  );
}
