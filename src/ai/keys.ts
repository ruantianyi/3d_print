export interface StoredKey {
  id: string
  providerId: string
  label: string
  key: string
}

export function loadKeys(): StoredKey[] {
  try {
    const raw = localStorage.getItem('kws.keys.v1')
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (k): k is StoredKey =>
        typeof k === 'object' &&
        k !== null &&
        typeof (k as StoredKey).id === 'string' &&
        typeof (k as StoredKey).providerId === 'string' &&
        typeof (k as StoredKey).label === 'string' &&
        typeof (k as StoredKey).key === 'string',
    )
  } catch {
    return []
  }
}

export function saveKeys(k: StoredKey[]): void {
  localStorage.setItem('kws.keys.v1', JSON.stringify(k))
}

export function maskKey(key: string): string {
  if (!key) return 'sk-…'
  return `sk-…${key.slice(-4)}`
}
