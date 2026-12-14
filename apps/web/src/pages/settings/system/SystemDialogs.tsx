/**
 * 시스템 등록 · 시스템 정보 창 — 목업 settings.html 166 ~ 180줄(mo-sysreg · mo-sysinfo) · 저장 검사 316 ~ 362줄.
 * - 등록: 이름에 포커스, 코드 입력 정리(대문자 · 숫자 10자), 오류 요약 + 칸 빨간 표시 + 첫 오류 칸 포커스, ‘DBMS는 등록 뒤 바꿀 수 없습니다’ 경고와 확인 체크
 * - 정보: 코드 · DBMS 읽기 전용(바꾸는 방법 안내), 바뀐 것 없음 → 닫고 ‘바뀐 내용이 없습니다’, 저장 → 바뀐 칸만 PATCH(If-Match rev)
 * - 서버 400 · 409 · 403도 화면 검사와 같은 문구(sysRules.sysFailure)
 * - 정보 창 아래 ‘시스템 정리’(T-P4-105b — 목업 182 · 341 ~ 352줄): 상태별 버튼(사용 중지 · 다시 사용 · 삭제(30일 보관) · 영구 삭제) · 설명 · [되살리기],
 *   사용 중인 영역이 남으면 흐리게 + 이유(aria-describedby — 누르면 이유 알림). 실행은 부모(SystemTab)가 — 사용 중지 · 삭제 · 영구 삭제는 확인 창 뒤
 * - 등록: 영구 삭제해 예약된 코드는 화면에서 먼저 막는다(BH-settings-153 — 서버도 409 reason code_reserved)
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { System, SystemAdmin } from '@neodb/api-client';
import { useApi } from '../../../context';
import { identityEpochNow } from '../../../session/sessionIdentity';
import { Icon } from '../../../shell/icons';
import { useToast } from '../../../shell/Toast';
import { FormDialog } from '../../system/FormDialog';
import { useIdempotency } from '../../../lib/idempotency';
import { refreshLife } from './SysLife';
import { CODE_RESERVED, lifeKindOf, tidyView, type LifeKind } from './sysLifeRules';
import { DBMS_OPTIONS, T, dbmsLabel, infoErrors, infoPatch, normalizeCode, regDoneText, regErrors, sysFailure, type RegField, type RegForm, type SysFailure } from './sysRules';

type Errs = ReadonlyArray<readonly [string, string]>;

/** 오류 요약(‘저장하지 않았습니다 — 오류 n건’ + 문구 줄) */
function Summary({ id, list }: { id: string; list: Errs }) {
  return (
    <div className="usum" id={id} role="alert">
      {list.length > 0 && (
        <div className="banner danger u-mb-8">
          <Icon name="err" />
          <div>
            저장하지 않았습니다 — 오류 {list.length}건
            {list.map(([f, t]) => (
              <div key={f}>{t}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const focusFirst = (prefix: string, list: Errs) => {
  if (list.length) document.getElementById(`${prefix}-${list[0]![0]}`)?.focus();
};
const bad = (list: Errs, f: string) => (list.some(([k]) => k === f) ? true : undefined);

/** from = 등록을 시작할 때의 지금 시스템(목업 curSys()) — 등록 알림의 ‘(지금 시스템) 시스템 홈’ 단추 대상(BH-settings-064 · 목업 settings.html 339줄) */
export function SystemRegDialog({ systems, taken = [], reserved = [], from, onClose, onDone, onSession }: { systems: readonly System[]; taken?: readonly string[]; reserved?: readonly string[]; from?: System | undefined; onClose: () => void; onDone: (s: System, startEpoch: number) => void; onSession: (r: { status: number; error: { code: string; message: string } }) => void }) {
  const api = useApi();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState<RegForm>({ name: '', code: '', description: '', dbms: 'Oracle', dbmsVersion: '', schema: '', ok: false });
  const [errs, setErrs] = useState<Errs>([]);
  const [busy, setBusy] = useState(false);
  const idem = useIdempotency();
  const set = (k: keyof RegForm, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const show = (list: Errs) => {
    setErrs(list);
    // 그린 뒤에 포커스(aria-invalid가 붙은 칸)
    setTimeout(() => focusFirst('sr', list), 0);
  };
  const go = async () => {
    if (busy) return;
    const list = regErrors(f, systems);
    // 삭제 보관 중인 시스템의 코드(기본 키) · 영구 삭제해 예약된 코드(목업 329줄 sysCodeGone)
    if (!list.some(([k]) => k === 'code')) {
      const c = f.code.trim();
      if (reserved.includes(c)) list.push(['code', CODE_RESERVED]);
      else if (taken.includes(c)) list.push(['code', T.codeDup]);
    }
    if (list.length) return show(list);
    setBusy(true);
    const body = { code: f.code.trim(), name: f.name.trim(), description: f.description.trim(), dbms: f.dbms as System['dbms'], dbmsVersion: f.dbmsVersion.trim(), schema: f.schema.trim() };
    const ep = identityEpochNow(); // 시작한 계정(TP2407f-R4-01)
    const r = await api.call('catalogCreateSystem', { body, headers: { 'Idempotency-Key': idem.key(JSON.stringify(body)) } });
    setBusy(false); idem.settle(r);
    if (r.ok) {
      onDone(r.data, ep);
      const home = from ? [{ label: `${from.name} 시스템 홈`, fn: () => void nav(`/system?system=${encodeURIComponent(from.code)}`) }] : undefined;
      toast(regDoneText(r.data.name), 'success', home);
      return;
    }
    const x: SysFailure = sysFailure(r, 'reg');
    if (x.kind === 'session') return onSession(r);
    if (r.status === 409 && (r.error.detail as { reason?: string } | undefined)?.reason === 'code_reserved') return show([['code', CODE_RESERVED]]);
    if (x.kind === 'actor') return; // 행위자 거절 — 셸이 안내(TP3003-02)
    if (x.kind === 'field') show([[x.field, x.text]]);
    else toast(x.text, 'danger');
  };
  return (
    <FormDialog
      id="mo-sysreg"
      title="시스템 등록"
      focusId="sr-name"
      backTo="#sys-reg"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="sr-go" disabled={busy} onClick={() => void go()}>
            등록
          </button>
        </>
      }
    >
      <Summary id="sr-sum" list={errs} />
      <div className="urow2">
        <div className="field">
          <label htmlFor="sr-name">시스템 이름 *</label>
          <input className="input" id="sr-name" placeholder="예: 통합ERP(PostgreSQL)" value={f.name} aria-invalid={bad(errs, 'name')} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="sr-code">코드 *</label>
          <input
            className="input mono"
            id="sr-code"
            placeholder="영문 대문자 · 숫자 2~10자"
            autoCapitalize="characters"
            spellCheck={false}
            value={f.code}
            aria-invalid={bad(errs, 'code')}
            onChange={(e) => set('code', normalizeCode(e.target.value))}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="sr-desc">설명</label>
        <input className="input" id="sr-desc" value={f.description} onChange={(e) => set('description', e.target.value)} />
      </div>
      <div className="urow2">
        <div className="field">
          <label htmlFor="sr-dbms">DBMS *</label>
          <select className="input" id="sr-dbms" value={f.dbms} onChange={(e) => set('dbms', e.target.value)}>
            {DBMS_OPTIONS.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sr-ver">버전</label>
          <input className="input mono" id="sr-ver" placeholder="예: 19c" value={f.dbmsVersion} onChange={(e) => set('dbmsVersion', e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="sr-schema">기본 스키마 *</label>
        <input className="input mono" id="sr-schema" placeholder="예: ERP" spellCheck={false} value={f.schema} aria-invalid={bad(errs, 'schema')} onChange={(e) => set('schema', e.target.value)} />
      </div>
      <div className="banner warning u-mt-8">
        <Icon name="warn" />
        <div>
          <b>DBMS는 등록 뒤 바꿀 수 없습니다.</b> 타입 매핑 · 이름 길이 · 예약어가 모두 DBMS에 묶이기 때문입니다. 다른 DBMS가 필요하면 시스템을 새로 등록하고 업무 영역을 옮깁니다.
        </div>
      </div>
      <label className="flex u-mt-8">
        <input type="checkbox" id="sr-ok" checked={f.ok} aria-invalid={bad(errs, 'ok')} onChange={(e) => set('ok', e.target.checked)} /> DBMS를 바꿀 수 없다는 것을 확인했습니다
      </label>
    </FormDialog>
  );
}

export function SystemInfoDialog({ system, systems, admin, onTidy, onRevive, onClose, onSaved, onSession }: { system: System; systems: readonly System[]; admin?: SystemAdmin; onTidy?: (k: LifeKind | 'resume') => void; onRevive?: () => void; onClose: () => void; onSaved: (s: System, startEpoch: number) => void; onSession: (r: { status: number; error: { code: string; message: string } }) => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ name: system.name, description: system.description, dbmsVersion: system.dbmsVersion, schema: system.schema });
  const [errs, setErrs] = useState<Errs>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const show = (list: Errs) => {
    setErrs(list);
    setTimeout(() => focusFirst('si', list), 0);
  };
  const go = async () => {
    if (busy) return;
    const list = infoErrors(f, system.code, systems);
    if (list.length) return show(list);
    const patch = infoPatch(system, f);
    if (!patch) {
      onClose();
      toast(T.noChange, 'info');
      return;
    }
    setBusy(true);
    const ep = identityEpochNow(); // 시작한 계정(TP2407f-R4-01)
    const r = await api.call('catalogUpdateSystem', { path: { code: system.code }, body: patch, headers: { 'If-Match': String(system.rev) } });
    setBusy(false);
    if (r.ok) {
      onSaved(r.data, ep);
      toast(T.infoSaved, 'success');
      return;
    }
    const x = sysFailure(r, 'info');
    if (x.kind === 'session') return onSession(r);
    // 실행 순간 권한 없음(403 — BH-settings-075) — 정리와 같게 설정 목록 · 상단 목록을 서버에서 다시 읽는다(TP4105b-R03)
    if (r.status === 403) refreshLife(qc);
    if (x.kind === 'actor') return; // 행위자 거절 — 셸이 안내(TP3003-02)
    if (x.kind === 'field') show([[x.field as RegField, x.text]]);
    else {
      // 다른 탭이 같은 이름을 먼저 씀 — 목업처럼 창을 닫고 알린다(다시 열어 확인)
      if (r.error.code === 'CONFLICT_DUPLICATE') onClose();
      toast(x.text, 'danger');
    }
  };
  return (
    <FormDialog
      id="mo-sysinfo"
      title="시스템 정보"
      focusId="si-name"
      backTo="#sys-info"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="si-go" disabled={busy} onClick={() => void go()}>
            저장
          </button>
        </>
      }
    >
      <Summary id="si-sum" list={errs} />
      <div className="urow2">
        <div className="field">
          <label htmlFor="si-name">시스템 이름 *</label>
          <input className="input" id="si-name" value={f.name} aria-invalid={bad(errs, 'name')} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="si-code">코드</label>
          <input className="input mono" id="si-code" readOnly value={system.code} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="si-desc">설명</label>
        <input className="input" id="si-desc" value={f.description} onChange={(e) => set('description', e.target.value)} />
      </div>
      <div className="urow2">
        <div className="field">
          <label htmlFor="si-dbms">DBMS</label>
          <input className="input" id="si-dbms" readOnly value={dbmsLabel(system.dbms)} aria-describedby="si-dbms-h" />
        </div>
        <div className="field">
          <label htmlFor="si-ver">버전</label>
          <input className="input mono" id="si-ver" value={f.dbmsVersion} onChange={(e) => set('dbmsVersion', e.target.value)} />
        </div>
      </div>
      <div className="caption muted" id="si-dbms-h">
        {T.infoDbms}
      </div>
      <div className="field u-mt-8">
        <label htmlFor="si-schema">기본 스키마 *</label>
        <input className="input mono" id="si-schema" spellCheck={false} value={f.schema} aria-invalid={bad(errs, 'schema')} onChange={(e) => set('schema', e.target.value)} />
      </div>
      {admin && <Tidy admin={admin} onTidy={onTidy} onRevive={onRevive} />}
    </FormDialog>
  );
}

/** 시스템 정보 창 아래 ‘시스템 정리’(목업 182 · 341 ~ 352 · 368 ~ 372줄) — 상태별 버튼 · 설명, 사용 중인 영역이 남으면 흐리게 + 이유(누르면 이유 알림) */
function Tidy({ admin, onTidy, onRevive }: { admin: SystemAdmin; onTidy?: ((k: LifeKind | 'resume') => void) | undefined; onRevive?: (() => void) | undefined }) {
  const toast = useToast();
  const v = tidyView(admin);
  const click = () => {
    if (v.blocked) return toast(v.text, 'info');
    if (v.st === 'off') return onTidy?.('resume');
    const k = lifeKindOf(v.st);
    if (k) onTidy?.(k);
  };
  return (
    <div className="dz">
      <div className="section-t u-mt-0">시스템 정리</div>
      <div className="caption muted" id="si-off-t">
        {v.text}
      </div>
      <div className="flex u-mt-8">
        {v.st === 'del' && (
          <button type="button" className="btn sm" id="si-revive" onClick={() => onRevive?.()}>
            되살리기
          </button>
        )}
        <button
          type="button"
          className={`btn sm${v.danger ? ' danger' : ''}${v.blocked ? ' disabled' : ''}`}
          id="si-off"
          {...(v.blocked ? { 'aria-disabled': true, 'aria-describedby': 'si-off-t' } : {})}
          onClick={click}
        >
          {v.label}
        </button>
      </div>
    </div>
  );
}
