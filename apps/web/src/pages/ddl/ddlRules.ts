/**
 * DDL 화면(SC-37 · M-7)의 순수 함수 — 주소 → 기준 쿼리, 기준 배지 · 띠 · 선택지, 내려받기 이유(기준 먼저, 그다음 권한 — 목업 ddl.html 154줄),
 * 출력 전 점검 띠(300 ~ 301줄) · 고칠 곳 링크(304줄), 줄 세기(F-413 — lineCount가 아니라 sql을 센다), 복사 · 내려받기 토스트, 내려받기 실패 문구(BH-ddl-039).
 * 문구는 목업 그대로. 권한 판정은 canUser(@neodb/rules) 하나 — 역할 이름을 비교하지 않는다.
 */
import type { Me, ModelVersion, ModelVersionSummary } from '@neodb/api-client';
import { DDL_ENDED_STEP_NAME, type ApiError, type DdlBasisKind } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../../session/access';
import { failureSentence } from '../../session/failure';
import { actorRefused } from '../../session/actor';
import { snapshotDenied, staleOf, stateConflictOf, type BasisQuery, type DdlBasis, type GateB, type GateBFinding } from './outputsPort';

export interface DdlSearch {
  area: string | null;
  ver: number | null;
  snap: string | null;
  work: boolean;
  focus: string | null;
}

export function parseDdlSearch(search: string): DdlSearch {
  const q = new URLSearchParams(search);
  const v = Number(q.get('ver'));
  return { area: q.get('area') || null, ver: Number.isInteger(v) && v >= 1 ? v : null, snap: q.get('snap') || null, work: q.get('src') === 'work', focus: q.get('focus') || null };
}

/** 주소 → 서버 기준 쿼리. 비우면 서버가 최신 확정본(없으면 작업본 · 볼 수 있으면 제출 사본 — BH-ddl-032) */
export function basisQueryOf(s: DdlSearch): BasisQuery {
  if (s.snap) return { snap: s.snap };
  if (s.ver) return { basis: 'confirmed', ver: s.ver };
  if (s.work) return { basis: 'work' };
  return {};
}

/** 최신 확정본 버전 — 확정 상태면 지금 버전, 아니면 기준 확정본(없으면 0) */
export const confirmedVerOf = (v: ModelVersion): number => (v.state === 'confirmed' ? v.ver : (v.baseVer ?? 0));

const stepName = (b: { step?: 'rejected' | 'withdrawn' }): string | null => (b.step ? DDL_ENDED_STEP_NAME[b.step] : null);

export type Tone = 'success' | 'warning' | 'info' | 'danger';

/** 머리 배지(BH-ddl-002) — 확정본 성공 색, 나머지 경고 색 */
export function badgeOf(b: DdlBasis): { text: string; tone: Tone } {
  if (b.kind === 'confirmed') return { text: `v${b.ver} 확정본${b.docId ? ` · ${b.docId}` : ''}`, tone: 'success' };
  if (b.kind === 'work') return { text: `v${b.ver} 작업본 — 미리보기 · 승인 전(비공식)`, tone: 'warning' };
  if (b.kind === 'review') return { text: `v${b.ver} 제출 사본 · ${b.docId ?? ''} — 검토용`, tone: 'warning' };
  return { text: `v${b.ver} 제출 사본 · ${b.docId ?? ''} (${stepName(b) ?? '반려 · 회수'})`, tone: 'warning' };
}

/** 기준 선택 값 — conf(최신 확정본) · work · snap:<문서> · ver:<버전>(이전 확정본) */
export function basisChoiceOf(b: DdlBasis, confVer: number): string {
  if (b.kind === 'work') return 'work';
  if (b.kind === 'confirmed' && b.ver === confVer) return 'conf';
  if (b.docId) return `snap:${b.docId}`;
  return `ver:${b.ver}`;
}

/**
 * 기준 선택지(목업 135 ~ 144줄 — 조정자 결정 ③: 이전 확정본 목록은 601 · 602 뒤). 지금은 최신 확정본 · 작업본(작업 중일 때) ·
 * 제출 사본(응답이 review일 때 — 문서 id를 응답에서만 알 수 있다) · 링크로 연 다른 사본(그 배지로).
 */
