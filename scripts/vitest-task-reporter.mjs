// trace:test 전용 vitest 리포터 — 시험마다 실행 사실을 남긴다(T-P0-03 수정 2). 구현 전 뼈대(RED).
export const TASK_FILE = 'vitest-tasks.json';
export const TASK_FILE_VERSION = 1;

export function taskRecord() {
  return {};
}

export function buildTaskFile() {
  return {};
}

export function parseTaskFile() {
  return { tasks: null, problem: '구현 전' };
}

export default class NeodbTaskReporter {
  onInit() {}

  onTestRunEnd() {}
}
