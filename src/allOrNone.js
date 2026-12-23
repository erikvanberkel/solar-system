/**
 * As Promise.all, but nothing is left behind if one of them fails: waits for the
 * others then, and frees what they made (`release()`, for those that have one) before it throws.
 */
export async function allOrNone(loads) {
  const results = await Promise.allSettled(loads);
  const failed = results.find((r) => r.status === 'rejected');
  if (!failed) return results.map((r) => r.value);
  for (const { value } of results) value?.release?.();
  throw failed.reason;
}
