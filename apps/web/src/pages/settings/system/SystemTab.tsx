/**
 * 설정 › 시스템 탭(SC-41) — 목업 settings.html 97 ~ 125줄. 설정 경로 가드(settings)를 지난 Admin만 그린다.
 * - 시스템 고르기(catalogListSystems — 상단 바 시스템은 바꾸지 않음, ?sys=<코드>로 고른 채 열기) · 설명 · [시스템 정보] · [시스템 등록]
 * - DBMS · 명명: DBMS 흐리게 · ‘버전 · 기본 스키마’ 읽기 전용 + 안내(046), 명명 템플릿(테이블 · PK · FK) 편집 → 저장 바 + 서버 미리보기(catalogPreviewNaming, 048)
 * - 데이터 타입 매핑 요약(typesGetSystemMap — 매핑 없음 빨강, 049) + 표준 사전 › 데이터 타입 링크
 * - 모델 확정 최종 승인: 계약은 시스템 단위(finalModel) — 체크 하나(052, 끄기의 기관 담당자 확인은 P4)
 * - 업무 영역 배지(없으면 ‘업무 영역이 없습니다’) + [추가] → 그 시스템의 시스템 홈 #new(053)
 * - 저장 바: ‘저장하지 않은 변경 n건 · 시스템’ · [되돌리기] · [저장](catalogUpdateSystem, If-Match rev) → ‘저장됨 · HH:MM’
 * 계약에 없어 그리지 않는 것: 시스템 컬럼(050) · 컬럼 수(046 경고의 n — ‘—’) · [변경 보기] · 영구 삭제한 시스템 코드(W1 밖).
 */
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useBlocker, useLocation, useNavigate } from 'react-router';
import type { System } from '@neodb/api-client';
import type { NamingTemplate } from '@neodb/domain';
import { namingTemplateErrors } from '@neodb/rules';
import { useApi } from '../../../context';
import { authRedirect } from '../../../session/authRedirect';
import { safeReturnTo } from '../../../session/returnTo';
import { leaveNeedsConfirm } from '../../../session/sessionExit';
import { ConfirmDialog } from '../../../shell/ConfirmDialog';
import { Icon } from '../../../shell/icons';
import { useToast } from '../../../shell/Toast';
import { CatalogFail } from '../../system/CatalogFail';
import { systemsKey, useAreas, useSystems, useTypeMap } from '../../system/useCatalog';
import { SystemInfoDialog, SystemRegDialog } from './SystemDialogs';
import { DBMS_OPTIONS, T, namingChanges, previewLine, sysFailure, typeMapSummary, verSchema } from './sysRules';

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

function AreasRow({ code }: { code: string }) {
  const q = useAreas(code);
  const live = (q.data ?? []).filter((a) => !a.off);
  return (
    <div className="set-row">
      <div className="l">
        <b>업무 영역</b>
        <span>새 영역은 시스템 홈에서 만듭니다</span>
      </div>
      <div className="flex u-wrap">
        <span id="sys-areas" className="flex u-wrap">
          {q.data && (live.length ? live.map((a) => <span key={a.id} className="badge">{a.name}</span>) : <span className="caption muted">업무 영역이 없습니다</span>)}
        </span>
        <Link className="btn ghost sm" id="sys-area-add" to={`/system?system=${encodeURIComponent(code)}#new`}>
          <Icon name="plus" />
          추가
        </Link>
        {q.error ? <CatalogFail error={q.error} onRetry={() => void q.refetch()} /> : null}
      </div>
    </div>
  );
}

/** 저장 전 편집값 — 시스템 코드별. 설정 페이지가 들고 있어 탭 · 시스템을 바꿨다 돌아와도 남는다(목업 settings.html 400 ~ 426줄 미저장 변경 추적, TP2405-04) */
export type SysDrafts = Map<string, { nm: NamingTemplate; fin: boolean }>;

