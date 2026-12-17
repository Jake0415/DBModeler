/**
 * 모델 화면 쪽 표준 판정(PN-33 · LG-R03 · DG-R04 표준 부분) — 판정은 서버 것만(stdAlignList?entityId= · stdAlignJudgeNames).
 * - 열린 엔터티의 속성 상태 점(목업 model.html 992줄 dot-i s-<상태>) · 속성 상세 [표준 맞추기](1032줄 — &e=&a=&back=)
 * - 이름 입력이 멈춘 뒤 한 번 판정(최대 50개 — 한 칸이라 1개) · 조회 전용이면 부르지 않음
 * - 표준 맞추기에서 돌아오면 남은 할 일 · 다음 단계 안내(목업 2788 ~ 2795줄) — 이동 상태(stdApplied)로 받는다(sessionStorage 쓰지 않음)
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { STD_JUDGE_LABEL, STD_REASON_LABEL, JUDGE_NAMES_MAX } from '@neodb/domain';
import { useApi } from '../../context';
import { useToast } from '../../shell/Toast';
import { useArea } from '../ddl/AreaHead';
import { judgeNames, listStd, type StdAlignJudgeRow, type StdAlignRow } from './port';
import { ST_LOOK } from './rules';
import { judgedFresh, judgeWaits, type Judged } from '../../shell/objTreeRows';

export const JUDGE_DELAY_MS = 500;

/** 열린 엔터티의 판정 행(속성 · 테이블명) — itemId → 행. 투영이 없거나 실패하면 빈 표 */
/**
 * sigs = 지금 문서 속성의 판정 입력 지문(grid docSigs). 행의 지문이 그와 다르면(worker가 아직 못 따라온 옛 판정) 그 행은 쓰지 않고(호출 쪽은 문서 표시로),
 * 따라올 때까지 3초마다 다시 읽는다 — 같은 입력으로 최대 5번(표 보기 · 트리와 같은 규칙 — F-769 · TPG6F36-01 · T-P5-G6F4). 지문이 바뀌면 다시 센다.
 */
const ENTITY_JUDGE_POLL_MS = 3_000;
const ENTITY_JUDGE_TRIES = 5;
const rowSig = (r: StdAlignRow): string | undefined => (r as { sig?: string }).sig;
const staleRow = (r: StdAlignRow, sigs: ReadonlyMap<string, string> | null | undefined): boolean => {
  const s = rowSig(r), now = sigs?.get(r.itemId);
  return s !== undefined && now !== undefined && s !== now;
};
/** 판정 행 → 트리와 같은 판정 모양(상태 · 판정 입력 지문 · 판정한 이름) */
const judgedOf = (r: StdAlignRow): Judged => {
  const sig = rowSig(r);
  return { s: r.s, name: r.name, ...(sig !== undefined ? { sig } : {}) };
};
type JudgeAttr = { id: string; name: string };
/** 쓸 수 있는 행인가 — 지금 속성을 알면 트리와 같은 규칙(지문, 없으면 이름 — TP5G6F4-03), 모르면 지문만 */
const freshRow = (r: StdAlignRow, sigs: ReadonlyMap<string, string> | null | undefined, byId: ReadonlyMap<string, JudgeAttr> | null): boolean => {
  const a = byId?.get(r.itemId);
  return a ? judgedFresh(a, judgedOf(r), sigs) : !staleRow(r, sigs);
};
/**
 * 아직 기다리는가 — attrs(판정이 있어야 할 지금 엔터티 속성)를 알면 행이 빠졌거나 입력이 다른 속성이 있을 때(트리 judgedWaiting과 같은 judgeWaits — TP5G6F4-01),
 * 모르면 지문이 다른 행이 있을 때
 */
