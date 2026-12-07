import type { DictBasketItem, DictKind, ReservationKey } from '@neodb/domain';

/**
 * 사전 항목 예약 · 의존 순서(T-P2-201, 설계 §13.4 · 30-metadata MD-01 ~ 05 · MD-14).
 * 예약 키는 dict.item_reservations의 고유 제약과 같은 모양 — 서로 다른 바구니 · 엑셀 묶음이 같은 항목을 동시에 신청하면 DB가 하나만 받는다.
 * 중복 판정 자체(단어명 · 영문명 · 이음동의어 · 금칙어 충돌 — MD-01 ⛔ · 📝)는 신청 검사(rules checkItem — 204)가 하고, 예약은 ‘같은 신규 키 · 같은 항목’ 경합만 막는다.
 */

/** 비교 정규화 — NFKC(전각 → 반각) · 공백 모두 제거 · 대문자(MD-01 ‘공백 제거 · 대소문자 정규화’) */
export const reserveNorm = (s: string): string => s.normalize('NFKC').replace(/\s+/gu, '').toUpperCase();

/** 항목 → 예약 키. 추가 = 신규 키, 변경 · 미사용 · 삭제 = 항목 ID + 기대 버전(없으면 오류 — 요청 검증이 먼저 막아야 하는 입력) */
export function reservationKeys(item: DictBasketItem): ReservationKey {
  if (item.op === 'add') return { res: 'new', kind: item.kind, nameKey: reserveNorm(item.name), abbrKey: reserveNorm(item.abbr ?? '') };
  if (!item.id) throw new Error(`예약 키를 만들지 못했습니다 — ${item.op} 항목(${item.key})에 항목 ID가 없습니다`);
  if (!Number.isInteger(item.ver) || (item.ver as number) < 1) throw new Error(`예약 키를 만들지 못했습니다 — ${item.op} 항목(${item.key})에 기대 버전(1 이상 정수)이 없습니다`);
  return { res: 'edit', kind: item.kind, itemId: item.id, expectedVer: item.ver as number };
}

/** 키 한 줄 표시 — 409 CONFLICT_DUPLICATE detail · 로그용(DB 고유 제약과 같은 칸: 수정 = 항목 ID, 신규 = 종류 · 이름 · 약어) */
export const reservationKeyText = (k: ReservationKey): string => (k.res === 'edit' ? `edit:${k.itemId}` : `new:${k.kind}:${k.nameKey}:${k.abbrKey}`);

const RANK: Record<DictKind, number> = { word: 0, domain: 1, term: 2, 'entity-term': 2, code: 3 };

/**
 * 의존 순서(MD-14 · DX-09, 목업 app.js orderItems) — 추가: 단어 → 도메인 → 용어 · 엔터티 용어 → 코드, 그다음 변경 · 미사용 · 삭제.
 * 같은 순위는 넣은 순서. 추가하는 용어 · 엔터티 용어가 같은 신청의 새 단어(분해 결과 parts — 없으면 이름에 들어 있는 새 단어) · 새 도메인을 쓰면 dep에 그 이름.
 * 승인 반영도 같은 순서(203). 입력은 바꾸지 않고 새 배열을 돌려준다.
 */
export function basketOrder(items: readonly DictBasketItem[]): DictBasketItem[] {
  const rank = (x: DictBasketItem) => (x.op !== 'add' ? 4 : RANK[x.kind]);
  const out = items.map((x, i) => ({ x: { ...x }, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((e) => e.x);
  const newWords = out.filter((o) => o.kind === 'word' && o.op === 'add');
  for (const it of out) {
    delete it.dep;
    if (it.op !== 'add' || (it.kind !== 'term' && it.kind !== 'entity-term')) continue;
    const parts = it.parts ?? newWords.filter((w) => it.name.includes(w.name)).map((w) => w.name);
    const dep = newWords.filter((w) => parts.includes(w.name)).map((w) => w.name);
    const dd = it.dom ? out.find((o) => o.kind === 'domain' && o.op === 'add' && o.name === it.dom) : undefined;
    if (dd) dep.push(dd.name);
    if (dep.length) it.dep = dep;
  }
  return out;
}

/**
 * 부분 반려 뒤 다시 검사할 항목 — 반려한 항목의 이름에 기대던(dep) 항목, 그 항목에 다시 기대던 항목까지(순서는 items 순서).
 * items는 basketOrder 결과(dep가 채워진 것). 반려한 항목 자신은 넣지 않는다.
 */
export function recheckTargets(items: readonly DictBasketItem[], rejectedKeys: readonly string[]): string[] {
  const gone = new Set(rejectedKeys);
  const names = new Set(items.filter((x) => gone.has(x.key)).map((x) => x.name));
  const hit = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const it of items) {
      if (gone.has(it.key) || hit.has(it.key)) continue;
      if ((it.dep ?? []).some((n) => names.has(n))) {
        hit.add(it.key);
        names.add(it.name);
        grew = true;
      }
    }
  }
  return items.filter((x) => hit.has(x.key)).map((x) => x.key);
}
