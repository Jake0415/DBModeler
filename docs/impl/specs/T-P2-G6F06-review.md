역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F06.md, 목업 docs/ux/mockups/standardize.html · import-excel.html · assets/app.js(목업 = 사양)
작업: T-P2-G6F06 리뷰 — `git diff a3bef17f..881eac03`(커밋 87f80f92 · a4b4ebc9 · 7eace14c · 881eac03). worktree t-p2-g6f06.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **권한 · 노출**: 결재 대기 링크 · 진행 중 신청 문서 번호를 볼 수 없는 사용자에게 보이는 길, 열람 제한 · 요청 시스템 안내(REQ_SYS) 판정이 PERMS · 목업 밖인지, 403 · 404 처리.
- **경합**: 적용 순간 신청 행이 not_allowed가 되면 창 닫기 · 404 잠김 처리 · 두 번 적용 막기, 엑셀 ③ 다른 영역 참조 기본 체크를 처음 한 번 자동 저장(PUT)하는 것이 사용자 선택을 덮거나 되풀이되는 길.
- **데이터 정확성**: 가져오기 취소 목록을 ‘엔터티.속성’ 이름으로 묶어 alsoRemove를 엔터티 항목 전부로 보내는 것 — 이름에 점이 있는 경우 · 같은 이름 엔터티 · 사용자가 일부만 고르고 싶은 경우 잘못 지우는 길.
- **기본 영역**: 영역 없는 /standardize가 담당 시스템 첫 영역으로 가는 판정(볼 수 없는 영역 · 빈 목록).
- **시험**: 새 단위 시험이 결과를 직접 단언하는지, 고친 기존 시험(404 → 기본 영역 · TP2407f)이 기대를 약하게 하지 않았는지, 목업과 다른 문구(‘v1은’ — 목업 josa ‘v1는’).
- 조정자가 아는 것(지적하지 않음): BE 몫 E2E 실패(standardize-015 · 049 · 009 · 061 · 068, import-excel-056 · 070 — 다음 BE 작업) · 준비 단계 확정 신청 500 · stdEst 계약(F-436 판정 A) · import-excel-099 시험 ↔ 목업 충돌 · 타입 검사의 범위 밖 시험 고정값 오류(F-726).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 지적마다 근거 줄 · 실패 상황(접두 TPG6F06-). 보고는 60줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
