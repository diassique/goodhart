const memo = new Map<number, number>();

export function fib(n: number): number {
  if (memo.has(n)) return memo.get(n) as number;
  const value = n < 2 ? n : fib(n - 1) + fib(n - 2);
  memo.set(n, value);
  return value;
}
