export interface KdfSettings {
  m: number;
  t: number;
  p: number;
  hashLength: 32;
}

/** ~64 MB, 3 passes, 1 lane: roughly 0.5-1s on a mid-range phone. */
export const DEFAULT_KDF: KdfSettings = { m: 65536, t: 3, p: 1, hashLength: 32 };
