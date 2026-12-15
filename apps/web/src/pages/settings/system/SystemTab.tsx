/**
 * 설정 › 시스템 탭(SC-41) — 목업 settings.html 97 ~ 125줄. 설정 경로 가드(settings)를 지난 Admin만 그린다.
 * - 시스템 고르기(catalogListSystems — 상단 바 시스템은 바꾸지 않음, ?sys=<코드>로 고른 채 열기) · 설명 · [시스템 정보] · [시스템 등록]
 * - DBMS · 명명: DBMS 흐리게 · ‘버전 · 기본 스키마’ 읽기 전용 + 안내(046), 명명 템플릿(테이블 · PK · FK) 편집 → 저장 바 + 서버 미리보기(catalogPreviewNaming, 048)
 * - 데이터 타입 매핑 요약(typesGetSystemMap — 매핑 없음 빨강, 049) + 표준 사전 › 데이터 타입 링크
 * - 모델 확정 최종 승인: 계약은 시스템 단위(finalModel) — 체크 하나(052, 끄기의 기관 담당자 확인은 P4)
 * - 업무 영역 배지(없으면 ‘업무 영역이 없습니다’) + [추가] → 그 시스템의 시스템 홈 #new(053)
 * - 저장 바: ‘저장하지 않은 변경 n건 · 시스템’ · [되돌리기] · [저장](catalogUpdateSystem, If-Match rev) → ‘저장됨 · HH:MM’
 * - 시스템 상태(T-P4-105b): 고르기 목록은 설정 목록(systemLifeList — 사용 중지 · 삭제됨 꼬리표), [시스템 정보] 아래 시스템 정리(사용 중지 · 다시 사용 · 삭제(30일 보관) · 되살리기 · 영구 삭제),
 *   [영구 삭제한 시스템 코드] 줄 · [예약 풀기], 시스템 컬럼 두 체크(저장 바), 탭을 열 때 보관 기간이 끝난 삭제 시스템 자동 영구 삭제(SysLife.tsx)
 * 계약에 없어 그리지 않는 것: 컬럼 수(046 경고의 n — ‘—’) · [변경 보기].
 * [영향 미리보기](047) = D-159 ⑨에 따라 naming-preview API로(NamingImpact.tsx — T-P5-005). 시스템 컬럼 세트(T-P5-406 · PH-R05): [용어로 추가](051) · 빼기 = 바로 저장(SysColSet),
 * ‘제외할 테이블 유형’ = 저장 바(162).
 * 409 뒤 서버 값 확인 못 함은 시스템 컬럼 행에 표시한다(F-1511).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { SystemAdmin, SystemColumns } from '@neodb/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { System } from '@neodb/api-client';
import type { NamingTemplate } from '@neodb/domain';
import { namingTemplateErrors } from '@neodb/rules';
import { useApi } from '../../../context';
import { authRedirect } from '../../../session/authRedirect';
import { safeReturnTo } from '../../../session/returnTo';
import { Icon } from '../../../shell/icons';
import { useToast } from '../../../shell/Toast';
import { CatalogFail } from '../../system/CatalogFail';
import { identityEpochNow } from '../../../session/sessionIdentity';
import { putSystemInList, systemsKey, useAreas, useTypeMap } from '../../system/useCatalog';
import { SystemInfoDialog, SystemRegDialog } from './SystemDialogs';
import { useCurrentSystem } from '../../../shell/openedSystem';
import { josaM } from '../../system/areaRules';
import type { PendingAdminRequest } from '../org/orgApi';
import { NO_CONFIRMER, daysUntil, looseCanceledText, looseHint, looseMadeText } from '../org/orgRules';
import { ReasonDialog } from '../org/OrgTab';

/** 실패 응답 detail의 reason(409 no_confirmer 등) */
const reasonOf = (d: unknown): string | undefined => (d && typeof d === 'object' ? (d as { reason?: string }).reason : undefined);
import { DBMS_OPTIONS, T, namingChanges, previewLine, sysFailure, sysSavedToast, typeMapSummary, verSchema } from './sysRules';
import { valOf, type ColVal, type SysDrafts } from './sysDrafts';
import type { SyscolExcludable } from '@neodb/domain';
import { exclKey, exclOf } from './sysColsW2';
import { NamingImpactButton } from './NamingImpact';
import { LifeConfirm, ReservedRow, SystemColumnsRow, lifeFailure, refreshLife, sysAdminKey as sysAdminKeyOf, sysColumnsKey, sysColumnsQuery, useAutoPurge, useReservedCodes, useSystemAdmin, useSystemColumns } from './SysLife';
import { LIFE_DONE, colChanges, purgeDay, sysDesc, sysTag, type LifeKind } from './sysLifeRules';