export function basisOptionsOf(b: DdlBasis, v: ModelVersion, versions?: ReadonlyArray<Pick<ModelVersionSummary, 'ver' | 'state' | 'docId'>>, canSee: (docId: string) => boolean = () => false): Array<[string, string]> {
  const confVer = confirmedVerOf(v);
  const opts: Array<[string, string]> = [];
  if (confVer) opts.push(['conf', `v${confVer} 확정본 (공식)`]);
  // N-05(목업 138줄): 이전 확정본 — 문서가 있으면 그 사본(snap:), 없으면 번호(ver:). 버전 목록(modelVersionsList)을 받은 뒤에만.
  // 문서 번호는 볼 수 있을 때만(TPG6F07-04 · F-449): 지금 연 버전은 DDL 응답의 docId, 나머지는 서버가 그 문서 열람을 허락한 것(canSee — approvalsGet 200).
  // 못 보면 번호 없이 ‘vN 확정본 (공식)’ · ver:(같은 버전이 snap: · ver: 두 항목으로 나오지 않게)
  if (versions)
    for (let n = confVer - 1; n >= 1; n--) {
      const s = versions.find((x) => x.ver === n && x.state === 'confirmed');
      if (!s) continue;
      const shown = b.kind === 'confirmed' && b.ver === n ? b.docId : s.docId && canSee(s.docId) ? s.docId : null;
      if (shown) opts.push([`snap:${shown}`, `v${n} 확정본 (공식) · ${shown}`]);
      else opts.push([`ver:${n}`, s.docId ? `v${n} 확정본 (공식)` : `v${n} 확정본 (공식) · 결재 문서 기록 없음`]);
    }
  if (v.state === 'edit') opts.push(['work', `v${v.ver} 작업본 — 미리보기(승인 전)`]);
  if (b.kind === 'review' && b.docId) opts.push([`snap:${b.docId}`, `v${b.ver} 제출 사본 — 검토용(결재 중)`]);
  const cur = basisChoiceOf(b, confVer);
  if (!opts.some((o) => o[0] === cur)) opts.push([cur, badgeOf(b).text]);
  return opts;
}

/** 기준 선택 → 주소(목업 144줄 — 고르면 다시 연다) */
export function ddlHref(areaId: string, choice: string): string {
  const base = `/ddl?area=${encodeURIComponent(areaId)}`;
  if (choice === 'work') return `${base}&src=work`;
  if (choice.startsWith('snap:')) return `${base}&snap=${encodeURIComponent(choice.slice(5))}`;
  if (choice.startsWith('ver:')) return `${base}&ver=${encodeURIComponent(choice.slice(4))}`;
  return base;
}

export interface Banner {
  tone: Tone;
  head: string;
  rest: string;
  /** [vN 확정본으로 보기] — 0이면 없음 */
  confVer: number;
}

/** 기준 띠(#src-banner, 목업 146 ~ 150줄) — 확정본이면 없음 */
export function srcBannerOf(b: DdlBasis, confVer: number): Banner | null {
  if (b.kind === 'confirmed') return null;
  if (b.kind === 'work')
    return {
      tone: 'warning',
      head: '미리보기 — 승인 전(비공식).',
      rest: `결재를 거치지 않은 작업본의 DDL입니다. ${confVer ? '운영 반영용 DDL은 승인된 확정본에서 내려받으세요.' : '아직 확정본이 없어 작업본 미리보기를 보여 줍니다 — 확정 신청이 승인되면 내려받을 수 있습니다.'}`,
      confVer,
    };
  if (b.kind === 'review') return { tone: 'info', head: `검토용 — 결재 중인 제출 사본(${b.docId ?? ''}).`, rest: '신청자와 결재 담당자만 보고 내려받을 수 있습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.', confVer };
  return { tone: 'warning', head: `${stepName(b) ?? '반려 · 회수된'} 제출 사본(${b.docId ?? ''}) — 공식 DDL이 아닙니다.`, rest: '미리보기만 할 수 있습니다.', confVer };
}

export interface Hidden {
  badge: string;
  head: string;
  rest: string;
  toast: string;
  ended: boolean;
}

/**
 * 열람 제한(BH-ddl-004 · 005 · 038) — 서버가 그 사본에 403 FORBIDDEN을 줄 때. docId = 주소의 snap(없으면 기본 기준이 막힌 것),
 * step = 403 detail.step(반려 · 회수 — 계약 밖 선택 칸, 없으면 결재 중으로 본다), ver = 작업 버전.
 */
