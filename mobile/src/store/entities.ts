// Normalized records, as RTK's entity adapter kept them: ids in display order
// and records by id. Updates return new objects and keep every record that
// didn't change, so converted views can be cached per record.
export type Entities<K extends string | number, T> = { ids: K[]; byId: Record<K, T> }

export const noEntities = <K extends string | number, T>(): Entities<K, T> => ({ ids: [], byId: {} as Record<K, T> })

// Inserts or replaces each item, then reorders ids by `compare` if given.
export function setMany<K extends string | number, T>(e: Entities<K, T>, items: T[], idOf: (item: T) => K, compare?: (a: T, b: T) => number): Entities<K, T> {
  if (!items.length) return e
  const byId = { ...e.byId }
  const ids = [...e.ids]
  for (const item of items) {
    const id = idOf(item)
    if (!(id in byId)) ids.push(id)
    byId[id] = item
  }
  if (compare) ids.sort((a, b) => compare(byId[a], byId[b]))
  return { ids, byId }
}

export const allOf = <K extends string | number, T>(e: Entities<K, T>) => e.ids.map((id) => e.byId[id])