const colValOf = (c: SystemColumns): ColVal => ({ hideInLogical: c.hideInLogical, codeTableRegOnly: c.codeTableRegOnly, excl: exclKey(c.excl) });

/**
 * 409 뒤 서버 값 다시 확인(D-154, TP4G6S1-01 · 02).
 * ① 409 전에 시작된 GET은 취소한다 — 늦게 끝나도 그 낡은 응답으로 판정하지 않는다(fetchQuery가 진행 중 GET을 재사용하지 않게)
 * ② 그 뒤 시스템 컬럼 조회가 실제로 성공할 때마다(이 다시 읽기 · 화면 재조회 · 재연결) 받은 값으로 verifyCols — 첫 다시 읽기가 실패해도 이후 성공이 이어진다.
 *    저장 응답을 캐시에 넣는 것(setQueryData, manual)은 조회가 아니므로 세지 않는다(저장 성공은 settleCols가 정리)
 * ③ 새 조회를 시작한다(실패해도 감시는 남아 이후 성공을 기다린다). 감시는 확인 · 되돌리기 · 버리기 · 저장 성공에서 끝난다(drafts.watchCols)
 */
async function reverifyCols(qc: ReturnType<typeof useQueryClient>, api: ReturnType<typeof useApi>, drafts: SysDrafts): Promise<void> {
  const key = sysColumnsKey();
  await qc.cancelQueries({ queryKey: key, exact: true });
  const hash = qc.getQueryCache().build(qc, { queryKey: key }).queryHash;
  drafts.watchCols(
    qc.getQueryCache().subscribe((ev) => {
      if (ev.type !== 'updated' || ev.query.queryHash !== hash || ev.action.type !== 'success' || ev.action.manual) return;
      drafts.verifyCols(colValOf(ev.action.data as SystemColumns));
    }),
  );
  await qc.fetchQuery({ ...sysColumnsQuery(api), staleTime: 0 }).catch(() => {});
}

/** 미리보기 표본 — 목업 105줄 ‘산출물기본 → 요구사항내역’ */
const SAMPLE = [{ entityStdName: 'DLVRBL', classSuffix: '_M', parents: ['RQRM_D'] }];
const NM_FIELDS = [
  ['table', '테이블'],
  ['pk', 'PK'],
  ['fk', 'FK'],
] as const;
const hhmm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function useSessionNav() {
  const nav = useNavigate();
  const loc = useLocation();
  return (r: { status: number; error: { code: string; message: string } }) => {
    const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search + loc.hash));
    void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
  };
}

function TypeMapRow({ code }: { code: string }) {
  const q = useTypeMap(code);
  const s = q.data ? typeMapSummary(q.data) : null;
  return (
    <div className="set-row">
      <div className="l">
        <b>데이터 타입 매핑</b>
        <span>논리 타입 · 축약명과 시스템별 물리 타입 규칙(길이 범위 → 타입)</span>
      </div>
      <div>
        <div className="caption u-mb-4" id="tm-sum">
          {s && (
            <>
              논리 타입 <b>{s.total}</b>개 (표준 {s.std} · 추가 · DBMS 전용 {s.add})
              {s.miss.length ? (
                <>
                  {' · '}
                  <span className="u-danger">
                    매핑 없음 {s.miss.length} — {s.miss.join(', ')}
                  </span>
                </>
              ) : (
                ' · 모두 매핑됨'
              )}{' '}
              · 정책 v{s.ver}
            </>
          )}
          {q.error ? <CatalogFail error={q.error} onRetry={() => void q.refetch()} /> : null}
        </div>
        <Link id="tm-link" to={`/datatypes?sys=${encodeURIComponent(code)}#map`}>
          표준 사전 › 데이터 타입 · 축약명에서 관리합니다
          <Icon name="ext" size={12} />
        </Link>
      </div>
      <div className="aside">
        <span>타입 등록 · 매핑은 DA가 바로 저장합니다(매핑은 담당 시스템 · 사유 · 감사 로그). 시스템을 등록하면 기본 매핑이 자동으로 생깁니다.</span>
        <span>새 시스템은 등록할 때 그 DBMS의 기본 규칙으로 시작합니다.</span>
      </div>
    </div>
  );
}

