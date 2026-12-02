// 러너 판정 — 지금 trace-test.mjs 와 같은 동작(결과 파일 유무만). T-P0-01 RED 단계.
export function runnerVerdict(runners, results) {
  const problems = Object.keys(runners).filter((k) => !results?.[k]).map((k) => `${k} 결과 파일 없음`);
  return { ok: problems.length === 0, problems };
}
export function metaRunnerProblems(_meta) { return []; }
