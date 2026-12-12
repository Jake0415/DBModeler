/**
 * 표준 맞추기 판정 칸 진단 문구(BH-standardize-012 · 013 — T-P2-505w). 목업 standardize.html 행 만들기 156 ~ 181줄 · 공용 판정 문구 DXT 187줄.
 * 판정 사유 라벨(domain STD_REASON_LABEL — 투영 보조 칸)과는 다른 문구라 화면 안에 둔다(PN-33 · 속성 칸은 사유 라벨 그대로).
 * 목업이 문서 id · 규칙 이름을 덧붙이는 자리는 행에 그 값이 없어 목업의 값 없는 문구(DXT)로 보인다.
 * 후보 상태(W-CAND ‘후보 {상태}[ · 신청번호]’ — MD-42 · F-1312)는 영역 후보 목록에서 그 단어 후보를 찾아 붙인다(목업 181줄 candState).
 */
import type { Candidate } from '@neodb/api-client';
import { CAND_STATE_NAME, type CandState, type StdJudgeCode } from '@neodb/domain';
import type { StdAlignRow } from './port';

type DxRow = Pick<StdAlignRow, 'code' | 'name' | 'cand' | 'proposal' | 'st' | 'doc'>;

/** 단어 후보의 지금 상태 · 볼 수 있는 신청번호(없으면 null) */
export interface CandLook {
  state: CandState;
  doc: string | null;
}
export type CandByWord = ReadonlyMap<string, CandLook>;

const LIVE: ReadonlySet<CandState> = new Set(['open', 'converting']);

/** 영역 후보 → 단어 이름별 상태. 같은 이름이 여럿이면 살아 있는(대기 · 신청 전환) 후보 먼저(목업 getCands().find — 닫힌 옛 후보보다 지금 후보) */
export function candByWord(items: readonly Candidate[]): CandByWord {
  const m = new Map<string, CandLook>();
  for (const c of items) {
    if (c.kind !== 'word') continue;
    const had = m.get(c.name);
    if (had && (LIVE.has(had.state) || !LIVE.has(c.state as CandState))) continue;
    m.set(c.name, { state: c.state as CandState, doc: c.doc?.visible && c.doc.id ? c.doc.id : null });
  }
  return m;
}

/** 미등록 단어(목업 181줄 word) — 승인 대기 · 후보 단어는 서버 cand, 없으면 이름 전체(w = … || nm). 미등록 행이 아니면 null */
export function unregWord(r: DxRow): string | null {
  return r.st === 'unreg' ? (r.cand ?? r.name) : null;
}

const word = (r: DxRow): string => r.cand ?? r.name;

/** ‘단어 ‘w’ 후보 {상태}[ · 신청번호]’ — 후보를 못 찾으면(목록을 아직 못 읽음) 상태 없이 */
const candText = (r: DxRow, cands?: CandByWord): string => {
  const c = cands?.get(word(r));
  return `단어 ‘${word(r)}’ 후보${c ? ` ${CAND_STATE_NAME[c.state]}${c.doc ? ` · ${c.doc}` : ''}` : ''}`;
};

/** 코드 → 진단 문구(목업 줄은 각 항목 끝) */
const DX: Readonly<Record<StdJudgeCode, (r: DxRow, cands?: CandByWord) => string>> = {
  OK: () => '표준', // 164
  'T-DONE': () => '승인 완료 — 모델에 반영하면 표준', // 187
  'T-HAVE': (r) => (r.proposal?.termId ? `사전에 있음 ${r.proposal.termId}` : '사전에 있음'), // 178 · 189
  'T-WAIT': (r) => (r.doc ? `${r.doc} 진행 중 — 기다림` : '용어 신청 진행 중'), // 178(문서 id — F-637 ②) · 187
  'T-ENDED': () => '신청이 반려 · 회수됨 — 다시 맞추기', // 187
  'T-GONE': (r) => `표준 연결 끊김 — 사전에서 삭제된 용어 ‘${r.name}’(재검토) · 다른 용어로 다시 연결하거나 예외로`, // 163
  'T-COMB': () => '단어 조합 가능 — 용어 신청', // 178
  'T-SUS': () => '1음절 단어 포함 — 분해 확인', // 178
  'E-NAME': () => '테이블명 미정 — 엔터티 용어 신청', // 156
  'W-PEND': (r) => `단어 ‘${word(r)}’ 승인 대기`, // 181
  'W-CAND': candText, // 181
  'W-UNREG': (r) => `미등록 단어 ‘${word(r)}’`, // 181
  'P-RULE': () => '검수 기준 위반', // 161(규칙 문구 없음 — 칩 이름)
  'X-EX': () => '예외 — 사유 기록', // 165
  'X-NA': () => '비대상', // 166
  'X-NA-RULE': () => '비대상 규칙 일치 — 표준 대상에서 뺌', // 187
};

export function dxText(r: DxRow, cands?: CandByWord): string {
  return DX[r.code]?.(r, cands) ?? r.code;
}
