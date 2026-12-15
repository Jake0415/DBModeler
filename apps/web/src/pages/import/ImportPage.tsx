/**
 * DDL 가져오기(SC-36 · RV-R01 · RV-R03) — 목업 docs/ux/mockups/import.html. 경로 /import?system=<코드>[&area=<들어온 영역>].
 * ① DDL 붙여넣기 · .sql 파일 · 예시 → [읽기] = @neodb/rules parseDdl(서버와 같은 함수, 방언 = 시스템 DBMS)로 바로 미리보기 · 오류 줄(누구나).
 * ② [가져오기] = 서버 올리기(modelImportsUploadDdl — 대상 · 영역과 함께) → 계획(modelImportsGetPlan). 건너뜀 · 되살림 · 제외 · 막음이 있으면 표에 덧입혀 멈추고
 *    다시 누르면 그 계획으로 반영(modelImportsCommit), 없으면 바로 반영. ③ 완료 화면 · 가져오기 이력 · 가져오기 취소는 엑셀 가져오기와 같은 조각(Done).
 * 권한 = canUser 하나(model.edit · 새 영역이면 area.create) — 모델러가 아니면 조회 전용 띠 + [가져오기] 흐리게(읽기 · 미리보기는 됨). 서버 403 · 409는 응답대로 안내.
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { Area, ModelImport, ModelImportCommitResult, ModelImportPlan, System } from '@neodb/api-client';
import { formatMessage, type DdlDialect } from '@neodb/domain';
import { canUser, parseDdl } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { meToActor, rulesCtxFor } from '../../session/access';
import { failureSentence } from '../../session/failure';
import { Icon } from '../../shell/icons';
import { useOpenedSystem } from '../../shell/openedSystem';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { deniedSystem, forbiddenPath } from '../../session/authRedirect';
import { useIdentityEpoch } from '../../session/sessionIdentity';
import { useArea } from '../ddl/AreaHead';
import { CatalogFail, NEED_SCOPE, SCOPE_WHAT } from '../system/CatalogFail';
import { CatalogError, useAreas, useSystem, useSystems } from '../system/useCatalog';
import { DoneCard, History } from '../import-excel/Done';
import { reqSysText, T as XT } from '../import-excel/importRules';
import { useImportFail } from '../import-excel/useImportFail';
import { DEFAULT_AREA_NAME, PASTE_NAME, SAMPLE, T, areaOption, areaReason, checkOf, fileProblem, footOf, isBinary, planCounts, readOnlyText, viewOf, type View } from './importDdl';

export const IMPORT_TITLE = 'DDL 가져오기 · NeoDB';
/** 가져오기 취소 끝 안내(엑셀 가져오기와 같은 문구) */
const UNDO_DONE = XT.undoDone;
const isScope403 = (e: unknown): boolean => e instanceof CatalogError && e.status === 403 && e.error.code === 'FORBIDDEN_SCOPE';

/**
 * 경로 /import — 시스템 고르기는 엑셀 가져오기(/import-excel)와 같은 규칙: 주소의 영역(?area=)이 확인되면 그 영역의 시스템(영역이 이김), 아니면 ?system=,
 * 둘 다 없으면 담당 시스템(내 시스템 중 목록에 있는 첫 시스템), 없으면 목록의 첫 시스템(R-18). 범위 밖은 공통 403, 요청 시스템과 영역의 시스템이 다르면 쓰기 막음(BH-import-028).
 */
