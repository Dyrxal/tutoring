type PageError = {message: string; code?: string};
type RangeQuery = (from: number, to: number) => PromiseLike<{
  data: unknown[] | null;
  error: PageError | null;
}>;

const pageSize = 500;

export async function listRows<T>(
  query: RangeQuery,
  errorMessage: (error: PageError) => string = error => error.message,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const {data, error} = await query(from, from + pageSize - 1);
    if (error) throw new Error(errorMessage(error));
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
