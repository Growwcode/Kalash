import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export interface AccessTokenClaims {
  sub: string;
  email: string;
  membershipId: string;
  branchId: string;
  iat?: number;
  exp?: number;
}

export function issueAccessToken(
  userId: string,
  email: string,
  membershipId: string | null | undefined,
  branchId: string | null | undefined
): string {
  return jwt.sign(
    {
      email,
      membershipId: membershipId ?? '',
      branchId: branchId ?? '',
    },
    env.jwtSecret,
    {
      algorithm: 'HS256',
      subject: userId,
      expiresIn: env.jwtAccessTtlSeconds,
    }
  );
}

export function parseAccessToken(token: string): AccessTokenClaims {
  const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }) as AccessTokenClaims;
  return decoded;
}