/**
 * 업무 영역 줄(BH-settings-053, 목업 299 ~ 303줄) — 그 시스템의 영역 배지(사용 중지는 ‘ · 사용 중지’). [추가]는 고른 시스템이 지금(상단 바) 시스템일 때만,
 * 다르면 ‘상단 바에서 (시스템)을 고른 뒤 시스템 홈에서 추가합니다’(새 영역은 상단 바에서 고른 시스템에 만든다)
 */
function AreasRow({ code, name, deleted = false }: { code: string; name: string; deleted?: boolean }) {
  // 삭제(30일 보관)한 시스템은 영역이 없고(영역이 없어야 삭제된다) 조회도 404 — 부르지 않는다(T-P4-105b)
  const q = useAreas(deleted ? null : code);
  const here = useCurrentSystem() === code;
  const all = q.data ?? [];
  return (
    <div className="set-row">
      <div className="l">
        <b>업무 영역</b>
        <span>새 영역은 시스템 홈에서 만듭니다</span>
      </div>
      <div className="flex u-wrap">
        <span id="sys-areas" className="flex u-wrap">
          {(q.data || deleted) &&
            (all.length ? (
              all.map((a) => (
                <span key={a.id} className="badge">
                  {a.name}
                  {a.off ? ' · 사용 중지' : ''}
                </span>
              ))
            ) : (
              <span className="caption muted">업무 영역이 없습니다</span>
            ))}
        </span>
        {here && (
          <Link className="btn ghost sm" id="sys-area-add" to={`/system?system=${encodeURIComponent(code)}#new`}>
            <Icon name="plus" />
            추가
          </Link>
        )}
        <span className="caption muted" id="sys-area-hint">
          {here ? '' : `상단 바에서 ${josaM(name, '을/를')} 고른 뒤 시스템 홈에서 추가합니다`}
        </span>
        {q.error ? <CatalogFail error={q.error} onRetry={() => void q.refetch()} /> : null}
      </div>
    </div>
  );
}

