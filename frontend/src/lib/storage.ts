// Per-viewer UI preferences only (layout, filters, theme, favorites). Never tokens or secrets.
export function load<T>(key: string, fallback: T): T {
  try {
    const v = window.localStorage.getItem(`fwc.${key}`);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(`fwc.${key}`, JSON.stringify(value));
  } catch {
    /* storage unavailable: preference simply not persisted */
  }
}
