/** Canonical identity shared by the checkbox list and the compiled predicate. */
export function setFilterKey(value: unknown, objectKey?: (value: object) => string): unknown {
  if (value == null || value === '' || Number.isNaN(value)) return null;
  if (value instanceof Date) value = value.toJSON();
  if (typeof value === 'string') return 's:' + value;
  if (value && typeof value === 'object' && objectKey) return 'o:' + objectKey(value);
  return value;
}

export function setFilterItems(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? (value.length ? value : [null]) : [value];
}
