export const ROLES = ['SUPER_ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER', 'CUSTOMER'] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: Role[] = ['SUPER_ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER'];

export const PERMISSIONS = [
  'services:read',
  'services:write',
  'customers:read',
  'customers:write',
  'files:manage',
  'requests:read',
  'requests:write',
  'users:manage',
  'settings:manage',
  'security:manage',
  'audit:read',
  'backup:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

/** Role → permission matrix. Keep in sync with docs/architecture.md §5. */
const MATRIX: Record<Role, Permission[]> = {
  SUPER_ADMIN: ALL,
  MANAGER: [
    'services:read',
    'services:write',
    'customers:read',
    'customers:write',
    'files:manage',
    'requests:read',
    'requests:write',
    'security:manage',
    'audit:read',
  ],
  OPERATOR: ['services:read', 'customers:read', 'customers:write', 'files:manage', 'requests:read', 'requests:write'],
  VIEWER: ['services:read', 'customers:read', 'requests:read'],
  // CUSTOMER permissions are limited to own records by query filters, never by this list alone.
  CUSTOMER: ['services:read', 'customers:read', 'requests:read'],
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return MATRIX[role]?.includes(permission) ?? false;
}

export function permissionsFor(role: Role): Permission[] {
  return MATRIX[role] ?? [];
}

export function isStaff(role: Role): boolean {
  return STAFF_ROLES.includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'সুপার অ্যাডমিন',
  MANAGER: 'ম্যানেজার',
  OPERATOR: 'অপারেটর',
  VIEWER: 'ভিউয়ার',
  CUSTOMER: 'গ্রাহক',
};
