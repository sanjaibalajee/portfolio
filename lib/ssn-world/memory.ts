/** Small things remembered between visits. Private windows may refuse storage, and that's fine. */
export function recall<T>(key: string, fallback: T, valid: (value: unknown) => value is T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`ssn-${key}`) ?? 'null')
    return valid(value) ? value : fallback
  } catch {
    return fallback
  }
}

export function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(`ssn-${key}`, JSON.stringify(value))
  } catch {}
}

export const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
export const isWords = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')