/** 고른 시스템 하나의 편집 — 시스템이 바뀌면 다시 마운트, 저장 전 편집값은 drafts에서 이어 받는다 */
function SystemPane({ system, drafts, onSaved }: { system: System; drafts: SysDrafts; onSaved: (s: System) => void }) {
  const api = useApi();
  const toast = useToast();
  const onSession = useSessionNav();
  const [nm, setNm] = useState<NamingTemplate>(() => drafts.get(system.code)?.nm ?? system.naming);
  const [fin, setFin] = useState(() => drafts.get(system.code)?.fin ?? system.finalModel);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string>('');
  const n = namingChanges(system.naming, nm) + (fin !== system.finalModel ? 1 : 0);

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

  // 저장하지 않은 변경은 drafts에 남기고, 없으면 지운다 — 창 닫기 · 새로고침 확인은 설정 페이지가 drafts로 한다
  useEffect(() => {
    if (n) drafts.set(system.code, { nm, fin });
    else drafts.delete(system.code);
  }, [drafts, system.code, nm, fin, n]);

  const revert = () => {
    setNm(system.naming);
    setFin(system.finalModel);
    toast(T.reverted, 'info');
  };
  const save = async () => {
    if (busy || !n) return;
    const bad = namingTemplateErrors(nm);
    if (bad.length) {
      toast(`저장하지 않았습니다 — 명명 템플릿 ${bad.map((b) => `${b.field.toUpperCase()}: ${b.reason}`).join(' · ')}`, 'danger');
      document.getElementById(`nm-${bad[0]!.field}`)?.focus();
      return;
    }
    const body: { naming?: NamingTemplate; finalModel?: boolean } = {};
    if (namingChanges(system.naming, nm)) body.naming = nm;
    if (fin !== system.finalModel) body.finalModel = fin;
    setBusy(true);
    const r = await api.call('catalogUpdateSystem', { path: { code: system.code }, body, headers: { 'If-Match': String(system.rev) } });
    setBusy(false);
    if (r.ok) {
      setSaved(hhmm());
      onSaved(r.data);
      return;
    }
    const x = sysFailure(r, 'save');
    if (x.kind === 'session') return onSession(r);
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
      <TypeMapRow code={system.code} />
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
      <AreasRow code={system.code} />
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
            <button type="button" className="btn primary" id="sb-save" disabled={busy} onClick={() => void save()}>
              저장
            </button>
          </>
        )}
      </div>
    </>
  );
}

export function SystemTab({ drafts }: { drafts: SysDrafts }) {
  const loc = useLocation();
  // 저장하지 않은 편집이 있는 채 다른 화면으로 → 확인 창(탭 전환은 같은 경로라 묻지 않고 편집값을 남긴다)
  const blocker = useBlocker((args) => leaveNeedsConfirm(drafts.size > 0, args));
  const qc = useQueryClient();
  const onSession = useSessionNav();
  const q = useSystems();
  const want = new URLSearchParams(loc.search).get('sys');
  const [picked, setPicked] = useState<string | null>(want);
  const [dlg, setDlg] = useState<'reg' | 'info' | null>(null);
  const list = q.data;
  if (q.error) return <CatalogFail error={q.error} onRetry={() => void q.refetch()} />;
  if (!list) return <div className="pad" aria-busy="true" />;
  const sel = list.find((s) => s.code === picked) ?? list[0];
  /** 받은 시스템 하나를 목록 캐시에 넣는다(다시 읽지 않아도 고르기 · 표시가 맞게) */
  const put = (s: System) => {
    qc.setQueryData<System[]>(systemsKey(), (xs) => (xs ? (xs.some((x) => x.code === s.code) ? xs.map((x) => (x.code === s.code ? s : x)) : [...xs, s]) : [s]));
  };
  return (
    <div className="pane set-wrap" data-pane="sys">
      <div className="flex u-mb-12">
        <select className="input u-w-240" id="sys-pick" aria-label="설정할 시스템 고르기" value={sel?.code ?? ''} onChange={(e) => setPicked(e.target.value)}>
          {list.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name} · {s.code}
            </option>
          ))}
        </select>
        <span className="caption muted" id="sys-desc">
          {sel?.description ?? ''}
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
      {sel ? <SystemPane key={sel.code} system={sel} drafts={drafts} onSaved={put} /> : <div className="caption muted">등록된 시스템이 없습니다 — [시스템 등록]으로 시작합니다</div>}
      {dlg === 'reg' && (
        <SystemRegDialog
          systems={list}
          onClose={() => setDlg(null)}
          onSession={onSession}
          onDone={(s) => {
            setDlg(null);
            put(s);
            setPicked(s.code);
          }}
        />
      )}
      {dlg === 'info' && sel && (
        <SystemInfoDialog
          system={sel}
          systems={list}
          onClose={() => setDlg(null)}
          onSession={onSession}
          onSaved={(s) => {
            setDlg(null);
            put(s);
          }}
        />
      )}
      {blocker.state === 'blocked' && (
        <ConfirmDialog
          title="저장하지 않은 변경"
          body="시스템 설정에 저장하지 않은 변경이 있습니다. 버리면 되돌릴 수 없습니다."
          ok="버리고 이동"
          onCancel={() => blocker.reset()}
          onOk={() => {
            drafts.clear();
            blocker.proceed();
          }}
        />
      )}
    </div>
  );
}
