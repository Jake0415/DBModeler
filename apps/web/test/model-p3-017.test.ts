// T-P3-017 모델 캔버스 · 패널 후속 정리 — 순수 함수 단위 시험(F-600 · F-688 ② · …)
import { describe, expect, it } from 'vitest';
import { fromSnapshot } from '@neodb/model-doc';
import { arrangeBanners } from '../src/pages/model/registry';
import '../src/pages/model/ext/builtin';
import { createDocView } from '../src/pages/model/docView';
import { createMemo, setEntityDesc, setMemoText } from '../src/pages/model/edits';
import { checkInputOf } from '../src/pages/model-confirm/host';
import { sampleSnapshot } from './modelFixtures';

describe('[F-688 ②] 검증 입력 — 메모 · 보기만 바뀌면 문서를 다시 읽지 않는다', () => {
  it('[F-688] 메모 추가 · 본문 수정 = 같은 검증 입력 객체 · 엔터티 편집 = 새 객체(새 값)', () => {
    const doc = fromSnapshot(sampleSnapshot());
    const view = createDocView(doc);
    const first = checkInputOf(doc, view.get())!;
    const id = createMemo(doc, { text: '메모', x: 10, y: 10, view: null });
    expect(view.get().memos.length).toBeGreaterThan(0);
    expect(checkInputOf(doc, view.get())).toBe(first);
    setMemoText(doc, id, '메모 고침');
    expect(checkInputOf(doc, view.get())).toBe(first);
    setEntityDesc(doc, 'e-cust', '설명 바뀜');
    const next = checkInputOf(doc, view.get())!;
    expect(next).not.toBe(first);
    expect(next.entities.find((e) => e.id === 'e-cust')!.desc).toBe('설명 바뀜');
    view.destroy();
  });
});

describe('[F-600] 안내 띠 순서', () => {
  it('[F-600] 목업 BAN 순서(off · rec · lock · view · gate · imp · big) — 복구 띠는 끊김 바로 아래 · 가져오기 띠는 게이트 아래', () => {
    // 화면이 모으는 순서(등록 띠 다음에 rec · imp)로 넣어도
    const got = arrangeBanners(['lock', 'view', 'off', 'ref', 'gate', 'big', 'rec', 'imp'].map((id) => ({ id })));
    expect(got.map((b) => b.id)).toEqual(['off', 'rec', 'lock', 'view', 'ref', 'gate', 'imp', 'big']);
  });
  it('[F-600] 모르는 띠는 뒤로 · 같은 순번이면 들어온 순서', () => {
    expect(arrangeBanners([{ id: 'x' }, { id: 'big' }, { id: 'off' }]).map((b) => b.id)).toEqual(['off', 'big', 'x']);
  });
});
