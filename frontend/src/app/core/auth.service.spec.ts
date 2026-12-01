import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from './api';
import { AuthResponse, AuthService } from './auth.service';

const RESPONSE: AuthResponse = {
  token: 'jwt-token',
  expiresAt: '2030-01-01T00:00:00Z',
  user: { id: 2, email: 'asha@taskflow.local', username: 'asha', fullName: 'Asha Rao', role: 'Member' },
};

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  return { auth: TestBed.inject(AuthService), http: TestBed.inject(HttpTestingController), router: TestBed.inject(Router) };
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
  });

  it('register posts the profile and logs the user in', () => {
    const { auth, http } = setup();
    auth.register({ email: 'a@b.c', username: 'abc', fullName: 'A B', password: 'secret1' }).subscribe();
    const req = http.expectOne(`${API_URL}/auth/register`);
    expect(req.request.body).toEqual({ email: 'a@b.c', username: 'abc', fullName: 'A B', password: 'secret1' });
    req.flush(RESPONSE);
    expect(auth.isLoggedIn()).toBe(true);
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
    localStorage.setItem('taskflow_token', 'saved');
    localStorage.setItem('taskflow_user', JSON.stringify(RESPONSE.user));
    const { auth } = setup();
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.user()?.fullName).toBe('Asha Rao');
  });

  it('ignores corrupted user data in storage', () => {
    localStorage.setItem('taskflow_token', 'saved');
    localStorage.setItem('taskflow_user', '{not json');
    const { auth } = setup();
    expect(auth.user()).toBeNull();
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('is not logged in with a user but no token', () => {
    localStorage.setItem('taskflow_user', JSON.stringify(RESPONSE.user));
    const { auth } = setup();
    expect(auth.isLoggedIn()).toBe(false);
  });
});
