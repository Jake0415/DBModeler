// 연결 용어 참조 서명의 역참조(T-P6-302c 수정 1 · TP6302c-01 — D-188 5항 · MD-50).
// rules judgeRefs는 이름 분해 단어 · 지금 용어 도메인만 남긴다 — 연결 용어의 구성 단어(word_ids)가 이름 분해에 없으면
// 그 단어 판이 올라도 items 짓기가 항목을 다시 판정하지 않아 저장 서명 비교(link_basis_changed)가 늦는다.
import type { JudgeRefInput } from '@neodb/db';
import { judgeIdKey } from '@neodb/domain';
import type { TermSig } from '@neodb/model-doc';
import type { ModelCheckModel } from '@neodb/rules';
import type { ProjectedRows } from './rows.js';

type SigLike = Pick<TermSig, 'words' | 'dom'> | undefined;
const idsOf = (s: SigLike): { words: string[]; dom: string[] } => ({
  words: Array.isArray(s?.words) ? s.words.filter((w): w is string => typeof w === 'string' && w !== '') : [],
  dom: typeof s?.dom === 'string' && s.dom ? [s.dom] : [],
});

/**
 * 투영 행(projectRows가 낸 속성 · 엔터티 행만 — 행 없는 항목에 걸면 items 짓기에서 묘비가 생긴다)마다
 * 연결 용어(extra term)의 지금 서명(sigNow) ∪ 저장 서명(extra sig)의 단어 → `word` · 도메인 → `domain` 역참조.
 * 열쇠(항목 id, 종류, 키)가 같은 줄은 처음 것만, have(이미 있는 줄)는 빼고 돌려준다(judge_refs 기본 키 — attrCodeRefs와 같은 규칙).
 */
export function linkSigRefs(rows: ProjectedRows, model: ModelCheckModel, sigNow: ReadonlyMap<string, TermSig> | undefined, have: readonly JudgeRefInput[]): JudgeRefInput[] {
  const k = (r: Pick<JudgeRefInput, 'itemId' | 'refKind' | 'refKey'>) => JSON.stringify([r.itemId, r.refKind, r.refKey]);
  const seen = new Set(have.map(k));
  const ex = model.extra ?? {};
  const out: JudgeRefInput[] = [];
  const add = (itemId: string, entId: string, link: { term?: string; sig?: TermSig } | undefined) => {
    if (!link?.term) return;
    const now = idsOf(sigNow?.get(link.term)), saved = idsOf(link.sig);
    const refs: JudgeRefInput[] = [
      ...[...now.words, ...saved.words].map((w): JudgeRefInput => ({ itemId, refKind: 'word', refKey: judgeIdKey(w), entId })),
      ...[...now.dom, ...saved.dom].map((d): JudgeRefInput => ({ itemId, refKind: 'domain', refKey: judgeIdKey(d), entId })),
    ];
    for (const r of refs) if (!seen.has(k(r))) { seen.add(k(r)); out.push(r); }
  };
  for (const e of rows.entities) add(e.itemId, e.itemId, ex.entities?.[e.itemId]);
  for (const a of rows.attrs) add(a.itemId, a.entId, ex.attrs?.[a.itemId]);
  return out;
}
