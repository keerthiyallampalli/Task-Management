export type UserRole = 'Developer' | 'Manager' | 'Owner' | 'Hr' | 'Admin';

export const ALL_ROLES: UserRole[] = ['Developer', 'Manager', 'Owner', 'Hr', 'Admin'];

export const ROLE_LABELS: Record<UserRole, string> = {
  Developer: 'Developer',
  Manager: 'Manager',
  Owner: 'Owner',
  Hr: 'HR',
  Admin: 'Admin',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  Developer: 'Works on issues in the projects they belong to.',
  Manager: 'Developer rights, plus creates projects and runs sprints.',
  Owner: 'Manager rights, plus sees and manages every project.',
  Hr: 'Manages user accounts only. No access to project data.',
  Admin: 'Everything, including creating Admins.',
};

/** Roles HR may hand out (HR cannot create Admins); Admins may hand out every role. */
export function assignableRoles(actor: UserRole | null): UserRole[] {
  return actor === 'Admin' ? ALL_ROLES : ALL_ROLES.filter((r) => r !== 'Admin');
}