export function entityJudgeWaits(rows: readonly StdAlignRow[], sigs: ReadonlyMap<string, string> | null | undefined, attrs: readonly JudgeAttr[] | null | undefined): boolean {
  if (!attrs) return rows.some((r) => staleRow(r, sigs));
  const byItem = new Map(rows.map((r) => [r.itemId, judgedOf(r)]));
  return attrs.some((a) => judgeWaits(a, byItem.get(a.id), sigs));
}
export function useEntityJudge(areaId: string, ver: number, entityId: string | null, sigs?: ReadonlyMap<string, string> | null, attrs?: readonly JudgeAttr[] | null): ReadonlyMap<string, StdAlignRow> {
  const api = useApi();
  const sigRef = useRef(sigs);
  sigRef.current = sigs;
  const attrRef = useRef(attrs);
  attrRef.current = attrs;
  const sigKey = sigs ? [...sigs].map(([k, v]) => `${k}:${v}`).sort().join('|') : '';
  // 판정 입력(속성 id · 이름)이 바뀌면 새 열쇠 — 재조회 상한도 다시 센다(트리 열쇠와 같은 방식)
  const attrKey = attrs ? attrs.map((a) => `${a.id}/${a.name}`).join('|') : '';
  const q = useQuery<StdAlignRow[]>({
    queryKey: ['std-align', 'entity', areaId, ver, entityId ?? '', sigKey, attrKey],
    enabled: !!entityId,
    // 지문이 바뀌어 새 열쇠를 읽는 동안 앞 판정을 그대로 둔다(옛 행은 아래에서 거른다).
    // 영역 · 버전 · 엔터티가 같을 때만 — 다른 엔터티면 속성 ID가 겹쳐도 앞 판정을 넘기지 않는다(F-1720 · TP5G6F4-02)
    placeholderData: (prev, prevQ) => {
      const k = prevQ?.queryKey;
      return k && k[2] === areaId && k[3] === ver && k[4] === (entityId ?? '') ? prev : undefined;
    },
    // 행이 없거나 입력이 지금과 다른 속성이 있으면 3초마다 — 실패한 조회도 세어 상한에서 멈춘다
    refetchInterval: (qq) => {
      const st = qq.state;
      if (!st.data || st.dataUpdateCount + st.errorUpdateCount >= ENTITY_JUDGE_TRIES) return false;
      return entityJudgeWaits(st.data, sigRef.current, attrRef.current) ? ENTITY_JUDGE_POLL_MS : false;
    },
    queryFn: async ({ signal }) => {
      const r = await listStd(api, areaId, ver, { entityId: entityId!, limit: 500 }, signal);
      return r.ok ? r.data.items : [];
    },
  });
  const byId = attrs ? new Map(attrs.map((a) => [a.id, a])) : null;
  return new Map((q.data ?? []).filter((r) => freshRow(r, sigs, byId)).map((r) => [r.itemId, r]));
}

