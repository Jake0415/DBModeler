/**
 * 모델 화면 ERD 이미지 내보내기(T-P3-033 — 목업 model.html 2696 ~ 2703줄 ex-go · BH-model-050 ~ 052).
 * - 화면 그림(보이는 영역 · 전체): 지금 캔버스를 그린 파일을 먼저 만들고 → 감사(POST /audit/client-events model.erd_export, D-105) → 성공했을 때만 저장.
 *   감사에 남기지 못하면 저장하지 않고 안내한다.
 * - 공식 산출물: 산출물 API(ERD · 확정본)로 만들고 내려받는다(503과 같은 흐름 — 감사는 서버가 남긴다). 통합 보기는 계약 표기가 논리 · 물리뿐이라 논리 ERD로.
 * - 막음: out.export(담당 시스템 밖 모델러 · 역할 없음)는 요청 없이 토스트, 서버 403도 같은 문구.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Edge, Node } from '@xyflow/react';
import type { Area, ClientError, ExportCreate, Me, System } from '@neodb/api-client';
import { erdImageFileName, type ErdImageFormat, type ErdImageMode, type ErdImageScope } from '@neodb/domain';
import { useApi, useToday } from '../../../context';
import { useIdempotency } from '../../../lib/idempotency';
import { actorRefused } from '../../../session/actor';
import { isPwChangeOnly } from '../../../session/authError';
import { authRedirect } from '../../../session/authRedirect';
import { failureSentence } from '../../../session/failure';
import { safeReturnTo } from '../../../session/returnTo';
import { useToast } from '../../../shell/Toast';
import { confirmedVerOf, exportAccessOf } from '../../ddl/ddlRules';
import { createExport, downloadExportFile, getExport, piiCountOf, saveBlob } from '../../ddl/outputsPort';
import { isReasonRequired } from '../../ddl/ReasonDialog';
import type { Box } from '../canvas/lod';
import type { Layout } from '../canvas/toFlow';
import { pictureOf, toBlob } from './erdImage';

/** 막음 문구(목업 2697줄 — 모델러면 담당 시스템, 아니면 역할) */
export const denyOf = (roles: readonly string[]): string => (roles.includes('modeler') ? '담당 시스템의 ERD만 내보낼 수 있습니다' : 'ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다');
export const NO_PICTURE = 'ERD 그림을 만들지 못해 내보내지 않았습니다 — 범위를 줄이거나 SVG로 다시 해 보세요';
export const OFFICIAL_FAIL = '공식 ERD를 만들지 못했습니다 — 다시 내보내 보세요';
export const OFFICIAL_SLOW = '공식 ERD를 만드는 데 오래 걸립니다 — 산출물 화면의 최근 만든 산출물에서 내려받으세요';
const FAIL = 'ERD를 내보내지 않았습니다';
export const NOTHING_DRAWN = `${FAIL} — 화면에 그려진 모델이 없습니다`;
const MODE: Record<Layout, ErdImageMode> = { L: 'logical', P: 'physical', A: 'all' };
const SCOPE_NAME: Record<ErdImageScope, string> = { view: '보이는 영역', area: '전체' };
/** 산출물 상태 확인 — 1초마다, 최대 3분 */
const POLL_MS = 1000, POLL_MAX = 180;

export const erdNameOf = (sys: string, model: string, layout: Layout, format: ErdImageFormat): string => erdImageFileName({ sys, model, mode: MODE[layout], format });

export interface ErdExportOptions {
  scope: ErdImageScope;
  format: ErdImageFormat;
  official: boolean;
}
export interface ErdExportCtl {
  /** 마지막 확정본 버전 — 없으면 0(공식 산출물 비활성) */
  confVer: number;
  layout: Layout;
  busy: boolean;
  run(o: ErdExportOptions): void;
  /** 개인정보 사유 창(서버가 요구할 때) */
  ask: { piiCount: number | null } | null;
  onReason(reason: string | null): void;
}

