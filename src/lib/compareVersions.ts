/** Négatif si a est plus ancienne que b. Une version absente est plus ancienne que toutes les autres. « 1.10.0 » > « 1.9.0 ». */
export function compareVersions(a: string | undefined, b: string | undefined): number {
  const parts = (v: string | undefined) => (v ? v.split('.').map((x) => parseInt(x, 10) || 0) : [-1]);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
