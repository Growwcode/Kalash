import type { Request } from 'express';
import { col, COLLECTIONS } from '../config/db.js';
import { ApiException } from '../common/errors.js';
import {
  principalCanAccessBranch,
  principalHasPermission,
  type TenantPrincipal,
} from './permissions.js';

export function currentPrincipal(req: Request): TenantPrincipal {
  const p = (req as any).principal as TenantPrincipal | undefined;
  if (!p) {
    throw ApiException.unauthorized('UNAUTHORIZED', 'Valid authentication token required.');
  }
  return p;
}

export function optionalPrincipal(req: Request): TenantPrincipal | null {
  return ((req as any).principal as TenantPrincipal | undefined) ?? null;
}

export function requirePlatformPermission(req: Request, permission: string): TenantPrincipal {
  const p = currentPrincipal(req);
  if (!p.platformUser) {
    throw ApiException.forbidden('PLATFORM_ACCESS_REQUIRED', 'Platform administrator privileges are required.');
  }
  if (!principalHasPermission(p, permission)) {
    throw ApiException.forbidden('PERMISSION_DENIED', `Missing permission: ${permission}`);
  }
  return p;
}

export async function ensureTenantActive(tenantId: string): Promise<void> {
  const tenant = await col(COLLECTIONS.tenants).findOne({ _id: tenantId });
  if (!tenant) {
    throw ApiException.notFound('TENANT_NOT_FOUND', 'Tenant not found.');
  }
  if (tenant.status === 'SUSPENDED' || tenant.status === 'CLOSED') {
    throw ApiException.forbidden(
      'TENANT_SUSPENDED',
      `Tenant account is currently ${String(tenant.status).toLowerCase()}.`
    );
  }
}

export async function requireAnyTenantPermission(
  req: Request,
  ...permissions: string[]
): Promise<TenantPrincipal> {
  const p = currentPrincipal(req);
  if (!p.tenantId || !p.tenantId.trim()) {
    throw ApiException.forbidden('TENANT_CONTEXT_REQUIRED', 'A tenant membership is required.');
  }
  const matched = permissions.some((perm) => principalHasPermission(p, perm));
  if (!matched) {
    throw ApiException.forbidden('PERMISSION_DENIED', 'Missing required permission.');
  }
  await ensureTenantActive(p.tenantId);
  return p;
}

export async function requireTenantPermission(req: Request, permission: string): Promise<TenantPrincipal> {
  return requireAnyTenantPermission(req, permission);
}

export function resolveBranchId(p: TenantPrincipal, requestedBranchId?: string | null): string {
  const branchId = requestedBranchId && requestedBranchId.trim() ? requestedBranchId.trim() : p.branchId;
  if (!branchId || !branchId.trim()) {
    throw ApiException.badRequest('BRANCH_REQUIRED', 'Branch context is required.');
  }
  if (!principalCanAccessBranch(p, branchId)) {
    throw ApiException.forbidden('BRANCH_ACCESS_DENIED', `User is not authorized for branch ${branchId}`);
  }
  return branchId;
}

export async function requireBranchPermission(
  req: Request,
  permission: string,
  branchId?: string | null
): Promise<TenantPrincipal> {
  const p = await requireTenantPermission(req, permission);
  resolveBranchId(p, branchId);
  return p;
}
