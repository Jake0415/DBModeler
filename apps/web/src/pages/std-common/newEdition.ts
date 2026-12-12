/**
 * 공통표준 새 판 반영(SC-18) 순수 함수 — 목업 std-common.html 333 ~ 470줄의 문구. 막는 판정은 @neodb/rules(commonUploadDeny · commonSubmitDeny · commonRoundProblem)만 쓴다.
 */
import { COMMON_ISSUES, COMMON_VER_RE, type CommonDeny, type CommonIssue } from '@neodb/domain';
import { commonRoundProblem, commonSubmitDeny, commonUploadDeny } from '@neodb/rules';
import { STEP_NAME } from '../approvals/apprRules';
import type { CommonApply, CommonBatch, CommonDocRef, CommonRow } from './port';

export type Ed = { ver: string; round: number };
const n3 = (n: number) => n.toLocaleString('en-US');
export const docHref = (id: string): string => `/approvals?doc=${encodeURIComponent(id)}`;

/** 파일 이름의 판 표기 — ‘공공데이터 공통표준(2026.05월).xlsx’ → 2026.05. 못 읽으면 null(화면이 묻는다) */
export function verOfFile(name: string): string | null {
  const m = /(?<!\d)(20\d{2})(?:[.\-_년\s]+(\d{1,2})|(\d{2}))(?!\d)/.exec(name);
  if (!m) return null;
  const ver = `${m[1]}.${(m[2] ?? m[3])!.padStart(2, '0')}`;
  return COMMON_VER_RE.test(ver) ? ver : null;
}

export const isApplying = (a: Pick<CommonApply, 'state'>): boolean => a.state === 'queued' || a.state === 'running';
/** 진행 중인 공통표준 신청. doc null = 있지만 이 사람이 볼 수 없는 문서(번호 · 링크를 보이지 않는다) */
export interface OpenRef { doc: CommonDocRef | null; batch: CommonBatch }
/**
 * 신청한 묶음 가운데 결재 중인 것. 볼 수 없는 문서는 서버가 doc null로 주고 끝난 것인지는 알려 주지 않는다(묶음 status는 반려 · 회수 뒤에도 submitted) —
 * 그래서 확실할 때만 진행 중으로 본다: 진행 중인 신청은 하나뿐이니 가장 최근 신청이고, 반영 중이거나 seesEnded(끝난 사전 문서는 모두 보는 사람 — appr.viewall)일 때.
 */
export function openRef(list: readonly CommonBatch[], seesEnded: boolean): OpenRef | null {
  const sent = list.filter((b) => b.status === 'submitted');
  const seen = sent.find((b) => !!b.doc && ['da', 'biz', 'final'].includes(b.doc.step));
  if (seen) return { doc: seen.doc, batch: seen };
  const at = (b: CommonBatch) => b.submittedAt ?? b.createdAt;
  const last = sent.reduce<CommonBatch | null>((m, b) => (!m || at(b) > at(m) ? b : m), null);
  return last && !last.doc && last.apply.state !== 'done' && (isApplying(last.apply) || seesEnded) ? { doc: null, batch: last } : null;
}

/** 반영 작업 글 */
export function applyText(a: CommonApply): string {
  if (a.state === 'queued') return '반영 대기';
  if (a.state === 'running') return `반영 중 · ${n3(a.done)}건`;
  if (a.state === 'failed') return `반영 실패${a.error ? ` — ${a.error}` : ''}`;
  return '';
}

/** 진행 중인 신청 — 볼 수 있는 문서 · 볼 수 없음(hidden) · 없음 */
export type OpenIn = CommonDocRef | 'hidden' | null;
export const openIn = (o: OpenRef | null): OpenIn => (o ? (o.doc ?? 'hidden') : null);
export interface UploadBlock { kind: 'done' | 'open'; msg: string; doc?: CommonDocRef }
/** 올릴 수 없는 까닭(rules commonUploadDeny). ver null = 아직 파일을 고르지 않음(진행 중 신청만 본다) */
export function uploadBlock(x: { ver: string | null; current: Ed | null; open: OpenIn; curDoc?: string | null }): UploadBlock | null {
  const deny = commonUploadDeny({ ver: x.ver ?? '9999.12', current: x.current, open: !!x.open });
  if (deny === 'done')
    return { kind: 'done', msg: x.ver === x.current!.ver ? `공통표준 ${x.ver}는 이미 현재 판입니다(반영 문서 ${x.curDoc || '—'}).` : `공통표준 ${x.ver}는 지금 판 ${x.current!.ver}보다 앞선 판이라 올릴 수 없습니다.` };
  if (deny === 'open') {
    const d = x.open === 'hidden' ? null : x.open;
    return d
      ? { kind: 'open', msg: `공통표준 신청 ${d.id}(${STEP_NAME[d.step]} 차례)가 진행 중입니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.`, doc: d }
      : { kind: 'open', msg: '진행 중인 공통표준 신청이 있습니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.' };
  }
  return null;
}