export function ImportPage() {
  useDocTitle(IMPORT_TITLE);
  const loc = useLocation();
  const sp = new URLSearchParams(loc.search);
  const sysCode = sp.get('system');
  const areaParam = sp.get('area');
  const ar = useArea(areaParam);
  const req = useSystem(sysCode);
  const areaErr = ar.error instanceof CatalogError && ar.error.status === 404 ? null : ar.error;
  const idEpoch = useIdentityEpoch();
  const addr = JSON.stringify([sysCode, areaParam, idEpoch]);
  const [judged, setJudged] = useState<{ addr: string; done: boolean }>({ addr, done: false });
  if (judged.addr !== addr) setJudged({ addr, done: false });
  else if (!judged.done && !ar.isFetching && !req.isFetching) setJudged({ addr, done: true });
  const deciding = !(judged.addr === addr && judged.done);
  const me = useMeData();
  const code = ar.data?.systemCode ?? sysCode;
  const list = useSystems(!code && !deciding);
  const one = useSystem(code);
  const q = code ? one : list;
  const system: System | undefined = deciding ? undefined : code ? one.data : (list.data?.find((s) => me.systems.includes(s.code)) ?? list.data?.[0]);
  const reqSys = sysCode && ar.data && ar.data.systemCode !== sysCode ? reqSysText(sysCode, req.data, one.data) : '';
  if (deciding) return <div className="pad" aria-busy="true" />;
  if (isScope403(areaErr) || isScope403(req.error)) return <Navigate to={forbiddenPath(NEED_SCOPE, SCOPE_WHAT, isScope403(req.error) ? deniedSystem((req.error as CatalogError).error) : undefined)} replace />;
  if (areaErr) return <CatalogFail error={areaErr} onRetry={() => void ar.refetch()} />;
  if (req.error) return <CatalogFail error={req.error} onRetry={() => void req.refetch()} scope={{ need: NEED_SCOPE, what: SCOPE_WHAT }} />;
  if (q.error) return <CatalogFail error={q.error} onRetry={() => void q.refetch()} scope={code ? { need: NEED_SCOPE, what: SCOPE_WHAT } : undefined} />;
  if (!system) {
    if (!code && list.data && !list.data.length) return <div className="pad caption muted">등록된 시스템이 없습니다</div>;
    return <div className="pad" aria-busy="true" />;
  }
  return <ImportFlow key={system.code} system={system} reqSys={reqSys} />;
}

type Dst = { target: 'new_area'; areaName: string } | { target: 'existing_area'; areaId: string };
interface Planned {
  /** 이 계획을 만든 입력(DDL · 대상) — 바뀌면 계획은 버린다 */
  sig: string;
  batch: ModelImport;
  plan: ModelImportPlan;
}
interface Done {
  batchId: string;
  result: ModelImportCommitResult;
  areaName: string;
  isNew: boolean;
  skipped: string[];
  excluded: string[];
  warns: number;
}

