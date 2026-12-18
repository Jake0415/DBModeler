# T-P6-404b 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, b8bf5cb8..7c188d14)

치명 0 · 높음 0 · 중간 2 · 낮음 0

**[TP6404b-01] 중간 · [erdPrint.ts 148행](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/print-erd/erdPrint.ts:148)**

새 문구가 안내하는 대로 산출물 화면에서 엔터티 선택 범위를 줄여도, 같은 사본의 모델 본문은 줄어들지 않습니다. API는 전체 모델을 직렬화해 크기 상한을 검사하고, 엔터티 선택은 브라우저가 응답을 받은 뒤 적용합니다. 크기 초과 전용 문구는 유지하되, 현재 화면에서 효과가 없는 재시도 안내를 빼고 문구 시험도 맞추세요. [렌더 입력 구성](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/outputs/exports.service.ts:419) · [인쇄 화면의 엔터티 필터](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/print-erd/erdPrint.ts:89)

**[TP6404b-02] 중간 · [importOnce.ts 38행](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/standardize/importOnce.ts:38)**

소비 기록이 30일 뒤 판정에서 빠지면, 가져오기 기록과 영역·버전이 그대로인 링크는 요약을 다시 표시할 수 있습니다. 지시서는 30일을 보관 기간의 예로 들지만, 서버의 요약 조회에는 만료 조건이 없어 목업의 F-017 한 번 표시와 어긋납니다. 요약을 다시 받을 수 있는 기간을 소비 기록 보관 기간과 맞추거나, 30일 이후 재표시를 허용하는 정책을 명시하고 경계 시험을 추가하세요. [작업 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-404b.md:12) · [F-017 목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/docs/ux/mockups/standardize.html:113) · [서버 요약 조회](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/std-align/std-align.service.ts:235)

- **F-1774** 기간 내 개수 제한을 없앴고, 기존 배열은 읽을 수 있으며 다음 기록 저장 때 새 형식으로 옮깁니다. 저장소 한도에 도달하면 기존 기록을 유지하고 새 요약 표시를 생략하는 경로가 있으며, 저장 실패 단위 시험에서 이를 확인합니다.
- **F-1775** 조회·소비 판정·기록이 모두 `normImportId`를 사용합니다. 소문자 변환은 API의 UUID 정규화와 일치합니다.
- **F-1785** 통합 시험은 상한 인자만 256 KiB로 낮추고 실제 라우트·서비스·크기 판정을 거칩니다. 상한 아래 `200`, 초과 시 `500 response_too_large`, 같은 토큰의 `409 consumed`, DB의 `nonce: null`, 새 토큰의 재초과를 각각 단언합니다.

`7c188d14`의 변경 범위는 `apps/web` 6개 파일과 API 통합 시험 1개 파일입니다. 리뷰는 정적으로 수행했으며 시험은 실행하지 않았습니다. 작업자 보고에 기재된 t-p6-402 배정 DB 삭제는 리뷰에서 독립 확인하지 않았습니다.
### 조정자 판정(2026-12-18)
- 치명 · 높음 0 → **통과, main 병합**. TP6404b-01(중간 — 크기 초과 문구의 '엔터티 범위 줄이기' 안내가 서버 전체 직렬화라 효과 없음) → F-1867. 02(중간 — 소비 기록 30일 뒤 요약 재표시 가능, 서버 요약 조회는 만료 없음) → F-1868.
- G1: typecheck 통과 · lint 0 · vitest apps/web 5982 통과 · 통합 1 파일 2 통과 · E2E BH-standardize-006 1 통과 · 커버리지 importOnce 95.9% · erdPrint 97.3% · StandardizePage 84.6%.
- 자진 보고: E2E 첫 두 번은 TEMPLATE 스냅샷 준비 문제로 실패 → worktree-env -Reset -Seed -TestAccounts + e2e:db:reset --snapshot 뒤 통과(자기 worktree DB만) — 환경 문제, 회차로 세지 않음.