export const STALE_TEXT = '비교한 뒤 사전이나 판이 바뀌었습니다 — 원본을 다시 올려야 합니다';
export const STALE_REV_TEXT = '저장하지 않았습니다. 다른 곳에서 먼저 바뀌어 최신 내용을 다시 불러왔습니다. 확인한 뒤 다시 하세요';
export const BLOCKED_TEXT = '신청하지 않았습니다. 기관 항목과 충돌해 막힌 항목이 들어 있습니다. 판 비교의 DA 처리 목록을 확인한 뒤 항목을 다시 고르세요';
export const HELD_TEXT ='앞선 변경을 저장하지 못해 신청하지 않았습니다. 비교를 확인한 뒤 다시 신청하세요';
export const OPEN_TEXT ='진행 중인 공통표준 신청이 있어 올릴 수 없습니다';

export interface SubmitInput { role: boolean; ver: string; round: number; current: Ed | null; open: OpenIn; picked: number; blocked: number; stale: boolean; why: string }
/** 신청할 수 없는 까닭 — rules commonSubmitDeny(역할 · 판 · 진행 중 · 차수 · 고른 것 · 막힌 것) + 낡은 비교 · 빈 사유 */
export function submitBlock(x: SubmitInput): { code: CommonDeny | 'stale' | 'why'; text: string } | null {
  const deny = commonSubmitDeny({ role: x.role, ver: x.ver, round: x.round, current: x.current, open: !!x.open, picked: x.picked, blocked: x.blocked });
  if (deny === 'role') return { code: deny, text: '' };
  if (deny === 'done' || deny === 'open') return { code: deny, text: uploadBlock(x)!.msg };
  if (x.stale) return { code: 'stale', text: STALE_TEXT };
  if (deny === 'round') return { code: deny, text: commonRoundProblem(x.round, x.current?.round ?? 0)! };
  if (deny === 'empty') return { code: deny, text: '반영할 항목을 하나 이상 고르세요' };
  if (deny === 'blocked') return { code: deny, text: `검사에서 막힌 항목 ${x.blocked}건이 있습니다` };
  return x.why.trim() ? null : { code: 'why', text: '신청 사유를 입력해야 올릴 수 있습니다' };
}

/* ---------- 비교 표 ---------- */

