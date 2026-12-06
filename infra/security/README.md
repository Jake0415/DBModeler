# 이미지 스캔 판정 · 예외 목록 (D-019 · 인프라 03 I-04)

운영 이미지(api · postgres · web)의 grype 스캔 결과를 판정한다. 판정 함수: `scripts/scan-verdict-lib.mjs`, 명령: `npm run scan:images`.

## 판정
- **기본 모드**: 예외 목록(`scan-exceptions.yaml`) + ‘고칠 수 있는 고위험 0’. 실패 조건 —
  ① 고칠 판이 있는 High · Critical 1건 이상 ② 예외 목록 밖 Critical ③ 만료된 예외 ④ 예외에 있지만 이미 고칠 판이 생긴 항목
  (+ 예외 칸이 틀린 항목: 이유 없음 · fixState가 `wont-fix` · `not-fixed` 밖 · 만료일이 오늘 + 90일 초과).
- **엄격 모드**: 예외를 무시하고 High · Critical 0(원래 I-04 기준). 켜는 법: `NEODB_SCAN_STRICT=1 npm run scan:images`(PowerShell은 `$env:NEODB_SCAN_STRICT='1'`) 또는 `npm run scan:images -- --strict`.
- **미실행**: 스캔 결과를 받지 못함(취약점 DB · 스캐너 이미지를 받지 못함). 통과가 아니다.
- 종료 코드: 통과 0 · 실패 1 · 미실행 2. 판정 결과는 `<결과 폴더>/scan/verdict.json`.
  - 미실행에는 스캔 입력 실패가 모두 들어간다: 이미지 조회 실패 · 결과 파일 없음 · JSON 깨짐 · `matches` 배열 없음 · 선언한 대상(images.json의 refs · images) 중 결과가 빠지거나 겹침.
- 예외 항목 칸: `id` · `package` · `type`(grype 패키지 종류, 예: `deb`) · `image`(저장소 전체 이름 — 태그 · 다이제스트 제외, 예: `neodb/api`) · `reason` · `fixState` · `expires`.
  네 칸(id · package · type · image)이 모두 맞을 때만 적용된다 — 이름만 같은 다른 저장소 · 다른 종류(npm 등)에는 적용되지 않는다.

## 실행
```
node scripts/prod-images.mjs --scan            # 빌드 + SBOM + 스캔(dist/images)
npm run scan:images                            # dist/images의 스캔 결과를 판정
npm run scan:images -- --images neodb/api:<태그>,neodb/postgres:<태그>   # 빌드 없이 있는 이미지를 스캔 + 판정(dist/scan)
npm run scan:images -- --from dist/scan        # 이미 받은 스캔 결과를 다시 판정
```
작업 worktree에서는 `--db-volume neodb-<작업>-grype-db`처럼 작업 이름 볼륨을 쓰고 끝나면 `docker volume rm`으로 지운다.

## 예외 갱신 절차
1. 스캔한다(위 명령). 기본 모드가 ①로 실패하면 **예외를 늘리지 않는다** — 기반 이미지를 다시 빌드(새 판 패키지 · 다이제스트 갱신)한다.
2. 고칠 판 없는 고위험이 새로 생겼으면 후보를 만든다: `npm run scan:images -- --from <폴더> --init-exceptions`.
   고칠 판 없는(fixed 아닌) 기반 이미지(deb) High · Critical만 들어가고, 만료는 오늘 + 90일이다. deb가 아닌 패키지(npm 등)는 넣지 않고 출력에 ‘넣지 않음’으로 보인다 — 손으로 판단한다.
3. 차이를 검토한다(`git diff infra/security/scan-exceptions.yaml`). 이유 칸 기본값은 ‘기반 이미지(Debian) 패키지 · 고칠 판 없음’ — 다른 사정이면 고쳐 쓴다.
4. 판정이 통과하는지 확인하고(`npm run scan:images -- --from <폴더>`) 커밋한다. 만료(90일)가 다가오면 1부터 다시 한다 — 만료일을 손으로 미루지 않는다.

## 되돌리기
- 원래 기준으로: 엄격 모드(`NEODB_SCAN_STRICT=1`) 또는 예외 파일을 `exceptions: []`로 비운다.
