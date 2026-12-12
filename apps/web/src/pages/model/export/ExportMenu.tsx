/**
 * 머리 [내보내기 ▾] 메뉴(T-P3-033 — 목업 model.html 35 ~ 44 · 2657 · 2684 ~ 2695 · 2704줄 · BH-model-042 · 046 ~ 049).
 * 범위(보이는 영역 · 전체) · 형식(PNG · SVG · PDF) · 공식 산출물(확정본이 없으면 비활성 + 설명, 켜면 범위 전체 + 표제란 미리보기).
 * 밖을 누르거나 Esc · [취소]면 닫힌다. 고른 값은 닫았다 열어도 남는다(목업과 같다).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Area, ModelVersionList, System } from '@neodb/api-client';
import type { ErdImageFormat, ErdImageScope } from '@neodb/domain';
import { useApi } from '../../../context';
import { Icon } from '../../../shell/icons';
import { ReasonDialog } from '../../ddl/ReasonDialog';
import type { ErdExportCtl } from './useErdExport';

const SCOPES: ReadonlyArray<[ErdImageScope, string]> = [['view', '보이는 영역'], ['area', '전체']];
const FORMATS: readonly ErdImageFormat[] = ['png', 'svg', 'pdf'];
const MODE_NAME = { L: '논리', P: '물리', A: '논리 · 물리 통합' } as const;
const NO_CONFIRMED = '이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다';
const WHOLE_ONLY = '공식 산출물은 전체로만 만듭니다';

/** 표제란 둘째 줄 — ‘v<n> · 확정 <날짜> · 승인 <이름> · <문서>’. 승인 이력은 볼 수 있는 결재 문서일 때만(없으면 ‘—’) */
function useOfficialLine(on: boolean, confVer: number, versions: ModelVersionList | null): string {
  const api = useApi();
  const v = versions?.items.find((x) => x.ver === confVer);
  const docId = v?.docId ?? null;
  const q = useQuery({
    queryKey: ['model-erd-official', docId],
    enabled: on && !!docId && v?.docVisible !== false,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGet', { path: { id: docId! }, signal });
      return r.ok ? r.data : null;
    },
  });
  const ok = (q.data?.history ?? []).filter((h) => h.act === 'approve');
  const at = ok.at(-1)?.at ?? null;
  const d = at ? new Date(at) : null;
  const two = (n: number) => String(n).padStart(2, '0');
  const day = d && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : '—';
  return `v${confVer} · 확정 ${day} · 승인 ${ok.map((h) => h.whoName ?? h.who).join(', ') || '—'} · ${docId ?? '—'}`;
}

export interface ExportMenuProps {
  ctl: ErdExportCtl;
  area: Area;
  system: System;
  versions: ModelVersionList | null;
  open: boolean;
  setOpen(v: boolean): void;
  /** 사본(?snap=<문서>)으로 연 화면이면 그 문서 — [산출물] 링크도 그 사본 기준(BH-model-053 · 목업 3405) */
  snap?: string | null;
}

