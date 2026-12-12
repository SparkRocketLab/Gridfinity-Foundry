const flushers = new Set<() => Promise<void> | void>();

export function registerLibraryFlush(
  flush: () => Promise<void> | void,
): () => void {
  flushers.add(flush);
  return () => {
    flushers.delete(flush);
  };
}

export async function flushLibraryNow(): Promise<void> {
  await Promise.all([...flushers].map((flush) => Promise.resolve(flush())));
}
