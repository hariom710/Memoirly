/** Fixed cross-platform vector. Generated once with the Node reference provider. */
export const vector = {
  password: 'vector-password',
  salt: '0102030405060708090a0b0c0d0e0f10',
  kdf: { m: 8192, t: 1, p: 1, hashLength: 32 as const },
  dek: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
  iv: '6465666768696a6b6c6d6e6f',
  aad: '',
  plaintext: '63726f73732d706c6174666f726d20766563746f72',
  kek: '60f6dde3b53c6af0e4f8f5da68088533b5e7accebba26eed190b37cd84a95f71',
  wrappedDek: 'a7058005ce997c2cbab932359ad94eee2cf94b52c911ff1dd798c087ef8c6bdc5a1f6c598503b0c5d73c7a188f5b6036',
  contentKey: 'a4d330ac0bca36d05d30664915d923a9e95a94d800ff901ec25b075ac14ba5e0',
  ciphertext: '84ba7c59e127195c9c7e7aba702b31c36015a080b2781baaf9a962ee69f0c57bddc18003c3',
} as const;

/** Argon2id at the real server parameters (64 MB, t=3, p=1, Argon2 v0x13). */
export const argon2Kat = {
  password: 'argon2-kat-password',
  salt: '100f0e0d0c0b0a090807060504030201',
  kdf: { m: 65536, t: 3, p: 1, hashLength: 32 as const },
  expected: '316597e4a114d631c7efb7eaa856616cb6eea1f376eadc9ae966ef04cd795368',
} as const;

export function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/.{2}/g) ?? [], (pair) => Number.parseInt(pair, 16));
}

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
