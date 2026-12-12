export const RECENT_DESIGN_LIMIT = 10;

export function recentDesigns<T>(
  projects: readonly T[],
  limit = RECENT_DESIGN_LIMIT,
): T[] {
  return projects.slice(0, limit);
}

export function designsForProduct<T extends { product: string }>(
  projects: readonly T[],
  product: string,
): T[] {
  return projects.filter((project) => project.product === product);
}
