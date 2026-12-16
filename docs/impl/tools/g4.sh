#!/bin/bash
# G4 병합 검사(CLAUDE.md 속도 규칙 6 ③) — main에서 build · typecheck · lint · vitest(release-bundle 제외).
# 2026-12-16 18:1x 조정자가 다시 만듦(원본이 임시 폴더에서 사라짐). 결과: $TEMP/g4.res, 로그 g4b · g4t · g4l · g4v.log
cd /d/project/DBModeler || exit 9
T="${TEMP:-/c/Users/ysh/AppData/Local/Temp}"
npm run build > "$T/g4b.log" 2>&1; b=$?
npm run typecheck > "$T/g4t.log" 2>&1; t=$?
npm run lint > "$T/g4l.log" 2>&1; l=$?
npx vitest run --exclude scripts/test/release-bundle.test.ts > "$T/g4v.log" 2>&1; v=$?
echo " build=$b tc=$t lint=$l vitest=$v" > "$T/g4.res"
cat "$T/g4.res"