export function useErdExport(p: { me: Me; area: Area; system: System; layout: Layout; /** 캔버스가 그린 버전 — null = 그린 모델이 없음(열 수 없는 사본 등) */ drawnVer: { readonly current: number | null }; /** 지금 캔버스의 노드 · 선 · 보이는 자리 */ grab: () => { nodes: readonly Node[]; edges: readonly Edge[]; rect: Box } }): ErdExportCtl {
  const { me, area, system, layout } = p;
  const api = useApi();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const idem = useIdempotency();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ piiCount: number | null; o: ErdExportOptions; layout: Layout } | null>(null);
  const running = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const confVer = confirmedVerOf(area.version);

  /** 실패 응답 한 곳 — 401 · 변경 전용 세션은 로그인, 행위자 거절은 셸이 안내, 403은 막음 문구 */
  const refuse = (r: { status: number; error: ClientError }): void => {
    if (gone.current) return;
    if (r.status === 401 || isPwChangeOnly(r.status, r.error)) {
      const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
      if (to) void nav(to.to, { replace: true, state: to.state });
      return;
    }
    if (actorRefused(r)) return;
    if (r.status === 403) return toast(denyOf(r.error.code === 'FORBIDDEN_SCOPE' ? ['modeler'] : me.roles), 'info');
    if (r.status === 409) return toast(r.error.message, 'danger');
    toast(failureSentence(FAIL, r.status > 0 && r.status < 500 ? r.error : undefined), 'danger');
  };

  const image = async (o: ErdExportOptions): Promise<void> => {
    // 감사에 남길 버전은 그림을 뜬 순간의 것(TP3033-02)
    const ver = p.drawnVer.current;
    if (ver === null) return toast(NOTHING_DRAWN, 'info');
    let blob: Blob;
    try {
      const g = p.grab();
      blob = await toBlob(pictureOf(g.nodes, g.edges, { layout, rect: o.scope === 'view' ? g.rect : null }), o.format);
    } catch {
      if (!gone.current) toast(NO_PICTURE, 'danger');
      return;
    }
    // 기다리는 사이 화면을 떠났거나 영역 · 문서가 바뀌었으면(편집기가 내려감) 감사 · 저장 · 토스트를 하지 않는다(TP3033-01)
    if (gone.current) return;
    const r = await api.call('auditClientEvent', { body: { event: 'model.erd_export', areaId: area.id, ver, scope: o.scope, format: o.format, mode: MODE[layout] } });
    if (gone.current) return;
    if (!r.ok) return refuse(r);
    const name = erdNameOf(system.name, area.name, layout, o.format);
    saveBlob(blob, name);
    toast(`${SCOPE_NAME[o.scope]} · ${o.format.toUpperCase()}로 내보냈습니다 — ${name}`);
  };

  const official = async (o: ErdExportOptions, lay: Layout, reason?: string): Promise<void> => {
    const shown: Layout = lay === 'P' ? 'P' : 'L';
    const body: ExportCreate = { kind: 'erd', format: o.format, basis: 'confirmed', ver: confVer, erd: { notation: shown === 'P' ? 'physical' : 'logical' }, ...(reason ? { reason } : {}) };
    const made = await createExport(api, area.id, body, idem.key(JSON.stringify([area.id, body])));
    idem.settle(made);
    if (gone.current) return;
    if (!made.ok) {
      if (isReasonRequired(made.status, made.error)) return setAsk({ piiCount: piiCountOf(made.error), o, layout: lay });
      return refuse(made);
    }
    toast('서버에서 공식 ERD를 그리는 중…', 'info');
    let { status, fileName } = made.data;
    for (let i = 0; status !== 'done' && status !== 'failed'; i++) {
      if (i >= POLL_MAX) return toast(OFFICIAL_SLOW, 'info');
      if (i) await new Promise((ok) => setTimeout(ok, POLL_MS));
      if (gone.current) return;
      const r = await getExport(api, made.data.id);
      if (!r.ok) return refuse(r);
      ({ status, fileName } = r.data);
    }
    if (gone.current) return;
    if (status === 'failed') return toast(OFFICIAL_FAIL, 'danger');
    const f = await downloadExportFile(made.data.id, fileName);
    if (gone.current) return; // TP3033-01 — 파일을 기다리는 사이 떠남
    if (!f.ok) return refuse(f);
    // 저장 이름 = 서버가 준 산출물 이름(산출물 화면 · 감사 대상과 같다 — TP3033-03)
    saveBlob(f.blob, f.fileName);
    toast(`공식 산출물(v${confVer} 확정본 배치·표제란) 전체 · ${o.format.toUpperCase()}로 내보냈습니다 — ${f.fileName}`);
  };

  const start = (job: () => Promise<void>): void => {
    if (running.current) return toast('ERD를 내보내는 중입니다 — 끝난 뒤 다시 누르세요', 'info');
    running.current = true;
    setBusy(true);
    void job()
      .catch(() => {
        if (!gone.current) toast(failureSentence(FAIL), 'danger');
      })
      .finally(() => {
        running.current = false;
        if (!gone.current) setBusy(false);
      });
  };

  return {
    confVer,
    layout,
    busy,
    run: (o) => {
      if (exportAccessOf(me, today, system.code) !== 'ok') return toast(denyOf(me.roles), 'info');
      start(() => (o.official && confVer ? official(o, layout) : image(o)));
    },
    ask,
    onReason: (reason) => {
      const a = ask;
      setAsk(null);
      if (a && reason) start(() => official(a.o, a.layout, reason));
    },
  };
}