/** 속성 상태 점 — 서버 판정 상태(없으면 빈 칸) */
export function StdDot({ row }: { row?: StdAlignRow | undefined }) {
  if (!row) return null;
  const label = STD_JUDGE_LABEL[row.st];
  return (
    <span className={`dot-i s-${row.s}`} title={`${label}${row.reason ? ` — ${STD_REASON_LABEL[row.reason]}` : ''}`} data-st={row.st}>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** 표준 맞추기 주소 — 맥락(엔터티 · 속성) + 돌아올 주소(모델, 그 엔터티에 초점) */
export const stdUrl = (areaId: string, entityId?: string, attrId?: string): string => {
  const a = encodeURIComponent(areaId);
  const ctx = entityId ? `&e=${encodeURIComponent(entityId)}${attrId ? `&a=${encodeURIComponent(attrId)}` : ''}` : '';
  const back = `/model?area=${areaId}${entityId ? `&focus=${entityId}` : ''}`;
  return `/standardize?area=${a}&f=todo${ctx}&back=${encodeURIComponent(back)}`;
};

/** 주소의 영역(모델 화면 ?area=) · 그 작업 버전 */
function useUrlArea(): { areaId: string | null; ver: number | null; edit: boolean } {
  const loc = useLocation();
  const areaId = new URLSearchParams(loc.search).get('area');
  const a = useArea(areaId);
  return { areaId, ver: a.data?.version.ver ?? null, edit: a.data?.version.state === 'edit' };
}

/** 이름 입력 즉시 판정 — 입력이 멈춘 뒤 한 번. enabled = 지금 편집할 수 있음(조회 전용이면 부르지 않음) */
export function useNameJudge(entityId: string, name: string, enabled: boolean): StdAlignJudgeRow | null {
  const api = useApi();
  const { areaId, ver, edit } = useUrlArea();
  const [row, setRow] = useState<StdAlignJudgeRow | null>(null);
  const q = name.trim();
  useEffect(() => {
    setRow(null);
    if (!enabled || !edit || !areaId || ver === null || !q) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      void judgeNames(api, areaId, ver, [{ entityId, name: q }].slice(0, JUDGE_NAMES_MAX), ac.signal).then((r) => {
        if (!ac.signal.aborted && r.ok) setRow(r.data.items[0] ?? null);
      });
    }, JUDGE_DELAY_MS);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [api, areaId, ver, edit, entityId, q, enabled]);
  return row;
}

/** 즉시 판정 한 줄 — 상태 배지 + 제안(용어 · 약어) 또는 까닭 */
export function JudgeLine({ row }: { row: StdAlignJudgeRow }) {
  const p = row.proposal;
  return (
    <span className="caption attr-judge nopan nodrag" role="status" id="attr-judge">
      <span className={`badge ${ST_LOOK[row.st].badge}`.trim()}>{STD_JUDGE_LABEL[row.st]}</span> {p ? `${p.name} · ${p.phys}` : row.reason ? STD_REASON_LABEL[row.reason] : ''}
      {row.cand ? ` · ‘${row.cand}’ 미등록` : ''}
    </span>
  );
}

export interface StdApplied {
  area: string;
  todo: number;
  have: number;
  unreg: number;
  rule: number;
  req: number;
}

const isApplied = (v: unknown): v is StdApplied => {
  const o = v as Partial<StdApplied> | null;
  return !!o && typeof o === 'object' && typeof o.area === 'string' && ['todo', 'have', 'unreg', 'rule', 'req'].every((k) => Number.isInteger((o as Record<string, unknown>)[k]));
};

/** 남은 할 일 안내 문구 · 다음 단계(목업 2788 ~ 2795줄) */
export function nextNote(s: StdApplied): { text: string; next: 'check' | 'std' | 'rule' | 'wiz' } {
  const left = s.todo;
  if (!left) return { text: '표준 맞추기에 남은 할 일이 없습니다 — 모델 검증으로 넘어가세요', next: 'check' };
  const next = s.have ? 'std' : left === s.rule ? 'rule' : 'wiz';
  const parts = [s.have ? `사전에 있음 ${s.have}` : '', s.unreg ? `미등록 단어 ${s.unreg}` : '', s.rule ? `검수 기준 위반 ${s.rule}` : '', s.req ? `신청 중 ${s.req}` : ''].filter(Boolean).join(' · ');
  const tail =
    next === 'rule' ? `검수 기준 위반 ${s.rule}건 — 이름을 고치거나 예외로` : next === 'std' ? '사전에 있는 용어는 표준 맞추기에서 바로 적용합니다' : '사전에 없는 용어는 용어 자동분석에서 만들어 신청합니다';
  return { text: `남은 할 일 ${left}건${parts ? `(${parts})` : ''} — ${tail}`, next };
}

/** 모델 화면에서 한 번 — 이동 상태의 stdApplied(이 영역)를 보고 다음 단계 안내 토스트 */
export function useStdReturnNote(areaId: string | null): void {
  const loc = useLocation();
  const nav = useNavigate();
  const toast = useToast();
  const done = useRef<string | null>(null);
  useEffect(() => {
    const st = loc.state as { stdApplied?: unknown } | null;
    if (!areaId || !st || !isApplied(st.stdApplied) || st.stdApplied.area !== areaId) return;
    // flash를 지우는 replace 이동(FlashFromNav)이 같은 결과를 다시 실어 오므로 내용으로 한 번만
    const sig = JSON.stringify(st.stdApplied);
    if (done.current === sig) return;
    done.current = sig;
    const n = nextNote(st.stdApplied);
    const a = encodeURIComponent(areaId);
    const acts =
      n.next === 'rule'
        ? [{ label: '검수 기준 위반 보기', fn: () => void nav(`/standardize?area=${a}&f=rule`) }]
        : n.next === 'std'
          ? [{ label: '표준 맞추기로 돌아가기', fn: () => void nav(`/standardize?area=${a}&f=todo`) }]
          : undefined;
    setTimeout(() => toast(n.text, n.next === 'check' ? 'success' : 'info', acts), 0);
  }, [areaId, loc.key, loc.state, nav, toast]);
}
