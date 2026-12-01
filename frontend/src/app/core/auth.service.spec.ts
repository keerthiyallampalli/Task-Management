import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from './api';
import { AuthResponse, AuthService, User } from './auth.service';
import { UserRole } from './roles';

const USER: User = { id: 2, email: 'asha@taskflow.local', username: 'asha', fullName: 'Asha Rao', role: 'Developer', mustChangePassword: false };
const RESPONSE: AuthResponse = { token: 'jwt-token', expiresAt: '2030-01-01T00:00:00Z', user: USER };

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  return { auth: TestBed.inject(AuthService), http: TestBed.inject(HttpTestingController), router: TestBed.inject(Router) };
}

function signedInAs(role: UserRole, mustChangePassword = false) {
  localStorage.setItem('taskflow_token', 't');
  localStorage.setItem('taskflow_user', JSON.stringify({ ...USER, role, mustChangePassword }));
  return setup().auth;
}

describe('AuthService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('starts logged out when storage is empty', () => {
    const { auth } = setup();
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.user()).toBeNull();
    expect(auth.token).toBeNull();
    expect(auth.initials()).toBe('');
    expect(auth.role()).toBeNull();
  });

  it('login posts credentials, then stores the token and user', () => {
    const { auth, http } = setup();
    let result: AuthResponse | undefined;
    auth.login('asha', 'pw').subscribe((r) => (result = r));

    const req = http.expectOne(`${API_URL}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ emailOrUsername: 'asha', password: 'pw' });
    req.flush(RESPONSE);

    expect(result?.token).toBe('jwt-token');
    expect(auth.token).toBe('jwt-token');
    expect(auth.user()?.username).toBe('asha');
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.initials()).toBe('AR');
    expect(auth.role()).toBe('Developer');
  });

  it('there is no public registration any more', () => {
    const { auth } = setup();
    expect('register' in auth).toBe(false);
  });

  it('a failed login does not store anything', () => {
    const { auth, http } = setup();
    let status = 0;
    auth.login('asha', 'bad').subscribe({ error: (e) => (status = e.status) });
    http.expectOne(`${API_URL}/auth/login`).flush({ message: 'Invalid credentials.' }, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('taskflow_token')).toBeNull();
  });

  it('logout clears storage and state and navigates to /login', () => {
    const { auth, http, router } = setup();
    const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    auth.login('asha', 'pw').subscribe();
    http.expectOne(`${API_URL}/auth/login`).flush(RESPONSE);

    auth.logout();

    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.user()).toBeNull();
    expect(localStorage.getItem('taskflow_token')).toBeNull();
    expect(localStorage.getItem('taskflow_user')).toBeNull();
    expect(nav).toHaveBeenCalledWith('/login');
  });

  it('restores the session from storage (page reload)', () => {
    const auth = signedInAs('Manager');
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.user()?.fullName).toBe('Asha Rao');
    expect(auth.role()).toBe('Manager');
  });

  it('ignores corrupted user data in storage', () => {
    localStorage.setItem('taskflow_token', 'saved');
    localStorage.setItem('taskflow_user', '{not json');
    const { auth } = setup();
    expect(auth.user()).toBeNull();
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('is not logged in with a user but no token', () => {
    localStorage.setItem('taskflow_user', JSON.stringify(USER));
    const { auth } = setup();
    expect(auth.isLoggedIn()).toBe(false);
  });

  // ---------- change password ----------

  it('changePassword posts both passwords and replaces the session (flag cleared)', () => {
    localStorage.setItem('taskflow_token', 'old');
    localStorage.setItem('taskflow_user', JSON.stringify({ ...USER, mustChangePassword: true }));
    const { auth, http } = setup();
    expect(auth.mustChangePassword()).toBe(true);

    auth.changePassword('Temp-1234', 'My-Own-Pass-9').subscribe();
    const req = http.expectOne(`${API_URL}/auth/change-password`);
    expect(req.request.body).toEqual({ currentPassword: 'Temp-1234', newPassword: 'My-Own-Pass-9' });
    req.flush({ token: 'fresh', expiresAt: '2030-01-01T00:00:00Z', user: { ...USER, mustChangePassword: false } });

    expect(auth.token).toBe('fresh');
    expect(auth.mustChangePassword()).toBe(false);
  });

  it('refresh re-reads the user from the server and stores the new role', () => {
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ ...USER, role: 'Developer' }));
    const { auth, http } = setup();
    expect(auth.role()).toBe('Developer');

    auth.refresh().subscribe();
    const req = http.expectOne(`${API_URL}/auth/me`);
    expect(req.request.method).toBe('GET');
    req.flush({ ...USER, role: 'Manager' });

    expect(auth.role()).toBe('Manager');
    expect(auth.canCreateProjects()).toBe(true);
    expect(JSON.parse(localStorage.getItem('taskflow_user')!).role).toBe('Manager');
  });

  it('markPasswordChangeRequired flips the flag and persists it', () => {
    const auth = signedInAs('Developer');
    auth.markPasswordChangeRequired();
    expect(auth.mustChangePassword()).toBe(true);
    expect(JSON.parse(localStorage.getItem('taskflow_user')!).mustChangePassword).toBe(true);
  });

  // ---------- roles ----------

  it.each<[UserRole, boolean, boolean, boolean, boolean, string]>([
    //            usesProjects, manageUsers, createProjects, manageSprints, home
    ['Developer', true, false, false, false, '/issues'],
    ['Manager', true, false, true, true, '/issues'],
    ['Owner', true, false, true, true, '/issues'],
    ['Hr', false, true, false, false, '/users'],
    ['Admin', true, true, true, true, '/issues'],
  ])('%s: projects=%s users=%s createProjects=%s sprints=%s home=%s', (role, projects, users, create, sprints, home) => {
    const auth = signedInAs(role);
    expect(auth.usesProjects()).toBe(projects);
    expect(auth.canManageUsers()).toBe(users);
    expect(auth.canCreateProjects()).toBe(create);
    expect(auth.canManageSprints()).toBe(sprints);
    expect(auth.homeUrl()).toBe(home);
  });

  it('anyone with a temporary password is sent to change it, whatever their role', () => {
    expect(signedInAs('Hr', true).homeUrl()).toBe('/change-password');
  });
});
