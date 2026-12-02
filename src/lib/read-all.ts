/** Fetch every RLS-authorized row, in a stable order; never turn errors into zero. */
export async function readAll<T>(makeQuery: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }> & {
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
}): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await makeQuery().range(offset, offset + 999);
    if (error) throw new Error(`डेटा नहीं पढ़ा जा सका: ${error.message}`);
    if (!data) throw new Error("डेटा नहीं मिला; दोबारा कोशिश करें।");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}