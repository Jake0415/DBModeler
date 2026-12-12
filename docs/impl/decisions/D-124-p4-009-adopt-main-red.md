# D-124 T-P4-009 수정 2 뒤 채택 · main vitest 빨강(목업 줄 이동) 처리

- 일시: 2026-12-13(KST). 근거: CLAUDE.md 속도 규칙 2(도구 작업 수정 2회) · 위임 모드. 사후 검토용.

## 결정
1. **T-P4-009(시험 도구) 채택 · 병합.**
   - 재리뷰 2에 높음 1건(TP4009-05)이 남았다. `let body = ''`로 시작한 변수에 나중에 함수를 넣고 `test.fail(title, body)`로 넘기는 경우를, 추적 도구가 실행 중 표시로 잘못 센다.
   - 지금 e2e에는 이런 꼴이 없다(표시 분류 33건이 수정 전후 같다). 그래서 다음 관문 판정에 영향이 없다.
   - F-1278(성능 시험 불러오기) · F-1285(실행 사실 없음 6파일)는 해결됐다. 남은 꼴은 F-1296(높음, P4 G6 전)으로 넘긴다.
2. **main vitest 빨강**: G4(f73ad0a4)에서 vitest 13건이 실패했다.
   - 11건: T-P4-010 목업 정정으로 `app.js` 줄이 밀렸다. 목업 줄 번호로 문구를 비교하던 packages/domain 시험(messages-mockup · work-state)이 깨졌다.
     - 계약 작업 T-P4-001에서 줄 번호 대신 문구 · 식별자로 찾게 고쳤다(f02cf95e). 001 병합 때 함께 들어온다.
     - 그때까지 main은 push하지 않는다(010 · 007 병합은 로컬 main에만 있다).
   - 1건: `e2e/states/mockup-states.spec.ts` 생성 파일이 P4 시작 때 바뀐 배정을 반영하지 않았다. 조정자가 `e2e:states:gen`으로 다시 만들었다.
   - 1건: `apps/web/test/outputs-page.test.ts` TP2703b-03은 단독으로 돌리면 통과한다(부하 흔들림). 다음 G4에서 다시 본다.
3. **재발 방지**: 목업(`docs/ux/mockups`)을 바꾸는 UX 작업은 G1에 `VITEST_MAX_FORKS=2 npx vitest run packages/domain scripts/test/states-gen.test.ts`를 더한다. 다음 UX 지시서부터 넣는다.

## 되돌리기
- 1: F-1296을 처리하면 된다. 판정 기준은 그대로다.
- 3: 지시서 문구만 바뀐다.
