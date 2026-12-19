export type UserRole = 'patient' | 'doctor' | 'pharmacy' | 'admin';

export type Permission =
  | 'patient:view_own'
  | 'appointment:book'
  | 'appointment:view_all'
  | 'encounter:read'
  | 'encounter:transition'
  | 'encounter:create_walkin'
  | 'consultation:write'
  | 'prescription:sign'
  | 'prescription:read'
  | 'pharmacy:dispense'
  | 'inventory:read'
  | 'inventory:write'
  | 'billing:read'
  | 'billing:collect'
  | 'billing:void'
  | 'staff:manage'
  | 'reports:read'
  | 'audit:read'
  | 'settings:manage';

/**
 * Mirrors frontend src/config/permissions.ts 1:1.
 * Enforced on the server — never trust client-side role checks alone.
 */
export const ROLE_PERMISSIONS: Record<UserRole, ReadonlyArray<Permission>> = {
  patient: ['patient:view_own', 'appointment:book', 'prescription:read', 'billing:read'],
  doctor: [
    'appointment:view_all',
    'encounter:read',
    'encounter:transition',
    'encounter:create_walkin',
    'consultation:write',
    'prescription:sign',
    'prescription:read',
    'inventory:read',
    'billing:read',
  ],
  pharmacy: [
    'encounter:read',
    'encounter:transition',
    'prescription:read',
    'pharmacy:dispense',
    'inventory:read',
    'inventory:write',
    'billing:read',
    'billing:collect',
  ],
  admin: [
    'patient:view_own',
    'appointment:book',
    'appointment:view_all',
    'encounter:read',
    'encounter:transition',
    'encounter:create_walkin',
    'prescription:read',
    'inventory:read',
    'inventory:write',
    'billing:read',
    'billing:collect',
    'billing:void',
    'staff:manage',
    'reports:read',
    'audit:read',
    'settings:manage',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