export function hiddenOf(docId: string | null, step: 'rejected' | 'withdrawn' | undefined, ver: number): Hidden {
  const ended = !!step;
  const st = step ? DDL_ENDED_STEP_NAME[step] : '결재 중';
  const why = ended ? `${st} 제출 사본은 그 결재 문서를 볼 수 있는 사람만 볼 수 있습니다` : '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다';
  return { badge: docId ? `${docId} ${st} · 열람 제한` : `v${ver} ${st} · 열람 제한`, head: `${docId ? `${docId} ` : ''}${st} · 열람 제한.`, rest: `${why}.`, toast: why, ended };
}

export type ExportAccess = 'ok' | 'scope' | 'role';

/** out.export 판정 — 대상 시스템으로 되면 ok, 대상 없이는 되는데(역할은 있음) 그 시스템에서 안 되면 scope(담당 밖 모델러), 아니면 role */
export function exportAccessOf(me: Me, today: string, systemCode: string): ExportAccess {
  const u = meToActor(me);
  const ctx = rulesCtxFor(u, today);
  if (canUser(ctx, u, 'out.export', { system: systemCode })) return 'ok';
  return canUser(ctx, u, 'out.export') ? 'scope' : 'role';
}

/** 화면이 그리는 기준 — 서버 기준 4종 + 열람 제한 */
export type ViewState = { kind: DdlBasisKind } | { kind: 'hidden'; ended: boolean };

/** 내려받기 · 만들기를 못 하는 이유 — 기준 먼저, 그다음 권한(목업 154 ~ 155줄). 빈 문자열 = 할 수 있음 */
export function dlWhyOf(v: ViewState, access: ExportAccess, noun: 'DDL' | '산출물' = 'DDL'): string {
  if (v.kind === 'work') return '승인된 확정본만 내려받을 수 있습니다';
  if (v.kind === 'hidden') return v.ended ? '그 결재 문서를 볼 수 있는 사람만 내려받을 수 있습니다' : '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다';
  if (v.kind === 'ended') return '반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만';
  if (access === 'scope') return `담당 시스템의 ${noun}만 내려받을 수 있습니다`;
  if (access === 'role') return '조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리';
  return '';
}

/** 출력 전 점검 띠(#gb-banner, 300 ~ 301줄) — 차단 danger · 경고 warning · 없음 success. 차단 문구는 작업본 · 사본 둘 */
export function gbBannerOf(g: GateB, kind: DdlBasisKind): { tone: Tone; head: string; rest: string } {
  const b = g.block.length;
  const w = g.warn.length;
  const head = `출력 전 점검: 차단 ${b} · 경고 ${w}.`;
  if (b)
    return {
      tone: 'danger',
      head,
      rest:
        kind === 'work'
          ? '차단 항목(물리명·타입 누락 · 이름 중복 · 이름 변경 순서 등)이 있어 내려받기가 막힙니다 — 오른쪽 점검 행의 [모델에서 열기] · [표준 맞추기]로 고치세요.'
          : '이 사본에 차단 항목(물리명·타입 누락 · 이름 중복 · 이름 변경 순서 등)이 있어 내려받기가 막힙니다 — 사본은 고칠 수 없으니 작업본에서 고쳐 다시 확정 신청하세요(점검 행의 [모델에서 열기]로 위치 확인).',
    };
  if (w) return { tone: 'warning', head, rest: '표준 위반은 경고로 남고 예외 사유와 함께 출력합니다.' };
  return { tone: 'success', head, rest: '문제 없음.' };
}

/** 점검 행의 고칠 곳(BH-ddl-020) — 엔터티가 있을 때만. 사본(결재 문서 있음)이면 &snap= 유지, 표준 맞추기는 std 항목 · 작업본만 */
export function fixLinksOf(areaId: string, f: GateBFinding, b: DdlBasis): { model: string | null; std: string | null } {
  if (!f.entityId) return { model: null, std: null };
  const a = encodeURIComponent(areaId);
  const e = encodeURIComponent(f.entityId);
  const snap = b.kind !== 'work' && b.docId ? `&snap=${encodeURIComponent(b.docId)}` : '';
  return {
    model: `/model?area=${a}&focus=${e}${snap}`,
    std: f.fix === 'std' && b.kind === 'work' ? `/standardize?area=${a}&f=todo&from=ddl&e=${e}${f.attrId ? `&a=${encodeURIComponent(f.attrId)}` : ''}` : null,
  };
}

