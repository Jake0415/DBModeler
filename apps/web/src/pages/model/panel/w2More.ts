/**
 * 모델 ② W2 화면 판정 · 문구(T-P5-406) — 목업 model.html nodeHTML 624 · 속성 그리드 1404 · openUk 1285 · openSec 1301 · libState · openLib 1337 · openSyncPrev 1363 · 2804,
 * assets/w2.js(w2SysCols · w2UkCheck · w2SecWarn · w2SyncGroups · w2Library), 33-w2-mockup §2 · §3-1 · §3-2 · §3-3.
 * 판정은 @neodb/rules(syscolsFor · ukCheck · syncDiffGroups — 서버 · DDL 생성기와 같은 규칙)를 그대로 부르고, 표시는 문서 값으로만 한다(이름 추정 없음 — TP5405-03 교훈).
 */
import { ENTITY_TYPE_NAME, PRIVACY_KIND_NAME, libraryInUseText, type LibraryEntry, type PrivacyKind, type EncryptKind, type SystemColumnDef } from '@neodb/domain';
import { entityTypeOf, syncDiffGroups, syscolsFor, ukCheck, type SystemColumnSet } from '@neodb/rules';
import type { SyncDiffItem } from '@neodb/rules';
import type { EntitySnap } from '@neodb/model-doc';
import type { Layout } from '../canvas/toFlow';
import { toW2 } from './entityW2';

/* ---------- 시스템 컬럼(PH-R05 · BH-model-561) ---------- */

/** 설정 조회 값 → 규칙 입력(읽지 못했으면 null — 표시하지 않음) */
export function sysSetOf(c: { cols: ReadonlyArray<{ termId?: string | null; term: string; name: string; type: string; req: boolean }>; excl?: readonly string[]; codeTableRegOnly: boolean } | null | undefined): SystemColumnSet | null {
  if (!c) return null;
  return {
    cols: c.cols.map((x) => ({ termId: x.termId ?? null, term: x.term, name: x.name, type: x.type, req: x.req })),
    excl: (c.excl ?? []).filter((x): x is SystemColumnSet['excl'][number] => x === 'external' || x === 'virtual' || x === 'retired'),
    codeTableRegOnly: c.codeTableRegOnly,
  };
}
/**
 * 물리 · 통합 보기의 시스템 컬럼(목업 624 · 1404) — 참조 엔터티 · 논리 보기는 없음(null).
 * 유형이 ‘제외할 테이블 유형’에 들면 excluded(노드 ‘시스템 컬럼 제외 · 유형 <유형>’ · 그리드 행 없음), 아니면 rules syscolsFor(겹침 · _R 등록만 포함).
 */
export function sysColsView(e: EntitySnap, set: SystemColumnSet | null, layout: Layout): { cols: SystemColumnDef[]; text: string } | null {
  if (layout === 'L' || e.ref || !set) return null;
  const ty = entityTypeOf(e);
  if (ty !== 'normal' && (set.excl as readonly string[]).includes(ty)) return { cols: [], text: `시스템 컬럼 제외 · 유형 ${ENTITY_TYPE_NAME[ty]}` };
  const cols = syscolsFor(toW2(e), set);
  return cols.length ? { cols, text: `시스템 컬럼 ${cols.length} · ${cols.map((c) => c.name).join(' · ')}` } : null;
}

/* ---------- [+ UK] 묶기(LG-R05 · BH-model-553 · 554) ---------- */

/** 고를 수 있는 컬럼 — 물리명이 있는 속성(목업 a.p && a.p !== '—') */
export const ukCands = (e: EntitySnap) => e.attrs.filter((a) => !!a.phys);
/** [UK 만들기] 막는 이유(rules ukCheck — 고른 순서 · 순서 무관 같은 묶음) */
export const ukWhy = (e: EntitySnap, ids: readonly string[]): string | null => ukCheck(toW2(e), ids)?.msg ?? null;
export const ukToast = (name: string, cols: readonly string[]): string => `UK ${name}(${cols.join(', ')})를 만들었습니다 · 이름은 명명 템플릿을 따릅니다`;
export const ukIntro = '한 UK로 묶을 컬럼을 고르세요. 고른 순서가 UK 컬럼 순서이고, 이름은 명명 템플릿';
/** 참조 엔터티의 [+ UK] 이유(목업 1219) */
export const refEditWhy = (name: string): string => `‘${name}’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`;

/* ---------- 보안 직접 지정(LG-R10 · BH-model-556) ---------- */

/** 고유식별 · 민감인데 암호화 없음 — 막지 않고 경고 글(rules privacyNeedsEncryption과 같은 조건, 목업 w2SecWarn) */
export const secWarn = (kind: PrivacyKind, enc: EncryptKind): string => ((kind === 'unique' || kind === 'sensitive') && enc === 'none' ? `${PRIVACY_KIND_NAME[kind]}인데 암호화가 없음 — 모델 검증에서 경고합니다` : '');
export const SEC_SAME = '도메인 값과 같아 직접 지정하지 않았습니다';
export const secRevertToast = (name: string): string => `‘${name}’ 보안 속성을 도메인 값으로 되돌렸습니다`;

/* ---------- 논리 변경 반영 미리보기(PH-R02 · BH-model-559 · 560) ---------- */