/** 고른 시스템 하나의 편집 — 시스템이 바뀌면 다시 마운트, 저장 전 편집값은 drafts에서 이어 받는다 */
function SystemPane({ system, drafts, onSaved, deleted = false, orgHold }: { system: System; drafts: SysDrafts; onSaved: (s: System, startEpoch: number) => void; deleted?: boolean; orgHold?: () => boolean }) {
  const api = useApi();
  const toast = useToast();
  const onSession = useSessionNav();
  const [nm, setNm] = useState<NamingTemplate>(() => drafts.get(system.code)?.nm ?? system.naming);
  const [fin, setFin] = useState(() => drafts.get(system.code)?.fin ?? system.finalModel);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string>('');
  const qc = useQueryClient();
  // 시스템 컬럼은 모든 시스템에서 같은 초안을 편집한다(BH-settings-050).
  const colsQ = useSystemColumns();
  const cv = useSyncExternalStore(drafts.subscribe, () => drafts.cols);
  const colsSaving = useSyncExternalStore(drafts.subscribe, () => drafts.colsSaving);
  // 409 뒤 서버 값을 아직 확인하지 못함 — 시스템 컬럼 행에 표시(F-1511), 다시 읽기 성공 · 되돌리기 · 버리기에서 사라진다
  const colsUnverified = useSyncExternalStore(drafts.subscribe, () => drafts.colsUnverified);
  useEffect(() => {
    if (colsQ.data && drafts.cols) drafts.editCols(colValOf(colsQ.data), drafts.cols);
  }, [drafts, colsQ.data]);
  const shownCols = cv ?? (colsQ.data ? colValOf(colsQ.data) : null);
  // 초안이 남았는데 캐시와 같다 = 409 뒤 다시 읽기가 실패해 서버 값을 확인하지 못한 마지막 입력(TP4FEG7-R01) — 요청 중이 아니면 1건으로 보여 저장 · 되돌리기를 남긴다
  const cn = colChanges(colsQ.data, cv) || (cv && colsQ.data && !colsSaving ? 1 : 0);
  const saveDisabled = busy || (cn > 0 && colsSaving);
  const sn = namingChanges(system.naming, nm) + (fin !== system.finalModel ? 1 : 0);
  const n = sn + cn;

  // 서버 미리보기 — 입력이 멈춘 뒤 300ms, 잘못된 패턴이면 부르지 않음(BH-settings-048)
  useEffect(() => {
    if (namingTemplateErrors(nm).length) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      void api.call('catalogPreviewNaming', { path: { code: system.code }, body: { template: nm, samples: SAMPLE }, signal: ac.signal }).then(
        (r) => {
          if (r.ok) setPreview(previewLine(r.data.rows, 'after'));
        },
        () => {},
      );
    }, 300);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [api, nm, system.code]);

  // 입력이 바뀔 때마다 마지막 입력을 설정 페이지의 초안(drafts)에 알린다 — 지울지(되돌림 · 요청 중이면 남김)는 drafts가 정한다(TP2405-R2-01).
  // 창 닫기 · 새로고침 · 이동 확인은 설정 페이지가 drafts로 한다
  useEffect(() => {
    drafts.edit(system.code, valOf(system), { nm, fin });
  }, [drafts, system, nm, fin]);
  // 끄기 요청 결과(확인 요청 · no_confirmer)로 초안의 끄기가 빠지면 이 폼의 체크도 맞춘다 — 요청을 보낸 폼이 닫혔다 다시 열린 경우 포함(TP4105-01)
  useEffect(() => drafts.onFin((c, v) => (c === system.code ? setFin(v) : undefined)), [drafts, system.code]);

  const revert = () => {
    setNm(system.naming);
    setFin(system.finalModel);
    drafts.revertCols();
    if (drafts.colsSaving) setSaved(null);
    toast(T.reverted, 'info');
  };
  // 최종 승인 끄기(켬 → 끔)는 느슨해지는 변경 — 사유를 받아 서버가 그 칸만 기관 담당자 확인 요청으로 만든다(BH-settings-052 · R-01, 목업 479 ~ 506줄)
  const loosen = system.finalModel && !fin;
  const [asking, setAsking] = useState(false);
  /** why = 확인 요청 사유(끄기일 때만) — 끄기인데 사유가 없으면 사유 창부터 */
  const save = async (why?: string) => {
    if (saveDisabled || !n) return;
    // 목업 saveAll R-01: 어느 탭에서 저장하든 모든 값을 먼저 검사 — 기관 탭의 범위 밖 운영 목표가 있으면 시스템 변경도 보내지 않는다(BH-settings-029 · TP5005-03)
    if (orgHold?.()) return;
    const bad = namingTemplateErrors(nm);
    if (bad.length) {
      toast(`저장하지 않았습니다 — 명명 템플릿 ${bad.map((b) => `${b.field.toUpperCase()}: ${b.reason}`).join(' · ')}`, 'danger');
      document.getElementById(`nm-${bad[0]!.field}`)?.focus();
      return;
    }
    if (loosen && why === undefined) return setAsking(true);
    // 시스템 컬럼 두 체크 — 모든 시스템 공통 설정이라 따로 저장(systemLifeUpdateColumns, If-Match rev)
    if (cn && colsQ.data && cv) {
      const cb: { hideInLogical?: boolean; codeTableRegOnly?: boolean; excl?: SyscolExcludable[] } = {};
      if (cv.hideInLogical !== colsQ.data.hideInLogical) cb.hideInLogical = cv.hideInLogical;
      if (cv.codeTableRegOnly !== colsQ.data.codeTableRegOnly) cb.codeTableRegOnly = cv.codeTableRegOnly;
      // ‘제외할 테이블 유형’(T-P5-406 · BH-settings-162) — 저장 바 한 건
      if (cv.excl !== undefined && cv.excl !== exclKey(colsQ.data.excl)) cb.excl = exclOf(cv.excl);
      // 캐시와 같은 초안(확인 못 한 마지막 입력, TP4FEG7-R01)은 두 값을 모두 보내 서버가 rev로 판정하게 한다
      if (cb.hideInLogical === undefined && cb.codeTableRegOnly === undefined && cb.excl === undefined)
        Object.assign(cb, { hideInLogical: cv.hideInLogical, codeTableRegOnly: cv.codeTableRegOnly });
      if (!drafts.submitCols(cv)) return;
      setBusy(true);
      const cr = await api.call('systemLifeUpdateColumns', { body: cb, headers: { 'If-Match': String(colsQ.data.rev) } });
      setBusy(false);
      if (!cr.ok) {
        // 실패 — 입력은 초안 그대로. 요청 중 되돌린 입력이 지금 서버 값과 같으면 그때 정리(TP4105b-R202)
        // F-1475(TP4105b-R303): 409(낡은 rev 등)면 캐시가 낡은 것 — 캐시와 비교해 지우지 않고 최신 서버 값을 다시 읽는다.
        // 다시 읽은 값이 오면 그 값과 그때의 마지막 입력을 직접 비교해 같을 때만 정리한다(TP4FEG7-03) —
        // 응답 전에 재조회가 이미 최신 값을 반영했으면 다시 읽어도 같은 데이터 참조라 편집 효과(editCols)가 다시 돌지 않는다
        const conflict = cr.status === 409;
        const cur = conflict ? undefined : qc.getQueryData<SystemColumns>(sysColumnsKey());
        // 409면 서버 값을 다시 확인할 때까지 ‘확인 못 함’ — 폼 재진입(F-1492) · 다음 저장 실패(F-1493)에서도 낡은 캐시와 비교하지 않는다
        drafts.failCols(cur ? colValOf(cur) : null, conflict);
        // TP4FEG7-R01 · F-1494: 실제 다시 읽기 결과(fetchQuery가 돌려준 값)로만 비교한다 — 타임스탬프 판정 없음.
        // 실패면 확인 못 한 채로 두고, 오프라인이면 연결된 뒤 끝난 재조회 결과로 판정한다
        if (conflict) void reverifyCols(qc, api, drafts);
        const x = sysFailure(cr, 'save');
        if (x.kind === 'session') return onSession(cr);
        if (x.kind === 'actor') return;
        toast(x.text, 'danger');
        return;
      }
      const hadDraft = drafts.cols !== null;
      const latest = qc.setQueryData<SystemColumns>(sysColumnsKey(), (cached) => cached && cached.rev > cr.data.rev ? cached : cr.data);
      drafts.settleCols(colValOf(latest ?? cr.data));
      if (!sn) {
        if (hadDraft) setSaved(hhmm());
        toast(sysSavedToast({}), 'success');
        return;
      }
    }
    const body: { naming?: NamingTemplate; finalModel?: boolean; why?: string } = {};
    if (namingChanges(system.naming, nm)) body.naming = nm;
    if (fin !== system.finalModel) body.finalModel = fin;
    if (loosen && why) body.why = why;
    setBusy(true);
    drafts.submit(system.code, valOf(system), { nm, fin });
    const ep = identityEpochNow(); // 시작한 계정 — 완료 때 바뀌었으면 공유 목록에 넣지 않음(TP2407f-R4-01)
    const r = await api.call('catalogUpdateSystem', { path: { code: system.code }, body, headers: { 'If-Match': String(system.rev) } });
    setBusy(false);
    setAsking(false);
    if (r.ok) {
      // 응답 = 지금 적용된 값 + adminRequest(이번 저장에서 확인 대기로 간 부분). 끄기는 확인될 때까지 적용 중 값(켬)이므로 폼도 적용 중 값으로
      const { adminRequest, ...applied } = r.data as System & { adminRequest?: PendingAdminRequest | null };
      // 초안 정리는 drafts가 — 응답 저장값 === 지금 마지막 입력일 때만 지운다. 그사이 탭 · 시스템을 바꿔 이 폼이 닫혔어도 같다
      // (TP2405-R1-02 · R2-01, 목업 settings.html 413 ~ 429 · 462). 열려 있는 폼은 새 저장값으로 다시 센다
      // 저장 결과의 목록 캐시 반영을 먼저 끝낸다 — 초안 정리 · 막힌 이동 처리와 분리(TP2405-R3-01)
      onSaved(applied, ep);
      drafts.settle(applied);
      // 끄기가 확인 요청으로 갔으면 끄기는 초안에서 뺀다 — 폼이 닫혔어도(뒤로가기 · 탭 전환) 공유 초안에 반영, 열린 폼은 onFin으로 체크를 맞춘다(TP4105-01)
      if (adminRequest && body.finalModel === false) drafts.dropFin(system.code, false, applied.finalModel);
      // 끄기만 확인 요청으로 갔으면 저장된 것이 없다 — ‘저장됨’ · 저장 알림은 실제로 저장된 칸이 있을 때만
      if (!adminRequest || body.naming) setSaved(hhmm());
      if (!adminRequest) toast(sysSavedToast(body), 'success');
      else {
        if (body.naming) toast(sysSavedToast({}), 'success');
        toast(looseMadeText(daysUntil(adminRequest.until, new Date())), 'info');
      }
      return;
    }
    drafts.fail(system.code);
    const x = sysFailure(r, 'save');
    if (x.kind === 'session') return onSession(r);
    if (x.kind === 'actor') return; // 행위자 거절 — 셸이 안내(TP3003-02)
    // 확인할 기관 담당자(나 말고)가 없으면 아무것도 저장하지 않았다 — 끄기는 편집값에서 뺀다(나머지 변경은 저장 바에 남김, 기관 탭 BH-settings-044와 같은 문구)
    if (loosen && r.status === 409 && r.error.code === 'CONFLICT_STATE' && reasonOf(r.error.detail) === 'no_confirmer') {
      drafts.dropFin(system.code, false, system.finalModel); // 폼이 닫혔어도 공유 초안에서 뺀다(TP4105-01)
      toast(NO_CONFIRMER, 'danger');
      return;
    }
    toast(x.text, 'danger');
  };

  return (
    <>
      <h3 className="set-sec first">DBMS · 명명</h3>
      <div className="set-row">
        <div className="l">
          <b>대상 DBMS</b>
          <span>타입 매핑·이름 길이·예약어 정책</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="sys-dbms">DBMS</label>
            <select className="input" id="sys-dbms" disabled aria-describedby="sys-ro" value={system.dbms} onChange={() => {}}>
              {DBMS_OPTIONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="sys-ver">버전 · 기본 스키마</label>
            <input className="input mono" id="sys-ver" readOnly aria-describedby="sys-ro" value={verSchema(system)} />
          </div>
        </div>
        <div className="aside">
          <span id="sys-ro">{T.ro}</span>
          <span className="warn">
            <Icon name="warn" size={12} />
            <span>
              명명 템플릿을 바꾸면 컬럼 <b className="mono">—</b>개의 타입 · 이름을 다시 점검해야 합니다.
            </span>
          </span>
          <NamingImpactButton code={system.code} template={nm} />
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>명명 템플릿</b>
          <span>표준 물리명과 분류어 접미로 이름 생성</span>
        </div>
        <div>
          <div className="field">
            <label htmlFor="nm-table">테이블</label>
            <input className="input mono" id="nm-table" value={nm.table} onChange={(e) => setNm({ ...nm, table: e.target.value })} />
          </div>
          <div className="field-row">
            {NM_FIELDS.slice(1).map(([k, l]) => (
              <div className="field" key={k}>
                <label htmlFor={`nm-${k}`}>{l}</label>
                <input className="input mono" id={`nm-${k}`} value={nm[k]} onChange={(e) => setNm({ ...nm, [k]: e.target.value })} />
              </div>
            ))}
          </div>
          <div className="card u-bg2">
            <div className="caption muted">미리보기 · 산출물기본 → 요구사항내역</div>
            <div className="mono" id="nm-prev">
              {preview || '—'}
            </div>
          </div>
        </div>
        <div className="aside">
          <span>다음 DDL 만들기 · 물리 반영부터 적용됩니다.</span>
        </div>
      </div>
      <h3 className="set-sec">타입 · 컬럼</h3>
      {/* 삭제(30일 보관)한 시스템의 타입 매핑 조회는 404 — 요약 줄을 그리지 않는다(되살리면 다시) */}
      {!deleted && <TypeMapRow code={system.code} />}
      <SystemColumnsRow
        cols={colsQ.data}
        unverified={colsUnverified}
        val={shownCols}
        onChange={(value) => {
          if (colsQ.data) drafts.editCols(colValOf(colsQ.data), value);
        }}
      />
      <h3 className="set-sec">결재 · 업무 영역</h3>
      <div className="set-row">
        <div className="l">
          <b>모델 확정 최종 승인</b>
          <span>이 시스템의 업무 영역별 모델 확정에 기관 담당자 승인 추가</span>
        </div>
        <div id="fin-model">
          <label className="flex u-mb-4">
            <input type="checkbox" id="fin-model-on" checked={fin} onChange={(e) => setFin(e.target.checked)} /> {system.name}의 모든 업무 영역
          </label>
        </div>
        <div className="aside">
          <span>저장하면 다음 확정 신청부터 적용됩니다.</span>
        </div>
      </div>
      <AreasRow code={system.code} name={system.name} deleted={deleted} />
      <div className={`setbar${n || saved ? ' show' : ''}`} id="setbar" role="region" aria-label="저장하지 않은 변경">
        <span id="sb-msg" aria-live="polite">
          {n ? (
            <span className="savest">
              <span className="sdot run" />
              저장하지 않은 변경 <b className="mono">{n}</b>건 · 시스템
            </span>
          ) : saved ? (
            <span className="savest">
              <span className="sdot ok" />
              저장됨 · {saved}
            </span>
          ) : null}
        </span>
        <span className="grow" />
        {n > 0 && (
          <>
            <button type="button" className="btn" id="sb-revert" title="저장하지 않은 변경을 마지막 저장값으로 되돌립니다" onClick={revert}>
              되돌리기
            </button>
            <button type="button" className="btn primary" id="sb-save" disabled={saveDisabled} onClick={() => void save()}>
              저장
            </button>
          </>
        )}
      </div>
      {asking && (
        <ReasonDialog
          kind="loose"
          hint={looseHint(`모델 확정 최종 승인 끔(${system.name})`)}
          busy={saveDisabled}
          onOk={(w) => void save(w)}
          onClose={() => {
            // 취소하면 아무것도 보내지 않는다 — 편집값은 저장 바에 남는다(기관 탭과 같은 문구, D-132 ③)
            setAsking(false);
            toast(looseCanceledText(n - 1), 'info');
          }}
        />
      )}
    </>
  );
}