/** sql의 줄 — 끝 줄바꿈 하나는 빈 줄로 세지 않는다(F-413: 줄 번호 · 복사 줄 수는 이것으로) */
export function sqlLinesOf(sql: string): string[] {
  if (!sql) return [];
  const lines = sql.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export const copyToastOf = (n: number): string => `SQL ${n}줄을 클립보드에 복사했습니다`;
export const downloadToastOf = (fileName: string, n: number): string => `${fileName}을(를) 내려받았습니다 — ${n}줄 · UTF-8 · 감사 로그에 기록`;

const STEP_NOW: Record<string, string> = { rejected: '반려됨', withdrawn: '회수됨' };
/** 409 CONFLICT_STALE_REVISION detail.kind — 지금 사본 종류가 본 것과 다르면 */
const KIND_NOW: Record<string, string> = { confirmed: '확정됨', ended: '반려 · 회수됨', work: '작업본으로 돌아감' };

/**
 * 내려받기 실패(BH-ddl-039) — 상태 · 권한이 바뀐 것이면 지금 상태로 다시 읽는다(reload). 그 밖(네트워크 · 서버 오류 · 입력)은 그대로 두고 알린다.
 * 지금 상태(702 실제 detail)를 괄호로 붙인다 — 409 CONFLICT_STATE { reason: work · ended, step? } · 409 CONFLICT_STALE_REVISION { kind, snapshotHash }(kind가 본 것과 다를 때).
 */
export function downloadFailOf(status: number, e: Pick<ApiError, 'code' | 'message' | 'detail'>, b: DdlBasis): { text: string; reload: boolean; quiet?: true } {
  // 행위자 거절은 상태 충돌(409)이 아니다 — 셸이 다시 확인 · 안내, 화면은 보이지 않는다(TP3003-02)
  if (actorRefused({ status, error: e })) return { text: '', reload: false, quiet: true };
  const st = stateConflictOf(e);
  const sr = staleOf(e);
  if (st || sr) {
    const label = st ? (st.step ? STEP_NOW[st.step] : st.reason === 'ended' ? '반려 · 회수됨' : undefined) : sr!.kind && sr!.kind !== b.kind ? KIND_NOW[sr!.kind] : undefined;
    const now = label ? `(${label})` : '';
    return { text: b.docId ? `${b.docId}의 상태가 바뀌어${now} 내려받지 않았습니다 — 지금 상태로 다시 열었습니다` : `v${b.ver} 확정본이 바뀌어 내려받지 않았습니다 — 지금 상태로 다시 열었습니다`, reload: true };
  }
  if (e.code === 'CONFLICT_GATE_BLOCKED') return { text: e.message, reload: true };
  if (status === 403) {
    // F-489: 사본 열람 거절(detail.reason snapshot)만 열람 제한 안내 — 일반 FORBIDDEN(out.export 거절 · detail.perm)은 아래 권한 변경 안내
    if (snapshotDenied(status, e)) return { text: '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다', reload: true };
    return { text: '내려받기 권한이 바뀌어 내려받지 않았습니다 — 지금 권한으로 다시 열었습니다', reload: true };
  }
  return { text: failureSentence('내려받지 않았습니다', status > 0 && status < 500 ? e : undefined), reload: false };
}

/**
 * 주소에 area가 없을 때의 기본 영역(목업 app.js defArea 261 · ddl.html 86 — MS-ddl-1) — 시스템을 차례로 보며 편집할 수 있는(model.edit) 첫 영역,
 * 없으면 볼 수 있는 첫 영역. 사용 중지 영역은 고르지 않는다. 없으면 null
 */
export function defaultAreaOf(all: ReadonlyArray<{ code: string; areas: ReadonlyArray<{ id: string; off?: boolean }> }>, canEdit: (code: string) => boolean, system?: string | null): string | null {
  // 주소가 시스템을 정했으면 그 시스템 안에서만(TPG6F07-05 · app.js 983 — 다른 시스템으로 가지 않음)
  const systems = system ? all.filter((s) => s.code === system) : all;
  for (const s of systems) if (canEdit(s.code)) for (const a of s.areas) if (!a.off) return a.id;
  for (const s of systems) for (const a of s.areas) if (!a.off) return a.id;
  return null;
}
