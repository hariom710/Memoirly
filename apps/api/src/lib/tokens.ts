import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.js';
import { accessTokens, refreshTokens, tokenFamilies, usedRefreshTokens } from '../db/schema.js';
import { HttpError } from '../errors.js';

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
const newToken = (): string => randomBytes(32).toString('base64url');

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

async function storePair(familyId: string): Promise<TokenPair> {
  const accessToken = newToken();
  const refreshToken = newToken();
  await db.insert(accessTokens).values({
    tokenHash: hashToken(accessToken),
    familyId,
    expiresAt: new Date(Date.now() + ACCESS_TTL_MS),
  });
  await db.insert(refreshTokens).values({
    tokenHash: hashToken(refreshToken),
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: ACCESS_TTL_MS / 1000 };
}

export async function issueTokenPair(userId: string): Promise<TokenPair> {
  const [family] = await db.insert(tokenFamilies).values({ userId }).returning();
  if (!family) throw new Error('Could not create token family');
  return storePair(family.id);
}

export async function authenticateBearer(token: string): Promise<string | undefined> {
  const [row] = await db
    .select({
      userId: tokenFamilies.userId,
      revokedAt: tokenFamilies.revokedAt,
      expiresAt: accessTokens.expiresAt,
    })
    .from(accessTokens)
    .innerJoin(tokenFamilies, eq(accessTokens.familyId, tokenFamilies.id))
    .where(and(eq(accessTokens.tokenHash, hashToken(token)), gt(accessTokens.expiresAt, new Date())))
    .limit(1);
  if (!row || row.revokedAt) return undefined;
  return row.userId;
}

export async function revokeFamily(familyId: string): Promise<void> {
  await db
    .update(tokenFamilies)
    .set({ revokedAt: new Date() })
    .where(eq(tokenFamilies.id, familyId));
  await db.delete(accessTokens).where(eq(accessTokens.familyId, familyId));
  await db.delete(refreshTokens).where(eq(refreshTokens.familyId, familyId));
}

export async function revokeBearer(token: string): Promise<void> {
  const [row] = await db
    .select({ familyId: accessTokens.familyId })
    .from(accessTokens)
    .where(eq(accessTokens.tokenHash, hashToken(token)))
    .limit(1);
  if (row) await revokeFamily(row.familyId);
}

export async function familyIdForBearer(token: string): Promise<string | undefined> {
  const [row] = await db
    .select({ familyId: accessTokens.familyId })
    .from(accessTokens)
    .where(eq(accessTokens.tokenHash, hashToken(token)))
    .limit(1);
  return row?.familyId;
}

/** Keep the current login working; revoke every other bearer family for this user. */
export async function revokeOtherBearerFamilies(userId: string, keepFamilyId?: string): Promise<void> {
  const families = await db
    .select({ id: tokenFamilies.id })
    .from(tokenFamilies)
    .where(eq(tokenFamilies.userId, userId));
  await Promise.all(
    families
      .filter((family) => family.id !== keepFamilyId)
      .map((family) => revokeFamily(family.id)),
  );
}

export async function rotateRefreshToken(refreshToken: string): Promise<TokenPair> {
  const presented = hashToken(refreshToken);
  const [used] = await db
    .select({ familyId: usedRefreshTokens.familyId })
    .from(usedRefreshTokens)
    .where(eq(usedRefreshTokens.tokenHash, presented))
    .limit(1);
  if (used) {
    await revokeFamily(used.familyId);
    throw new HttpError(401, 'Refresh token reuse detected — session revoked');
  }

  const [row] = await db
    .select()
    .from(refreshTokens)
    .where(and(eq(refreshTokens.tokenHash, presented), gt(refreshTokens.expiresAt, new Date())))
    .limit(1);
  if (!row) throw new HttpError(401, 'Invalid refresh token');

  const [family] = await db
    .select()
    .from(tokenFamilies)
    .where(eq(tokenFamilies.id, row.familyId))
    .limit(1);
  if (!family || family.revokedAt) throw new HttpError(401, 'Invalid refresh token');

  await db.insert(usedRefreshTokens).values({ tokenHash: presented, familyId: row.familyId });
  await db.delete(refreshTokens).where(eq(refreshTokens.tokenHash, presented));
  await db.delete(accessTokens).where(eq(accessTokens.familyId, row.familyId));
  return storePair(row.familyId);
}
