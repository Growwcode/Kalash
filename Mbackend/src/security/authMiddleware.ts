import type { Request, Response, NextFunction } from 'express';
import { col, COLLECTIONS } from '../config/db.js';
import { parseAccessToken } from './jwt.js';
import { defaultPermissionsForRole, ROLES, type TenantPrincipal } from './permissions.js';

export async function resolvePrincipal(
  userId: string,
  membershipId?: string | null,
  claimBranchId?: string | null,
  requestedTenantId?: string | null,
  requestedBranchId?: string | null
): Promise<TenantPrincipal | null> {
  const user = await col(COLLECTIONS.users).findOne({ _id: userId });
  if (!user || user.status !== 'ACTIVE') return null;

  const memberships = await col(COLLECTIONS.memberships)
    .find({ userId: user._id, status: 'ACTIVE' })
    .toArray();
  if (memberships.length === 0) return null;

  let selected: any = null;
  if (requestedTenantId && requestedTenantId.trim()) {
    selected = memberships.find((m) => m.tenantId === requestedTenantId.trim()) ?? null;
    if (!selected) return null; // Prevent cross-tenant spoofing
  } else if (membershipId && membershipId.trim()) {
    selected = memberships.find((m) => m._id === membershipId.trim()) ?? memberships[0];
  } else {
    selected = memberships[0];
  }

  let allowedBranches: string[] = Array.isArray(selected.branchIds) ? [...selected.branchIds] : [];
  if (allowedBranches.length === 0 && selected.tenantId) {
    const branches = await col(COLLECTIONS.branches)
      .find({ tenantId: selected.tenantId }, { projection: { _id: 1 } })
      .toArray();
    allowedBranches = branches.map((b) => String(b._id));
  }

  let activeBranchId: string | null = selected.defaultBranchId || null;
  if (claimBranchId && claimBranchId.trim() && allowedBranches.includes(claimBranchId.trim())) {
    activeBranchId = claimBranchId.trim();
  }
  if (requestedBranchId && requestedBranchId.trim()) {
    const rb = requestedBranchId.trim();
    if (!allowedBranches.includes(rb) && selected.role !== ROLES.HOTEL_ADMIN) {
      return null; // User not authorized for requested branch
    }
    if (selected.tenantId) {
      const exists = await col(COLLECTIONS.branches).findOne({ _id: rb, tenantId: selected.tenantId });
      if (!exists) return null; // Branch does not belong to active tenant
    }
    activeBranchId = rb;
  }
  if ((!activeBranchId || !activeBranchId.trim()) && allowedBranches.length > 0) {
    activeBranchId = allowedBranches[0];
  }

  const permissions =
    Array.isArray(selected.permissions) && selected.permissions.length > 0
      ? selected.permissions
      : defaultPermissionsForRole(selected.role);

  return {
    userId: String(user._id),
    email: String(user.emailNormalized),
    fullName: String(user.fullName || ''),
    platformUser: Boolean(user.platformUser),
    membershipId: String(selected._id),
    tenantId: selected.tenantId || null,
    branchId: activeBranchId,
    allowedBranchIds: allowedBranches,
    role: String(selected.role),
    permissions,
  };
}

export async function authMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.header('Authorization');
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    try {
      const claims = parseAccessToken(token);
      const principal = await resolvePrincipal(
        claims.sub,
        claims.membershipId,
        claims.branchId,
        req.header('X-Tenant-Id'),
        req.header('X-Branch-Id')
      );
      if (principal) {
        (req as any).principal = principal;
      }
    } catch {
      (req as any).principal = undefined;
    }
  }
  next();
}
