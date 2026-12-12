export type SavedIdentity = {
  id: string;
  title: string;
};

/** Same name updates the open design. A different name stores a new one. */
export function librarySaveTarget(
  saved: SavedIdentity | null,
  title: string,
  newId: string,
): SavedIdentity | null {
  const trimmed = title.trim();
  if (!trimmed) {
    return null;
  }
  if (saved && saved.title === trimmed) {
    return { id: saved.id, title: trimmed };
  }
  return { id: newId, title: trimmed };
}