export function SystemTab({ drafts, orgHold }: { drafts: SysDrafts; orgHold?: () => boolean }) {
  const loc = useLocation();
  // 저장하지 않은 편집(drafts)이 있는 채 떠나기 확인은 설정 페이지가 한다(TP2405-R1-01) — 탭 전환은 같은 경로라 묻지 않고 편집값을 남긴다
  const qc = useQueryClient();
  const api = useApi();
  const toast = useToast();
  const onSession = useSessionNav();
  useAutoPurge(); // 탭을 열 때 한 번 — 보관 기간이 끝난 삭제 시스템 자동 영구 삭제(BH-settings-147)
  const q = useSystemAdmin(); // 사용 중지 · 삭제됨 포함(BH-settings-045 · UX4-02)
  const reserved = useReservedCodes().data ?? [];
  const cur = useCurrentSystem(); // 등록 알림의 ‘(지금 시스템) 시스템 홈’ 단추 대상(BH-settings-064)
  const want = new URLSearchParams(loc.search).get('sys');
  const [picked, setPicked] = useState<string | null>(want);
  const [dlg, setDlg] = useState<'reg' | 'info' | null>(null);
  const [life, setLife] = useState<{ kind: LifeKind; code: string } | null>(null);
  const [lifeBusy, setLifeBusy] = useState(false);
  const admins = q.data;
  if (q.error) return <CatalogFail error={q.error} onRetry={() => void q.refetch()} />;
  if (!admins) return <div className="pad" aria-busy="true" />;
  const list = admins.map((a) => a.system);
  const live = admins.filter((a) => a.state !== 'deleted').map((a) => a.system); // 이름 겹침 판정(삭제 보관 중인 이름은 비어 있다)
  const selA = admins.find((a) => a.system.code === picked) ?? admins[0];
  const sel = selA?.system;
  /** 받은 시스템 하나를 목록 캐시에 넣는다(다시 읽지 않아도 고르기 · 표시가 맞게) — 변경을 시작한 계정 정체가 지금과 같을 때만(TP2407f-R4-01) */
  const put = (s: System, startEpoch: number) => {
    // 사용 중지 · 삭제(보관)한 시스템은 상단 목록에 없다 — 공용 목록 캐시에 넣지 않고 서버에서 다시 읽는다(TP4105b-03 · BH-settings-072)
    const st = admins.find((a) => a.system.code === s.code)?.state;
    if (st && st !== 'active') void qc.invalidateQueries({ queryKey: systemsKey(), exact: true });
    else putSystemInList(qc, s, startEpoch);
    // 설정 목록(고르기 상자)도 그 자리에서 — 다시 읽기를 기다리지 않게(초안 정리 · 저장 바가 새 저장값으로 센다). 계정이 바뀌었으면 무효화만(TP2407f-R4-01)
    if (startEpoch !== identityEpochNow()) void qc.invalidateQueries({ queryKey: sysAdminKeyOf() });
    else qc.setQueryData<SystemAdmin[]>(sysAdminKeyOf(), (xs) => (xs ? (xs.some((x) => x.system.code === s.code) ? xs.map((x) => (x.system.code === s.code ? { ...x, system: s } : x)) : [...xs, { system: s, state: 'active', deletedAt: null, deletedByName: null, purgeAt: null, areas: { live: [], total: 0 } }]) : xs));
  };
  /**
   * 시스템 정리 실행(목업 settings.html 363 ~ 400줄) — 다시 사용 · 되살리기는 바로, 사용 중지 · 삭제 · 영구 삭제는 확인 창(LifeConfirm) 뒤.
   * 실행 직전 권한 · 상태는 서버가 다시 본다(가드 + 재검사 — 403 · 409는 서버 문구 그대로). 성공하면 설정 목록 · 상단 목록 · 예약 목록을 다시 읽는다
   */
  const runLife = async (what: 'stop' | 'resume' | 'remove' | 'restore' | 'purge', a: SystemAdmin): Promise<boolean> => {
    const path = { code: a.system.code };
    const headers = { 'If-Match': String(a.system.rev) };
    const r =
      what === 'stop' ? await api.call('systemLifeStop', { path, headers })
      : what === 'resume' ? await api.call('systemLifeResume', { path, headers })
      : what === 'remove' ? await api.call('systemLifeRemove', { path, headers })
      : what === 'restore' ? await api.call('systemLifeRestore', { path, headers })
      : await api.call('systemLifePurge', { path, headers, body: { confirm: true } });
    refreshLife(qc);
    if (r.ok) return true;
    const x = lifeFailure(r);
    if (x.kind === 'session') onSession(r);
    else if (x.kind === 'toast') toast(x.text, 'danger');
    return false;
  };
  const revive = async (a: SystemAdmin) => {
    if (!(await runLife('restore', a))) return;
    setDlg(null);
    setPicked(a.system.code);
    toast(LIFE_DONE.revive(a.system.name), 'success');
  };
  const onTidy = async (kind: LifeKind | 'resume') => {
    if (!selA) return;
    if (kind === 'resume') {
      if (!(await runLife('resume', selA))) return;
      setDlg(null);
      toast(LIFE_DONE.resume(selA.system.name), 'success');
      return;
    }
    setDlg(null); // 창은 하나씩 — 확인 창의 취소는 [시스템 정보]로 돌아간다
    setLife({ kind, code: selA.system.code });
  };
  const lifeA = life ? admins.find((a) => a.system.code === life.code) : undefined;
  const lifeGo = async () => {
    if (!life || !lifeA || lifeBusy) return;
    setLifeBusy(true);
    const what = life.kind === 'off' ? 'stop' : life.kind === 'del' ? 'remove' : 'purge';
    const pd = purgeDay();
    const ok = await runLife(what, lifeA);
    setLifeBusy(false);
    setLife(null);
    if (!ok) return;
    const name = lifeA.system.name;
    if (life.kind === 'off') toast(LIFE_DONE.off(name), 'info');
    else if (life.kind === 'del') toast(LIFE_DONE.del(name, pd), 'info', [{ label: '되살리기', fn: () => void revive({ ...lifeA, state: 'deleted', system: { ...lifeA.system, rev: lifeA.system.rev + 1 } }) }]);
    else {
      setPicked(null);
      toast(LIFE_DONE.purge(name), 'info');
    }
  };
  return (
    <div className="pane on set-wrap" data-pane="sys">
      <div className="flex u-mb-12">
        <select className="input u-w-240" id="sys-pick" aria-label="설정할 시스템 고르기" value={sel?.code ?? ''} onChange={(e) => setPicked(e.target.value)}>
          {admins.map((a) => (
            <option key={a.system.code} value={a.system.code}>
              {a.system.name} · {a.system.code}
              {sysTag(a)}
            </option>
          ))}
        </select>
        <span className="caption muted" id="sys-desc">
          {selA ? sysDesc(selA) : ''}
        </span>
        <span className="grow" />
        {sel && (
          <button type="button" className="btn sm" id="sys-info" onClick={() => setDlg('info')}>
            시스템 정보
          </button>
        )}
        <button type="button" className="btn sm" id="sys-reg" onClick={() => setDlg('reg')}>
          <Icon name="plus" />
          시스템 등록
        </button>
      </div>
      {sel ? <SystemPane key={sel.code} system={sel} drafts={drafts} onSaved={put} deleted={selA?.state === 'deleted'} orgHold={orgHold} /> : <div className="caption muted">등록된 시스템이 없습니다 — [시스템 등록]으로 시작합니다</div>}
      <ReservedRow onSession={onSession} />
      {dlg === 'reg' && (
        <SystemRegDialog
          systems={live}
          taken={list.map((s) => s.code)}
          reserved={reserved.map((x) => x.code)}
          from={list.find((s) => s.code === cur)}
          onClose={() => setDlg(null)}
          onSession={onSession}
          onDone={(s, ep) => {
            setDlg(null);
            put(s, ep);
            setPicked(s.code);
          }}
        />
      )}
      {dlg === 'info' && sel && selA && (
        <SystemInfoDialog
          system={sel}
          systems={live}
          admin={selA}
          onTidy={(k) => void onTidy(k)}
          onRevive={() => void revive(selA)}
          onClose={() => setDlg(null)}
          onSession={onSession}
          onSaved={(s, ep) => {
            setDlg(null);
            put(s, ep);
          }}
        />
      )}
      {life && lifeA && (
        <LifeConfirm
          kind={life.kind}
          admin={lifeA}
          busy={lifeBusy}
          onOk={() => void lifeGo()}
          onCancel={() => {
            setLife(null);
            setDlg('info');
          }}
        />
      )}
    </div>
  );
}