export function ExportMenu({ ctl, area, system, versions, open, setOpen, snap = null }: ExportMenuProps) {
  const [scope, setScope] = useState<ErdImageScope>('view');
  const [format, setFormat] = useState<ErdImageFormat>('png');
  const [checked, setChecked] = useState(false);
  const official = checked && ctl.confVer > 0;
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const ids = useId();
  const line2 = useOfficialLine(official && open, ctl.confVer, versions);
  useEffect(() => {
    if (!open) return;
    // ⋯ 메뉴에서 열었으면(누른 항목이 사라져 초점을 잃음) 메뉴 안 첫 단추로
    if (!document.activeElement || document.activeElement === document.body) wrap.current?.querySelector<HTMLElement>('#ex-scope button')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 초점을 연 단추로 — 머리 [내보내기]가 숨은 화면(목업 model.css #b-export)이면 ⋯로
      if (wrap.current?.contains(document.activeElement)) {
        btn.current?.focus();
        if (document.activeElement !== btn.current) wrap.current.parentElement?.querySelector<HTMLElement>('[data-menu-btn]')?.focus();
      }
      setOpen(false);
    };
    // 캡처 단계 — 캔버스(React Flow 화면 이동)가 mousedown 전파를 막는다
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  const seg = <T extends string>(id: string, label: string, all: ReadonlyArray<readonly [T, string]>, cur: T, set: (v: T) => void, why: (v: T) => string | null = () => null) => (
    <div className="row">
      <b id={`${ids}-${id}`}>{label}</b>
      <span className="seg" id={id} role="group" aria-labelledby={`${ids}-${id}`}>
        {all.map(([v, t]) => {
          const no = why(v);
          return (
            <button key={v} type="button" className={v === cur ? 'on' : ''} aria-pressed={v === cur} aria-disabled={no ? true : undefined} title={no ?? undefined} onClick={() => !no && set(v)}>
              {t}
            </button>
          );
        })}
      </span>
    </div>
  );
  return (
    <span className="u-rel" ref={wrap}>
      <button ref={btn} type="button" className={`btn${ctl.busy ? ' loading' : ''}`} id="b-export" aria-expanded={open} aria-controls="expmenu" aria-busy={ctl.busy || undefined} onClick={() => setOpen(!open)}>
        내보내기
        <Icon name="down" />
      </button>
      <div className={`menu${open ? ' open' : ''}`} id="expmenu" role="group" aria-label="내보내기">
        {open && (
          <>
            {seg('ex-scope', '범위', SCOPES, scope, setScope, (v) => (official && v === 'view' ? WHOLE_ONLY : null))}
            {seg('ex-fmt', '형식', FORMATS.map((f) => [f, f.toUpperCase()] as const), format, setFormat)}
            <label className="row ex-off">
              <input
                type="checkbox"
                id="ex-official"
                checked={official}
                disabled={!ctl.confVer}
                aria-describedby="ex-official-t"
                onChange={(e) => {
                  setChecked(e.target.checked);
                  if (e.target.checked) setScope('area');
                }}
              />
              <span>
                <b className="ex-off-t">공식 산출물</b>
                <br />
                <span className="caption muted" id="ex-official-t">
                  {ctl.confVer ? `확정본(v${ctl.confVer}) 배치 기준 · 표제란에 버전·확정일·승인자` : NO_CONFIRMED}
                </span>
              </span>
            </label>
            {official && (
              <div className="card ex-title" id="ex-title">
                <div className="caption muted">표제란 미리보기</div>
                <div className="mono" id="ex-title-1">
                  {`${system.name} › ${area.name} · ${MODE_NAME[ctl.layout === 'A' ? 'L' : ctl.layout]} ERD`}
                </div>
                <div className="mono" id="ex-title-2">
                  {line2}
                </div>
              </div>
            )}
            <div className="caption muted u-mb-12">
              테이블 정의서·준수검사 엑셀은 <Link to={`/outputs?area=${encodeURIComponent(area.id)}${snap ? `&snap=${encodeURIComponent(snap)}` : ''}`}>[산출물]</Link>에서 만듭니다.
            </div>
            <div className="flex">
              <span className="grow" />
              <button type="button" className="btn sm" id="ex-cancel" onClick={() => setOpen(false)}>
                취소
              </button>
              <button
                type="button"
                className="btn sm primary"
                id="ex-go"
                onClick={() => {
                  setOpen(false);
                  ctl.run({ scope: official ? 'area' : scope, format, official });
                }}
              >
                내보내기
              </button>
            </div>
          </>
        )}
      </div>
      {ctl.ask && <ReasonDialog title="개인정보 컬럼이 든 ERD 만들기" piiCount={ctl.ask.piiCount} onCancel={() => ctl.onReason(null)} onOk={(v) => ctl.onReason(v)} />}
    </span>
  );
}
