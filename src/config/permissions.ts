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

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlyArray<Permission>> = {
  patient: [
    'patient:view_own',
    'appointment:book',
    'prescription:read',
    'billing:read',
  ],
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

export function can(role: UserRole | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_HOME_ROUTE: Record<UserRole, string> = {
  patient: '/patient',
  doctor: '/doctor',
  pharmacy: '/pharmacy',
  admin: '/admin',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  patient: 'Patient',
  doctor: 'Doctor',
  pharmacy: 'Pharmacy',
  admin: 'Admin',
};
