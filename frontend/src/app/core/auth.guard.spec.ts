import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { authGuard, guestGuard } from './auth.guard';

function run(guard: typeof authGuard): boolean | UrlTree {
  return TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)) as boolean | UrlTree;
}

function setup(loggedIn: boolean): void {
  localStorage.clear();
  if (loggedIn) {
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ id: 1, email: 'a@b.c', username: 'a', fullName: 'A B', role: 'Member' }));
  }
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
}

describe('route guards', () => {
  it('authGuard lets a signed-in user through', () => {
    setup(true);
    expect(run(authGuard)).toBe(true);
  });

  it('authGuard redirects a signed-out user to /login', () => {
    setup(false);
    const result = run(authGuard);
    expect(result instanceof UrlTree).toBe(true);
    expect(String(result)).toBe('/login');
  });

  it('guestGuard lets a signed-out user see login/register', () => {
    setup(false);
    expect(run(guestGuard)).toBe(true);
  });

  it('guestGuard sends a signed-in user to the app root', () => {
    setup(true);
    const result = run(guestGuard);
    expect(result instanceof UrlTree).toBe(true);
    expect(String(result)).toBe('/');
  });
});
