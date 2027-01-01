/**
 * Exact integer minor-unit financial math with explicit HALF_UP rounding.
 * Matches com.kalas.hospitality.common.MoneyMath.
 */
function divHalfUpBigInt(numerator, denominator) {
    const half = denominator / 2n;
    return (numerator + half) / denominator;
}
export function applyBasisPoints(baseMinor, basisPoints) {
    const base = Math.trunc(baseMinor || 0);
    const bps = Math.trunc(basisPoints || 0);
    if (base <= 0 || bps <= 0)
        return 0;
    return Number(divHalfUpBigInt(BigInt(base) * BigInt(bps), 10000n));
}
export function applyPercent(baseMinor, percent) {
    const base = Math.trunc(baseMinor || 0);
    const pct = Math.trunc(percent || 0);
    if (base <= 0 || pct <= 0)
        return 0;
    return Number(divHalfUpBigInt(BigInt(base) * BigInt(pct), 100n));
}
export function roundHalfUp(value) {
    return Math.floor(value + 0.5);
}
export function newId() {
    return crypto.randomUUID();
}
export function nowIso() {
    return new Date().toISOString();
}
export function sha256Base64Url(value) {
    return cryptoHash(value);
}
import crypto from 'node:crypto';
function cryptoHash(value) {
    return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}
export function istDateString(d = new Date()) {
    const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    return fmt.format(d);
}
//# sourceMappingURL=moneyMath.js.map