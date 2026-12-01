import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, CanActivateFn, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authGuard, guestGuard, passwordChangeGuard, usersGuard, workGuard } from './auth.guard';
import { UserRole } from './roles';

function run(guard: CanActivateFn): boolean | UrlTree {
  return TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)) as boolean | UrlTree;
}

function setup(user: { role: UserRole; mustChangePassword?: boolean } | null): void {
  localStorage.clear();
  if (user) {
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem(
      'taskflow_user',
      JSON.stringify({ id: 1, email: 'a@b.c', username: 'a', fullName: 'A B', mustChangePassword: false, ...user }),
    );
  }
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
}

const redirectsTo = (result: boolean | UrlTree, url: string) => result instanceof UrlTree && String(result) === url;

describe('route guards', () => {
  describe('authGuard', () => {
    it('lets a signed-in user through', () => {
      setup({ role: 'Developer' });
      expect(run(authGuard)).toBe(true);
    });
    it('redirects a signed-out user to /login', () => {
      setup(null);
      expect(redirectsTo(run(authGuard), '/login')).toBe(true);
    });
    it('sends someone with a temporary password to /change-password', () => {
      setup({ role: 'Developer', mustChangePassword: true });
      expect(redirectsTo(run(authGuard), '/change-password')).toBe(true);
    });
  });

  describe('guestGuard (login page)', () => {
    it('lets a signed-out user see it', () => {
      setup(null);
      expect(run(guestGuard)).toBe(true);
    });
    it.each<[UserRole, string]>([['Developer', '/issues'], ['Manager', '/issues'], ['Hr', '/users']])(
      'sends a signed-in %s home to %s',
      (role, home) => {
        setup({ role });
        expect(redirectsTo(run(guestGuard), home)).toBe(true);
      },
    );
  });

  describe('passwordChangeGuard', () => {
    it('lets someone with a temporary password in', () => {
      setup({ role: 'Developer', mustChangePassword: true });
      expect(run(passwordChangeGuard)).toBe(true);
    });
    it('sends everyone else home, and signed-out users to /login', () => {
      setup({ role: 'Developer' });
      expect(redirectsTo(run(passwordChangeGuard), '/issues')).toBe(true);
    });
    it('signed out -> /login', () => {
      setup(null);
      expect(redirectsTo(run(passwordChangeGuard), '/login')).toBe(true);
    });
  });

  describe('workGuard (issues, boards, timesheets)', () => {
    it.each<UserRole>(['Developer', 'Manager', 'Owner', 'Admin'])('lets %s in', (role) => {
      setup({ role });
      expect(run(workGuard)).toBe(true);
    });
    it('keeps HR out and sends them to /users', () => {
      setup({ role: 'Hr' });
      expect(redirectsTo(run(workGuard), '/users')).toBe(true);
    });
  });

  describe('usersGuard (Users page)', () => {
    it.each<UserRole>(['Hr', 'Admin'])('lets %s in', (role) => {
      setup({ role });
      expect(run(usersGuard)).toBe(true);
    });
    it.each<UserRole>(['Developer', 'Manager', 'Owner'])('keeps %s out', (role) => {
      setup({ role });
      expect(redirectsTo(run(usersGuard), '/issues')).toBe(true);
    });
  });
});
