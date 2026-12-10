역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-012.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-092-p3-start.md(2), docs/arch/01-backend-architecture-v1.md §13.1, 작업 보고 docs/impl/test-runs/20261210-1700_T-P3-012_처음.md(브랜치 안)
작업: T-P3-012 리뷰 — `git diff main...Jake0415/t-p3-012`(끝 커밋 bfa09e98, 구현 95f6e70a). worktree t-p3-012. packages/model-doc 문서 구조 보강 11항목.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(공동 편집 문서 — 호환 · 무결성)
- **호환**: 옛 문서 · 체크포인트 · 제출 사본 해시가 그대로인지(SCHEMA_VER 유지 판단이 맞는지 — 새 칸이 모두 선택 칸이고 없을 때 옛 동작과 같은지). 엔터티 생성 순번 정렬(F-821)이 옛 문서에서 id 순을 유지하는지, 스냅샷 · 해시에 새 칸이 없을 때 끼어들지 않는지.
- **쓰기 검증(validate.ts)**: 참조 사본 갱신 허용(opts.refSources)이 ‘원본 새 확정판으로 통째 교체 + ver 증가’만 통과시키고, 부분 고침 · ver 그대로 · 낮은 ver · 다른 원본은 여전히 `ref-modified`로 막는지(우회 길 없음). 숨긴 관계 · 보기 순서가 지운 관계 · 잘못된 순번을 걸러 내는지.
- **한 트랜잭션**: reflectToPhys · createRelationFk · refreshRefCopy가 Y 트랜잭션 하나로 묶이고 실패 때 반쯤 쓰인 상태가 남지 않는지, 대상 바뀜이면 적용 없이 이유를 돌려주는지.
- **공개 API는 더하기만**: 기존 export 이름 · 시그니처 변경 · 삭제가 없는지(apps/web · apps/collab import 깨짐). package.json · 잠금 파일 무변경.
- **F-561**: 프로토타입 없는 사전 — `__proto__` · `constructor` id 시험, 같은 꼴 사전이 더 남았는지.
- 시험: RED 증거가 ‘구현 먼저, 시험 뒤’라 보고됨 — 시험이 실제로 새 동작을 고정하는지(구현을 되돌리면 실패하는지) 판단. 커버리지 80% 이상.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · 그 worktree에서 `npx vitest run packages/model-doc`(읽기 확인용)만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3012-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
