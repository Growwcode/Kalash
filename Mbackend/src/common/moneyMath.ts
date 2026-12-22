/**
 * Exact integer minor-unit financial math with explicit HALF_UP rounding.
 * Matches com.kalas.hospitality.common.MoneyMath.
 */
function divHalfUpBigInt(numerator: bigint, denominator: bigint): bigint {
  const half = denominator / 2n;
  return (numerator + half) / denominator;
}

export function applyBasisPoints(baseMinor: number, basisPoints: number): number {
  const base = Math.trunc(baseMinor || 0);
  const bps = Math.trunc(basisPoints || 0);
  if (base <= 0 || bps <= 0) return 0;
  return Number(divHalfUpBigInt(BigInt(base) * BigInt(bps), 10_000n));
}

export function applyPercent(baseMinor: number, percent: number): number {
  const base = Math.trunc(baseMinor || 0);
  const pct = Math.trunc(percent || 0);
  if (base <= 0 || pct <= 0) return 0;
  return Number(divHalfUpBigInt(BigInt(base) * BigInt(pct), 100n));
}

export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function sha256Base64Url(value: string): string {
  return cryptoHash(value);
}

import crypto from 'node:crypto';
function cryptoHash(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}

export function istDateString(d: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(d);
}