const FIELD: Readonly<Record<string, string>> = {
  abbr: '영문약어명', eng: '영문명', description: '설명', isFormat: '형식단어', domainClass: '도메인분류', synonyms: '이음동의어', forbidden: '금칙어', enactRound: '제정차수',
  group: '도메인그룹', dataType: '데이터타입', length: '길이', scale: '소수점 길이', storeFmt: '저장 형식', showFmt: '표현 형식', unit: '단위', allowed: '허용값',
  domain: '도메인', code: '행정표준코드', orgName: '소관기관', allowedRaw: '원문 허용값', values: '코드값', status: '상태',
};
type Val = { value: string; meaning: string };
const isVals = (v: unknown): v is Val[] => Array.isArray(v) && v.every((x) => !!x && typeof x === 'object' && 'value' in x);
export function valueText(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(빈 값)';
  if (v === 'active') return '사용';
  if (v === 'retired') return '사용 중지';
  if (typeof v === 'boolean') return v ? 'Y' : 'N';
  if (isVals(v)) return `코드값 ${v.length}개`;
  return Array.isArray(v) ? v.join(', ') || '(빈 값)' : String(v);
}
export const fieldName = (k: string): string => FIELD[k] ?? k;
export const typeText = (v: Record<string, unknown>): string => (v.dataType ? `${String(v.dataType)}${v.length == null ? '' : `(${String(v.length)}${v.scale ? `,${String(v.scale)}` : ''})`}` : '');
/** 새 판 값 한 줄 — 용어 = 약어 · 도메인, 도메인 = 타입, 코드 = 약어 · 코드값 수, 단어 = 약어 */
export function itemText(x: { kind: CommonRow['kind']; abbr: string; values: Record<string, unknown> }): string {
  const v = x.values;
  if (x.kind === 'domain') return typeText(v) || x.abbr;
  const tail = x.kind === 'term' ? v.domain : x.kind === 'code' && isVals(v.values) ? valueText(v.values) : '';
  return [x.abbr, tail].filter(Boolean).join(' · ');
}
export const MISSING_WHY = '원본에 없는 항목입니다 — 원본이 덜 온 것일 수 있어 처음에 고르지 않았습니다. 폐기된 것이 맞으면 고르세요';
/** 행의 ‘지금’ · ‘새 판’ 글(줄마다 하나)과 이유 */
export function rowView(r: Pick<CommonRow, 'change' | 'kind' | 'abbr' | 'values' | 'fields' | 'missing'>): { now: string[]; next: string[]; why: string | null } {
  if (r.change === 'add') return { now: ['—'], next: [itemText(r)], why: null };
  if (r.change === 'retire') return { now: ['사용'], next: ['사용 중지'], why: r.missing ? MISSING_WHY : null };
  const now: string[] = [], next: string[] = [];
  for (const [k, f] of Object.entries(r.fields)) {
    if (isVals(f.before) && isVals(f.after)) {
      const have = new Set(f.before.map((x) => x.value));
      const plus = f.after.filter((x) => !have.has(x.value)).map((x) => `+${x.value} ${x.meaning}`);
      now.push(valueText(f.before));
      next.push(`${valueText(f.after)}${plus.length ? ` (${plus.join(', ')})` : ''}`);
    } else {
      now.push(`${fieldName(k)}: ${valueText(f.before)}`);
      next.push(`${fieldName(k)}: ${valueText(f.after)}`);
    }
  }
  return { now, next, why: null };
}
export const isBlocked = (r: { issues: readonly CommonIssue[] }): boolean => r.issues.some((i) => i.level === 'block');
/** 영향 열의 번호 — ‘①②’ */
export const marksOf = (issues: readonly CommonIssue[], level: 'block' | 'warn'): string => issues.filter((i) => i.level === level).map((i) => COMMON_ISSUES[i.code].mark).join('');

/** 서버가 신청을 막은 항목들(400 detail) — 참조 검사 { name, msg } · 신청 검사 { key, problems } · 글자 */
export function submitProblems(detail: unknown): string[] {
  const items = (detail as { items?: unknown } | null | undefined)?.items;
  if (!Array.isArray(items)) return [];
  return items.map((x: unknown) => {
    if (typeof x !== 'object' || x === null) return String(x);
    const o = x as { key?: unknown; name?: unknown; msg?: unknown; problems?: unknown };
    const key = String(o.key ?? '').split(':');
    const name = o.name ?? (key[0] === 'add' ? key[2] : key[1]) ?? key[0];
    const why = Array.isArray(o.problems) ? o.problems.map((p: unknown) => (typeof p === 'object' && p !== null ? String((p as { msg?: unknown }).msg ?? '') : String(p))) : [String(o.msg ?? '')];
    return [String(name), ...why].filter(Boolean).join(' · ');
  });
}

/* ---------- 적재 이력 ---------- */

export interface BatchHist { ver: string; kind: '새 판 신청'; docId: string | null; state: string; cls: string; at: string; by: string; content: string }
/** 공통표준 신청 행(목업 458줄 drawHist) */
export function batchHist(b: CommonBatch): BatchHist {
  const d = b.doc, a = b.apply;
  const [state, cls] =
    a.state === 'done' || d?.step === 'done' ? ['반영됨', 'b-success']
    : d?.step === 'rejected' ? ['반려됨', 'b-danger']
    : d?.step === 'withdrawn' ? ['회수됨', 'b-end']
    : isApplying(a) ? ['반영 중', 'b-info']
    : a.state === 'failed' ? ['반영 실패', 'b-danger']
    : d ? [`${STEP_NAME[d.step]} 차례`, 'b-info'] : ['—', ''];
  const tail = a.state === 'done' ? `반영 ${n3(a.done)}건` : d?.step === 'rejected' || d?.step === 'withdrawn' ? '' : applyText(a);
  return {
    ver: b.round === null ? b.ver : `${b.round}차(${b.ver})`, kind: '새 판 신청', docId: d?.id ?? null, state: state!, cls: cls!,
    at: (b.submittedAt ?? b.createdAt).slice(0, 10), by: b.byName || b.by, content: [d?.title ?? b.fileName, tail].filter(Boolean).join(' · '),
  };
}
