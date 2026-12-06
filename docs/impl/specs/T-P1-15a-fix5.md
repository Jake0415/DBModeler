역할: contract (infra)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, docs/impl/specs/T-P1-15a-fix4.md(위협 모델 · 신뢰 경계 방침), 재리뷰 4 원문 D:/project/r15arr4.txt(282행부터)
작업: T-P1-15a 수정 5(마지막 회차) — 재리뷰 4 치명 TP115A-07 잔여 · 11 · 12, 높음 04 잔여, 중간 09 잔여
난이도: L3
모델 · effort: claude-opus-5-5 · high   회차: 수정 5
이어받기: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 직전 SHA 346554d. Docker는 이 작업 이름이 붙은 자원만, 끝나면 지운다. 공용 이미지 태그 덮어쓰기 금지.
추적 ID: T-P1-15(I-08) · I-05 · TP115A-04 · 07 · 09 · 11 · 12

## 조정자 원인 점검(수정 4 뒤)
수정 4의 신뢰 경계 방침은 맞다. 남은 지적은 모두 **신뢰 경계를 적용하지 않은 경로**(TMPDIR/STAGE · --pubkey · 기존 releases · neodb.env · 없는 중간 경로)다. 지적을 하나씩 막지 말고 **설치가 읽거나 쓰는 모든 경로의 목록(인벤토리)을 만들고, 목록의 모든 항목을 같은 함수로 검사**해 이번에 닫는다. 이번이 마지막 회차다 — 이 뒤에는 조정자가 결정한다(D-xxx).

## 할 일
1. **경로 인벤토리**(infra/release/INSTALL.md §3에 표로): 설치가 읽거나 쓰거나 실행하는 경로 전부 — 묶음 원본 · TMPDIR와 STAGE · .incoming · NEODB_HOME · releases/ · releases/<판> · current 링크 · neodb.env · 비밀 폴더 · TLS 원본 · TLS 대상 · --pubkey · compose 파일 · 그 밖에 코드에서 찾은 것. 항목마다 ‘검사 시점 · 생성 방법 · 거부 조건’.
2. **한 함수로 검사**(TP115A-07 · 11 · 12): 인벤토리 모든 항목에 check_trust를 적용(기존 releases · neodb.env 포함, 비어 있어도). TMPDIR은 실제 경로와 조상을 검사(root 소유 sticky /tmp 아래 root 소유 작업 폴더는 허용). --pubkey는 신뢰 경계 통과 뒤 그 경로를 openssl에 넘긴다.
3. **없는 경로 만들기**: `mkdir -p` 금지. 검증된 부모 아래에서 한 칸씩 `mkdir`(umask 077) → 바로 check_trust → 다음 칸.
4. **readlink 끝 줄바꿈**: 명령 치환에 표지 글자를 붙였다 떼는 방식(`x=$(readlink -f -- "$p"; printf x); x=${x%x}; x=${x%?}` 꼴 — 실제 경로 끝 줄바꿈 보존) 또는 줄바꿈이 든 경로는 거부. 둘 중 하나로 일관되게.
5. **TP115A-04 잔여**: (가) 게시는 같은 파일시스템 안 이름 바꾸기만 — .incoming을 releases와 같은 부모(NEODB_HOME) 아래에 두고, `stat -c %d`로 장치가 다르면 게시 전에 거부(종료 1, 아무것도 안 바꿈). (나) 임시 폴더 생성과 장치:inode 기록 사이 신호: 그 구간은 trap에서 플래그만 세우고 기록이 끝난 뒤 처리(지연 처리).
6. **TP115A-09 잔여**: 원본을 한 번 열고(`exec 3<>` — FIFO에서도 막히지 않음) 그 fd의 종류를 확인(`stat -L -c %F /proc/self/fd/3` 또는 `[ -f /dev/fd/3 ]` — busybox 동작 확인)한 뒤 같은 fd에서 `head -c`로 복사. 일반 파일이 아니면 종료 1.
7. TDD: 지적마다 RED → GREEN(release-bundle.test.ts), 망 분리 확인(dind · busybox · root)에 새 항목: TMPDIR 비root 쓰기 가능 → 거부 · pubkey 비root 소유 → 거부 · 기존 releases 비root 소유 → 거부 · neodb.env 비root 소유 → 거부 · 다른 장치 releases → 거부 · 쓰는 쪽 없는 FIFO 원본 → 막힘 없이 거부 · 정상 설치(/opt · /etc 꼴 기본 경로) 통과.
8. 검증: typecheck · eslint · bash/dash -n · vitest · 망 분리 확인 · trace:test → test:record(수정5).
보고: 커밋 · 인벤토리 표 요약(항목 수) · RED/GREEN · 망 분리 수치 · G1. 남는 위협(있으면)은 숨기지 말고 따로 적는다.
후속(고치지 않음): TP115A-10(F-240).
