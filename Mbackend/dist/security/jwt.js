import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
export function issueAccessToken(userId, email, membershipId, branchId) {
    return jwt.sign({
        email,
        membershipId: membershipId ?? '',
        branchId: branchId ?? '',
    }, env.jwtSecret, {
        algorithm: 'HS256',
        subject: userId,
        expiresIn: env.jwtAccessTtlSeconds,
    });
}
export function parseAccessToken(token) {
    const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    return decoded;
}
//# sourceMappingURL=jwt.js.map