export const SYNC_NONE = '물리에 반영할 논리 변경이 없습니다';
export const syncTitle = (n: number): string => `물리에 반영 미리보기 — 논리 변경 ${n}건`;
/** 대기 목록 → 종류별 표(rules syncDiffGroups) */
export const syncGroups = (list: readonly SyncDiffItem[]) => syncDiffGroups(list.map((d) => ({ kind: d.kind, op: d.op, en: d.en, ...(d.a ? { a: d.a } : {}), msg: d.msg })));
/** 작업 배지 색(목업 — 삭제 빨강 · 추가 초록) */
export const opCls = (op: string): string => (op === '삭제' ? ' b-danger' : op === '추가' ? ' b-success' : '');

/* ---------- 공통 엔터티 라이브러리(RP-R03 · BH-model-548 ~ 552) ---------- */

/** 이 영역 엔터티의 라이브러리 행(원본 = 이 영역) */
export const libRowOf = (rows: readonly LibraryEntry[] | undefined, here: string, id: string): LibraryEntry | undefined => rows?.find((r) => r.areaId === here && r.entityId === id);
/**
 * 엔터티 탭 줄 ‘공통 엔터티 라이브러리: <상태>’(BH-model-548 — 목업 libState) — 최신 확정본 등록(row.reg)과 작업본 lib(문서 값)로 정한다.
 * head 굵은 글 · badge ‘확정 대기’ · rest 나머지
 */
export function libState(e: Pick<EntitySnap, 'lib'>, row: LibraryEntry | undefined): { head: string; badge: boolean; rest: string } {
  const inB = !!row?.reg;
  if (e.lib) return inB ? { head: '등록됨', badge: false, rest: ` — 다른 업무 영역이 v${row!.base} 확정본에서 참조로 가져올 수 있습니다` } : { head: '등록됨', badge: true, rest: ' — 이 영역이 확정되면 다른 업무 영역이 참조로 가져올 수 있습니다' };
  if (inB) return { head: '등록 해제', badge: true, rest: ` — 이 영역이 확정될 때까지는 v${row!.base} 확정본의 등록이 유지됩니다` };
  return { head: '등록 안 됨', badge: false, rest: '' };
}
export const libRegToast = (name: string): string => `‘${name}’을(를) 공통 엔터티로 등록했습니다 — 이 영역이 확정되면 다른 업무 영역이 라이브러리에서 참조로 가져올 수 있습니다`;
export const libUnregToast = (name: string): string => `‘${name}’을(를) 공통 엔터티 라이브러리에서 뺐습니다`;
/** 해제를 막는 이유(사용처가 있으면 — rules libraryUnregisterBlock과 같은 문구) */
export const libUnregBlock = (row: LibraryEntry | undefined): string | null => (row?.uses.length ? libraryInUseText(row.uses.length) : null);
export const libTitle = (n: number): string => `공통 엔터티 라이브러리 — ${n}개`;
export const LIB_EMPTY = '등록된 공통 엔터티가 없습니다 — 엔터티 탭의 [공통 엔터티로 등록]으로 등록합니다';
export const LIB_NO_BASE = '원본 영역에 확정본이 없어 아직 참조할 수 없습니다';
export const LIB_SAME = '이 영역에 같은 엔터티가 이미 있습니다';

export type LibAct =
  | { k: 'own'; pending: boolean }
  | { k: 'pending' }
  | { k: 'cannot' }
  | { k: 'using' }
  | { k: 'refresh'; to: number; eid: string; why: string | null }
  | { k: 'import'; why: string | null }
  | { k: 'none' };
/**
 * 라이브러리 창 동작 칸(BH-model-551 — 목업 openLib act) — blocked = 지금 막힌 이유(역할은 있음), noRole = 편집 역할 없음(버튼 없음).
 * 원본 = 이 영역 → ‘이 영역의 원본’(+ 확정 대기) · 이미 참조 중 → 원본 새 확정본이면 [원본 v<n>로 갱신] 아니면 ‘참조 중’ · 확정 대기 · 등록 해제됨(새로 가져올 수 없음) · [참조로 가져오기]
 */
export function libAction(o: LibraryEntry, here: string, E: readonly EntitySnap[], blocked: string | null, noRole: boolean): LibAct {
  if (o.areaId === here) return { k: 'own', pending: !!o.pending };
  const mine = E.find((x) => x.ref && x.ref.area === o.areaId && x.ref.id === o.entityId);
  if (mine) return !noRole && o.base > (mine.ref!.ver ?? 0) ? { k: 'refresh', to: o.base, eid: mine.id, why: blocked } : { k: 'using' };
  if (o.pending && !o.reg) return { k: 'pending' };
  if (!o.reg) return { k: 'cannot' };
  if (noRole) return { k: 'none' };
  const same = E.some((x) => (!x.ref && (x.id === o.entityId || (!!o.phys && x.phys === o.phys))) || (x.ref && x.ref.id === o.entityId));
  // 공통 묶음 행(common — 계약: 판 번호 없음이라 base 0 · 늘 reg)은 확정본 없음으로 막지 않는다(TP5406-02)
  return { k: 'import', why: blocked ?? (!o.base && !o.common ? LIB_NO_BASE : same ? LIB_SAME : null) };
}
/** 이 영역의 참조 가운데 원본에 새 확정본이 있는 것(BH-model-552 — 라이브러리 행의 base 기준) */
export function libStale(rows: readonly LibraryEntry[] | undefined, E: readonly EntitySnap[]): EntitySnap[] {
  if (!rows) return [];
  return E.filter((x) => x.ref && rows.some((r) => r.areaId === x.ref!.area && r.entityId === x.ref!.id && r.base > (x.ref!.ver ?? 0)));
}
export const libStaleToast = (names: readonly string[]): string => `공통 엔터티 ${names.length}개(${names.join(', ')})의 원본에 새 확정본이 있습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다`;
