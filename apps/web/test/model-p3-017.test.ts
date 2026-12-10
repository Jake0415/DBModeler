// T-P3-017 모델 캔버스 · 패널 후속 정리 — 순수 함수 단위 시험(F-600 · …)
import { describe, expect, it } from 'vitest';
import { arrangeBanners } from '../src/pages/model/registry';
import '../src/pages/model/ext/builtin';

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
