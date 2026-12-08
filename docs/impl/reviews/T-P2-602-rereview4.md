치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

T-P2-602 재리뷰 4 · `ab2a417...41f1223` · `outcome: succeeded`

- **TP2602-R3-01 고침.** 고정 기록이 실패하면 `abort('cancelled')`가 현재 시도의 `freeze_key`와 일치하는 DB 고정만 비웁니다. 이미 빈 칸에서는 같은 키로 collab의 임시 고정을 해제하고, 다른 시도가 소유한 경우(`taken`)에는 `unfreeze`를 생략합니다. 단위 시험은 해제 순서, `taken` 분기, 원래 오류 반환을 단언합니다. [submit-flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/src/model-versions/submit-flow.ts:69) · [model-versions.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/src/model-versions/model-versions.service.ts:352) · [단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/test/model-versions/submit-flow.test.ts:97)
- **통합 시험 단언 확인.** 새 시도 키로 freeze가 성공한 뒤 고정 기록에 실패해 500이 반환되는지, DB의 `frozenSeq`와 `freezeKey`가 비는지, 실제 collab이 다른 키로 freeze를 허용하는지, 새 멱등 키로 신청하면 201이 반환되는지 단언합니다. [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/test/integration/model-versions.collab.test.ts:233)
- **감사 확인.** 이어받은 고정의 DB 해제와 `확정 신청 실패 — 고정 해제` 감사 행은 같은 트랜잭션에서 커밋되므로 사양의 실패 감사 규칙과 설계 §13.5에 맞습니다. `taken` 경로에서도 실패 감사 행은 남으며, 다른 시도의 고정은 유지됩니다. [감사 코드](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/apps/api/src/model-versions/model-versions.service.ts:355) · [사양](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/docs/impl/specs/T-P2-602.md:31) · [설계 §13.5](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602/docs/arch/01-backend-architecture-v1.md:336)

`git diff --check`는 통과했습니다. 단위·통합 시험은 읽기 전용 재리뷰 범위에 따라 코드를 검토했고 실행은 생략했습니다.