function ImportFlow({ system, reqSys }: { system: System; reqSys: string }) {
  useOpenedSystem(system.code);
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const handled = useImportFail();
  const uploadIdem = useIdempotency();
  const commitIdem = useIdempotency();
  const fromId = new URLSearchParams(loc.search).get('area');

  /* ---- 권한 · 영역 ---- */
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const canImport = canUser(ctx, actor, 'model.edit', { system: system.code });
  const canCreate = canImport && canUser(ctx, actor, 'area.create', { system: system.code });
  const isModeler = me.roles.includes('modeler');
  const areasQ = useAreas(system.code);
  const areas = areasQ.data ?? [];
  const areaWhy = (a: Area | undefined) => (a ? areaReason(a, canUser(ctx, actor, 'model.edit', { system: a.systemCode })) : '업무 영역 없음');
  const from = areas.find((a) => a.id === fromId) ?? null;
  const firstOk = (from && !areaWhy(from) ? from : null) ?? areas.find((a) => !areaWhy(a)) ?? null;

  /* ---- 상태 ---- */
  const [text, setText] = useState('');
  const [file, setFile] = useState(PASTE_NAME);
  const [view, setView] = useState<View | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [kindSel, setKindSel] = useState<'new' | 'cur' | null>(null);
  const kind: 'new' | 'cur' = kindSel ?? (from && !areaWhy(from) ? 'cur' : 'new');
  const [name, setName] = useState(DEFAULT_AREA_NAME);
  const [areaSel, setAreaSel] = useState<string | null>(null);
  const areaId = areaSel ?? firstOk?.id ?? from?.id ?? areas[0]?.id ?? '';
  const area = areas.find((a) => a.id === areaId);
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [busy, setBusy] = useState(false);
  const [revPend, setRevPend] = useState<{ phys: string; v: 'revive' | 'new' } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const readTok = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const dst = (): Dst => (kind === 'new' ? { target: 'new_area', areaName: name.trim() } : { target: 'existing_area', areaId });
  const sigNow = JSON.stringify([text, file, dst()]);
  const plan = planned && planned.sig === sigNow ? planned.plan : null;
  // 입력이 바뀌어 계획이 낡으면 서버 묶음을 버린다(아직 버릴 수 있는 것만 — 실패해도 화면은 계속)
  useEffect(() => {
    if (!planned || planned.sig === sigNow) return;
    const b = planned.batch;
    setPlanned(null);
    if (b.status === 'ready' || b.status === 'failed') void api.call('modelImportsDiscard', { path: { id: b.id }, headers: { 'If-Match': String(b.rev) } });
  }, [sigNow, planned, api]);

  /* ---- 읽기 ---- */
  const parseNow = (src: string) => {
    setFileErr(null);
    setView(viewOf(parseDdl(src, system.dbms as DdlDialect)));
  };
  const cancelRead = () => {
    readTok.current += 1;
    setReading(false);
  };
  const fill = (src: string, fname: string) => {
    cancelRead();
    setText(src);
    setFile(fname);
    parseNow(src);
  };
  const onRead = () => {
    cancelRead();
    setParsing(true);
    setTimeout(() => {
      parseNow(text);
      setParsing(false);
    }, 0);
  };
  const onFile = (f: File) => {
    const tok = ++readTok.current;
    setReading(true);
    const fail = (why: string) => {
      if (tok !== readTok.current) return;
      setReading(false);
      setView(null);
      setFileErr(`${f.name} — ${why}`);
      toast(`‘${f.name}’을(를) 읽지 못했습니다 — ${why}`, 'danger');
    };
    const big = fileProblem(f);
    if (big) return fail(big);
    const rd = new FileReader();
    rd.onerror = () => fail('파일을 읽는 중 오류가 났습니다');
    rd.onload = () => {
      if (tok !== readTok.current) return;
      setReading(false);
      const t = String(rd.result ?? '');
      if (isBinary(t)) return fail('텍스트(.sql) 파일이 아닙니다');
      setText(t);
      setFile(f.name);
      parseNow(t);
      toast(`‘${f.name}’을(를) 읽었습니다 — 미리보기를 확인하세요`, 'info');
    };
    rd.readAsText(f, 'utf-8');
  };

  /* ---- 가져오기 ---- */
  const isNew = kind === 'new';
  const foot = footOf({ view: fileErr ? null : view, plan, sysOff: reqSys, canImport, isNew, canCreate, areaWhy: isNew ? '' : areaWhy(area) });
  const goOff = !view || !view.rows.length || !!fileErr || reading || parsing || busy || !canImport || !!foot.why || !foot.n;
  const finish = (b: ModelImport, p: ModelImportPlan, r: ModelImportCommitResult) => {
    const ts = p.plan.tables;
    const nw = b.target === 'new_area';
    setDone({
      batchId: b.id,
      result: r,
      areaName: nw ? (b.areaName ?? name.trim()) : (areas.find((a) => a.id === r.areaId)?.name ?? r.areaId),
      isNew: nw,
      skipped: ts.filter((t) => t.action === 'skip').map((t) => t.phys),
      excluded: ts.filter((t) => t.action === 'exclude').map((t) => t.phys),
      warns: p.plan.summary.warns,
    });
    setPlanned(null);
    void qc.invalidateQueries({ queryKey: ['catalog'] });
    setTimeout(() => document.getElementById('xi-done-t')?.focus(), 0);
  };
  const refetchPlan = async (b: ModelImport, sig: string): Promise<Planned | null> => {
    const p = await api.call('modelImportsGetPlan', { path: { id: b.id } });
    if (!p.ok) {
      if (!handled(p, true)) toast(failureSentence('검사 결과를 받지 못했습니다', p.status >= 500 || p.status === 0 ? undefined : p.error), 'danger');
      return null;
    }
    const next = { sig, batch: b, plan: p.data };
    setPlanned(next);
    return next;
  };
  const commit = async (pl: Planned) => {
    const b = pl.batch;
    const r = await api.call('modelImportsCommit', { path: { id: b.id }, body: { planSeq: pl.plan.planSeq }, headers: { 'If-Match': String(b.rev), 'Idempotency-Key': commitIdem.key(`${b.id}:${b.rev}:${pl.plan.planSeq}`) } });
    commitIdem.settle(r);
    if (r.ok) return finish(b, pl.plan, r.data);
    if (handled(r)) return;
    const c = r.error.code;
    if (c === 'IMPORT_PLAN_CHANGED' || c === 'IMPORT_BLOCKED' || c === 'CONFLICT_STALE_REVISION') {
      const g = await api.call('modelImportsGet', { path: { id: b.id } });
      if (g.ok) await refetchPlan(g.data.batch, pl.sig);
      toast(c === 'CONFLICT_STALE_REVISION' ? formatMessage('error.conflict.staleRevision') : '그사이 모델이 바뀌어 추가 · 건너뜀 · 되살릴 대상이 달라졌습니다 — 미리보기를 확인한 뒤 다시 누르세요', 'info');
      return;
    }
    if (!isNew && (r.status === 403 || c === 'LOCK_HELD' || c === 'CONFLICT_STATE')) return void toast(failureSentence(`${T.locked} — 가져오지 않았습니다`, r.error), 'danger');
    toast(failureSentence('가져오지 않았습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
  };
  const onGo = async () => {
    if (reqSys) return void toast(reqSys, 'danger');
    if (goOff && !(foot.why && !busy)) return;
    if (isNew && !name.trim()) {
      toast(T.noName, 'danger');
      nameRef.current?.focus();
      return;
    }
    if (foot.why) return void toast(foot.why, 'danger');
    setBusy(true);
    try {
      // BH-import-018: 다른 탭에서 사용자가 바뀌었으면(같은 세션 쿠키) 가져오지 않는다
      const who = await api.call('authGetMe', {});
      if (who.ok && who.data.id !== me.id) {
        toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
        return;
      }
      if (!isNew) {
        // BH-import-017: 실행 순간의 영역 상태로 다시 판정(결재 · 확정 · 보관)
        const fresh = (await areasQ.refetch()).data?.find((a) => a.id === areaId);
        const w = areaWhy(fresh);
        if (w) return void toast(`${T.locked}(${w}) — 가져오지 않았습니다`, 'danger');
      }
      if (plan && planned) return void (await commit(planned));
      const d = dst();
      const body = { sql: text, dialect: system.dbms as DdlDialect, ...(file !== PASTE_NAME ? { fileName: file.endsWith('.sql') ? file : `${file}.sql` } : {}), ...d };
      const up = await api.call('modelImportsUploadDdl', { path: { code: system.code }, body, headers: { 'Idempotency-Key': uploadIdem.key(sigNow) } });
      uploadIdem.settle(up);
      if (!up.ok) {
        if (handled(up)) return;
        if (isNew && up.error.code === 'CONFLICT_DUPLICATE') {
          toast(failureSentence('이 시스템에 같은 이름의 업무 영역이 있습니다 — 가져오지 않았습니다', up.error), 'danger');
          nameRef.current?.focus();
          return;
        }
        toast(failureSentence('가져오지 않았습니다', up.status >= 500 || up.status === 0 ? undefined : up.error), 'danger');
        return;
      }
      const b = up.data.batch;
      // 서버가 읽지 못한 묶음(failed — DDL_NO_TABLE 등): 서버 오류 줄 첫 문장을 그대로
      if (b.status !== 'ready') {
        const e = up.data.ddl.notes.find((x) => x.lv === 'err');
        return void toast(`가져오지 않았습니다 — ${e ? `${e.line}줄: ${e.msg}` : (b.errorCode ?? '서버가 DDL을 읽지 못했습니다')}`, 'danger');
      }
      const pl = await refetchPlan(b, sigNow);
      if (!pl) return;
      const c = planCounts(pl.plan);
      // 건너뜀 · 되살림 · 제외 · 막음이 없으면 바로 반영, 있으면 표에 덧입혀 멈춘다(사용자가 보고 다시 누름)
      if (pl.plan.commitGate === 'ok' && !c.skip && !c.rev && !c.out && !pl.plan.plan.tables.some((t) => t.revive)) return void (await commit(pl));
      toast(T.recheck, 'info');
    } finally {
      setBusy(false);
    }
  };
  const pickRevive = async (phys: string, v: 'revive' | 'new') => {
    if (!planned || busy) return;
    setBusy(true);
    // 고른 값을 바로 보인다 — 서버가 다시 만든 계획이 오면 그 값으로(실패하면 원래대로)
    setRevPend({ phys, v });
    try {
      const b = planned.batch;
      const u = await api.call('modelImportsUpdateChoices', { path: { id: b.id }, body: { choices: { ...b.choices, revive: { ...b.choices.revive, [phys]: v } } }, headers: { 'If-Match': String(b.rev) } });
      if (!u.ok) {
        if (!handled(u)) toast(failureSentence('선택을 바꾸지 못했습니다', u.status >= 500 ? undefined : u.error), 'danger');
        return;
      }
      await refetchPlan(u.data.batch, planned.sig);
    } finally {
      setRevPend(null);
      setBusy(false);
    }
  };

  /* ---- 그리기 ---- */
  const cancelHref = from ? `/model?area=${encodeURIComponent(from.id)}` : '/model';
  const byPhys = new Map((plan?.plan.tables ?? []).map((t) => [t.phys.toLowerCase(), t]));
  const blocked = plan?.commitGate === 'blocked';
  const revs = (plan?.plan.tables ?? []).filter((t) => t.revive && (t.action === 'revive' || t.action === 'add'));
  const skips = (plan?.plan.tables ?? []).filter((t) => t.action === 'skip');
  const badge = reading ? { t: '읽는 중', cls: 'badge' } : fileErr ? { t: '파일 읽기 실패', cls: 'badge b-danger' } : view ? view.badge : null;

  const header = (
    <div className="page-header">
      <nav className="crumbs" aria-label="경로">
        <Link to={`/system?system=${encodeURIComponent(system.code)}`}>{system.name}</Link>
        <span className="sl" aria-hidden="true">
          /
        </span>
      </nav>
      <h1>가져오기</h1>
      <div className="actions">
        <span className="seg">
          <button id="src-xls" type="button" aria-pressed="false" onClick={() => void nav(`/import-excel${from ? `?area=${encodeURIComponent(from.id)}` : ''}`)}>
            엑셀 정의서
          </button>
          <button className="on" type="button" aria-pressed="true">
            DDL
          </button>
        </span>
      </div>
    </div>
  );
  const banners = (
    <>
      {reqSys ? (
        <div className="pad u-pb-0">
          <div className="banner danger" id="sys-req" role="alert">
            <Icon name="warn" />
            <div className="grow">
              <b>{reqSys}</b> — 이 주소로는 아무 곳에도 쓰지 않습니다.
            </div>
          </div>
        </div>
      ) : null}
      {!canImport ? (
        <div className="pad u-pb-0">
          <div className="banner info" id="dd-ro">
            <Icon name="info" />
            <div className="grow">
              <b>조회 전용</b> — {readOnlyText(isModeler, system.name)}
              {isModeler ? (
                <>
                  {' '}
                  <Link to={`/mypage?req=sys&sys=${encodeURIComponent(system.name)}`}>담당 시스템 추가 요청</Link>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );

  if (done) {
    return (
      <>
        {header}
        {banners}
        <div className="scroll" id="dd-done-wrap">
          <div className="pad dd-done">
            <DoneCard batchId={done.batchId} areaName={done.areaName} isNew={done.isNew} result={done.result} skipped={done.skipped} excluded={done.excluded} warns={done.warns} 
              canRole={canImport}
              onItemsUndone={() => {
                // 기존 영역 가져오기 취소 — 만든 항목만 지운 항목으로(엑셀과 같은 안내), 같은 DDL로 다시 가져올 수 있게 입력 화면으로(칸 · 미리보기 그대로)
                toast(UNDO_DONE, 'info');
                setDone(null);
              }}
            />
            <div className="flex u-gap-8 u-mt-16">
              <button className="btn" id="dd-again" type="button" onClick={() => window.location.assign(`/import?area=${encodeURIComponent(done.result.areaId)}`)}>
                다른 DDL 가져오기
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      {banners}
      <div className="page-body" id="dd-body">
        <div className="main" style={{ flex: '0 0 46%', borderRight: '1px solid var(--border)' }}>
          <div className="toolbar">
            <b className="u-fs-14">DDL 붙여넣기 또는 파일</b>
            <span className="grow" />
            <button className="btn sm" id="pick-file" type="button" onClick={() => fileRef.current?.click()}>
              .sql 파일 선택
            </button>
            <input
              type="file"
              id="sql-file"
              ref={fileRef}
              accept=".sql,.ddl,.txt,text/plain"
              hidden
              aria-label="DDL 파일 선택"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onFile(f);
              }}
            />
            <button className="btn sm ghost" id="ex-file" type="button" onClick={() => fill(SAMPLE, '예시 DDL')}>
              예시 불러오기
            </button>
            <button className="btn sm" id="ex-bad" type="button" onClick={() => fill(T.bad, PASTE_NAME)}>
              잘못된 예시
            </button>
            <button className={`btn sm${goOff ? ' primary' : ''}`} id="parse" type="button" data-busy aria-busy={parsing || undefined} onClick={onRead}>
              읽기
            </button>
          </div>
          <div className="pad u-flex-1 u-flex u-col">
            <textarea
              className="input mono"
              id="ddl"
              style={{ flex: 1, minHeight: 420, fontSize: 12, lineHeight: '18px' }}
              placeholder="CREATE TABLE … 를 붙여넣으세요. 컬럼 뒤 주석(-- 한글명)을 논리명으로 씁니다."
              aria-label="DDL"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setFile(PASTE_NAME);
              }}
            />
            <div className="caption muted u-mt-8">
              컬럼 뒤 <span className="mono">-- 한글명</span> 주석을 논리명으로 읽습니다(없으면 물리명 그대로). PK·FK 제약을 함께 읽습니다.
            </div>
          </div>
        </div>
        <div className="main">
          <div className="toolbar">
            <b className="u-fs-14">읽기 미리보기</b>
            <span id="pstate">{badge ? <span className={badge.cls}>{badge.t}</span> : null}</span>
            <span className="grow" />
            <span className="caption muted" id="psum">
              {!fileErr && !reading && view ? view.sum : ''}
            </span>
          </div>
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>테이블</th>
                  <th>논리명</th>
                  <th className="num">컬럼</th>
                  <th>PK</th>
                  <th className="num">FK</th>
                  <th>점검</th>
                </tr>
              </thead>
              <tbody id="prev">
                {fileErr ? (
                  <tr className="row-danger">
                    <td colSpan={6} className="caption">
                      {fileErr}
                    </td>
                  </tr>
                ) : !view ? (
                  <tr className="er first">
                    <td colSpan={6} className="caption muted u-tc u-p-32">
                      {T.empty}
                    </td>
                  </tr>
                ) : !view.rows.length && !view.errs.length ? (
                  <tr className="er first">
                    <td colSpan={6} className="caption muted u-tc u-p-32">
                      {T.none}
                    </td>
                  </tr>
                ) : (
                  <>
                    {view.rows.map((r) => {
                      const t = byPhys.get(r.phys.toLowerCase());
                      const ck = checkOf(r, t, blocked);
                      return (
                        <tr key={`${r.phys}:${r.line}`} className={!r.pk && (!t || t.action === 'add' || t.action === 'revive') ? 'row-warning' : ''} data-phys={r.phys}>
                          <td className="mono">{r.phys}</td>
                          <td>{r.logical}</td>
                          <td className="num">{r.cols}</td>
                          <td>
                            {r.pk ? (
                              <>
                                <Icon name="check" />
                                <span className="sr-only">있음</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="num">{r.fk}</td>
                          <td>
                            <span className={ck.cls}>{ck.t}</span>
                            {t?.fileDiff?.items.length ? <span className="caption muted"> 파일과 다른 점 {t.fileDiff.items.length}</span> : null}
                          </td>
                        </tr>
                      );
                    })}
                    {view.errs.map((e, i) => (
                      <tr className="row-danger" key={`e${i}`}>
                        <td colSpan={6} className="caption">
                          {e}
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
            <div className="pad">
              <div className="field">
                <label>가져올 위치</label>
                <div className="flex">
                  <label className="flex caption">
                    <input type="radio" name="dst" value="new" checked={kind === 'new'} onChange={() => setKindSel('new')} /> 새 업무 영역
                  </label>
                  <label className="flex caption">
                    <input type="radio" name="dst" value="cur" checked={kind === 'cur'} onChange={() => setKindSel('cur')} /> 기존 업무 영역에 추가
                  </label>
                  <select className="input" id="dst-area" aria-label="기존 업무 영역" style={{ width: 220 }} value={areaId} disabled={kind !== 'cur'} onChange={(e) => setAreaSel(e.target.value)}>
                    {areas.map((a) => {
                      const w = areaWhy(a);
                      return (
                        <option key={a.id} value={a.id} disabled={!!w}>
                          {areaOption(a, w)}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
              {kind === 'new' ? (
                <div className="field" id="newname-f" style={{ maxWidth: 360 }}>
                  <label htmlFor="newname">새 업무 영역 이름 *</label>
                  <input className="input" id="newname" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              ) : null}
              <div className="banner" id="dd-mode">
                <Icon name="info" />
                <div id="dd-mode-t">
                  {kind === 'new' ? (
                    T.modeNew
                  ) : (
                    <>
                      <b>추가만</b> — {T.modeCur}
                    </>
                  )}
                </div>
              </div>
              {revs.length ? (
                <div className="banner u-mt-12" id="dd-rev">
                  <Icon name="info" />
                  <div className="grow">
                    <b>지운 테이블은 원래 엔터티로 되살립니다</b> — 같은 엔터티 id로 되살려 DDL 값으로 채우므로 관계 · DDL이 이어집니다(ALTER). 속성은 물리명으로 짝지어 원래 id를 쓰고, DDL에 없는 옛 속성은 지운 상태로 남습니다.
                    {revs.map((t, i) => {
                      const rev = revPend && revPend.phys === t.phys ? revPend.v === 'revive' : t.action === 'revive';
                      return (
                        <fieldset className="xi-rv" key={t.phys}>
                          <legend>
                            <span className="mono">{t.phys}</span> — {t.revive!.source === 'deleted' ? '지운 테이블' : `v${t.revive!.ver ?? ''} 확정본에 있음(작업본에서 빠짐)`}
                          </legend>
                          <label className="flex caption">
                            <input type="radio" name={`dd-rv-${i}`} value="revive" checked={rev} disabled={busy} onChange={() => void pickRevive(t.phys, 'revive')} /> 원래 엔터티로 되살려 DDL 값으로 채우기 <span className="badge b-info">권장</span>
                          </label>
                          <label className="flex caption">
                            <input type="radio" name={`dd-rv-${i}`} value="new" checked={!rev} disabled={busy} aria-describedby={`dd-rv-w-${i}`} onChange={() => void pickRevive(t.phys, 'new')} /> 새로 추가(새 id)
                          </label>
                          <div className={`caption ${rev ? 'muted' : 'u-danger'}`} id={`dd-rv-w-${i}`}>
                            {rev ? (
                              '새로 추가하면 운영 DB에는 DROP/CREATE로 나갈 수 있습니다'
                            ) : (
                              <>
                                <b>주의</b> — 운영 DB에는 DROP/CREATE로 나갈 수 있습니다(데이터 이관이 필요할 수 있음). 지운 엔터티는 지운 항목에 그대로 남습니다
                              </>
                            )}
                          </div>
                        </fieldset>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              {skips.length ? (
                <div className="banner u-mt-12" id="dd-exist">
                  <Icon name="info" />
                  <div className="grow">
                    <b>이미 있는 테이블 {skips.length}개는 건너뜁니다</b> — 기존 테이블 · 컬럼 · 관계는 바꾸지 않습니다.
                    {skips.some((t) => t.fileDiff?.items.length) ? ` 그중 ${skips.filter((t) => t.fileDiff?.items.length).length}개는 DDL과 다른 점이 있습니다.` : ''} 바꾸려면 모델에서 고치세요.
                  </div>
                </div>
              ) : null}
              {kind === 'cur' && area ? (
                <div className="xi-card u-mt-16" id="dd-hist">
                  <History areaId={area.id} canRole={canImport} sysWhy={reqSys} />
                </div>
              ) : null}
            </div>
          </div>
          <div className="rp-foot u-bg">
            <span className={`caption ${foot.why ? 'u-danger' : 'muted'}`} id="foot-note" role="status">
              {foot.why || foot.text}
            </span>
            <span className="grow" />
            <Link className="btn" id="cancel" to={cancelHref}>
              취소
            </Link>
            <button
              className={`btn${goOff ? ' disabled' : ' primary'}`}
              id="go"
              type="button"
              data-busy
              aria-busy={busy || undefined}
              aria-disabled={goOff ? 'true' : undefined}
              aria-describedby={foot.why ? 'foot-note' : undefined}
              onClick={() => void onGo()}
            >
              {!goOff && foot.n ? `${foot.n}개 테이블 가져오기` : '가져오기'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
