import { generateTempPassword } from './password';
import { ALL_ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, assignableRoles } from './roles';

describe('generateTempPassword', () => {
  it('is 12 characters by default and honours a custom length', () => {
    expect(generateTempPassword()).toHaveLength(12);
    expect(generateTempPassword(20)).toHaveLength(20);
  });

  it('always has an upper-case letter, a lower-case letter, a digit and a symbol', () => {
    for (let i = 0; i < 200; i++) {
      const p = generateTempPassword();
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[2-9]/);
      expect(p).toMatch(/[!@#$%&*?]/);
    }
  });

  it('avoids look-alike characters (0, O, 1, l, I) so it is easy to read out', () => {
    for (let i = 0; i < 200; i++) expect(generateTempPassword()).not.toMatch(/[0O1lI]/);
  });

  it('is different every time', () => {
    const set = new Set(Array.from({ length: 100 }, () => generateTempPassword()));
    expect(set.size).toBe(100);
  });

  it('always satisfies the API minimum of 8 characters', () => {
    expect(generateTempPassword().length).toBeGreaterThanOrEqual(8);
  });
});

describe('roles', () => {
  it('has a label and a description for every role', () => {
    for (const role of ALL_ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
      expect(ROLE_DESCRIPTIONS[role]).toBeTruthy();
    }
    expect(ROLE_LABELS.Hr).toBe('HR');
  });

  it('Admins can hand out every role; HR and everyone else cannot hand out Admin', () => {
    expect(assignableRoles('Admin')).toEqual(ALL_ROLES);
    expect(assignableRoles('Hr')).toEqual(['Developer', 'Manager', 'Owner', 'Hr']);
    expect(assignableRoles(null)).not.toContain('Admin');
  });
});
