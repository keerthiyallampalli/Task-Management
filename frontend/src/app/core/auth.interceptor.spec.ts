import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';

const USER = { id: 2, email: 'a@b.c', username: 'asha', fullName: 'Asha Rao', role: 'Developer', mustChangePassword: false };

function setup(loggedIn: boolean) {
  localStorage.clear();
  if (loggedIn) {
    localStorage.setItem('taskflow_token', 'abc.def.ghi');
    localStorage.setItem('taskflow_user', JSON.stringify(USER));
  }
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])],
  });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), auth: TestBed.inject(AuthService), navigate };
}

describe('authInterceptor', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('adds the Bearer token when logged in', () => {
    const { http, ctrl } = setup(true);
    http.get('/api/issues').subscribe();
    expect(ctrl.expectOne('/api/issues').request.headers.get('Authorization')).toBe('Bearer abc.def.ghi');
  });

  it('sends no Authorization header when logged out', () => {
    const { http, ctrl } = setup(false);
    http.get('/api/issues').subscribe();
    expect(ctrl.expectOne('/api/issues').request.headers.has('Authorization')).toBe(false);
  });

  it('signs the user out on a 401 from a protected call', () => {
    const { http, ctrl, auth } = setup(true);
    http.get('/api/issues').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/issues').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('taskflow_token')).toBeNull();
  });

  it('sends the user to /change-password when the API says a temporary password must be changed (e.g. HR reset it)', () => {
    const { http, ctrl, auth, navigate } = setup(true);
    http.get('/api/issues').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/issues').flush({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'You must change your temporary password first.' }, { status: 403, statusText: 'Forbidden' });

    expect(auth.mustChangePassword()).toBe(true);
    expect(auth.isLoggedIn()).toBe(true); // still signed in, just locked to the change-password page
    expect(navigate).toHaveBeenCalledWith('/change-password');
  });

  it('a normal 403 (no permission) does not trigger the password redirect', () => {
    const { http, ctrl, auth, navigate } = setup(true);
    http.get('/api/projects').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/projects').flush(null, { status: 403, statusText: 'Forbidden' });

    expect(auth.mustChangePassword()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not sign out on a 401 from the login call itself', () => {
    const { http, ctrl, auth } = setup(true);
    http.post('/api/auth/login', {}).subscribe({ error: () => undefined });
    ctrl.expectOne('/api/auth/login').flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(auth.isLoggedIn()).toBe(true);
  });

  it.each([400, 403, 404, 500])('keeps the session on a %i error and passes the error through', (status) => {
    const { http, ctrl, auth } = setup(true);
    let received = 0;
    http.get('/api/x').subscribe({ error: (e) => (received = e.status) });
    ctrl.expectOne('/api/x').flush(null, { status, statusText: 'Err' });

    expect(received).toBe(status);
    expect(auth.isLoggedIn()).toBe(true);
  });
});
