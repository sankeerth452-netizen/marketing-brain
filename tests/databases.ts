// Each test worker has its own throwaway database: mb_test, mb_test_2, and so on.
export const TEST_WORKERS = 4;
export const testDbUrl = (base: string, worker: number) => (worker <= 1 ? base : base.replace(/\/mb_test(?=\?|$)/, `/mb_test_${worker}`));
