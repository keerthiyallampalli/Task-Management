import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_URL } from './api';
import { UserRole } from './roles';

export interface User {
  id: number;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  /** True until the person replaces the temporary password HR gave them. */
  mustChangePassword: boolean;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: User;
}

const TOKEN_KEY = 'taskflow_token';
const USER_KEY = 'taskflow_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private _user = signal<User | null>(this.loadUser());
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => !!this._user() && !!this.token);
  readonly initials = computed(() =>
    (this._user()?.fullName ?? '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join(''),
  );

  // What the current role may do. The API enforces all of this too; these only decide what the screens offer.
  readonly role = computed(() => this._user()?.role ?? null);
  readonly mustChangePassword = computed(() => !!this._user()?.mustChangePassword);
  readonly usesProjects = computed(() => !!this.role() && this.role() !== 'Hr');
  readonly canManageUsers = computed(() => this.role() === 'Hr' || this.role() === 'Admin');
  readonly canCreateProjects = computed(() => ['Admin', 'Owner', 'Manager'].includes(this.role() ?? ''));
  readonly canManageSprints = computed(() => ['Admin', 'Owner', 'Manager'].includes(this.role() ?? ''));

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  /** Where this person lands after signing in. */
  homeUrl(): string {
    if (this.mustChangePassword()) return '/change-password';
    return this.role() === 'Hr' ? '/users' : '/issues';
  }

  login(emailOrUsername: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/auth/login`, { emailOrUsername, password })
      .pipe(tap((r) => this.store(r)));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/auth/change-password`, { currentPassword, newPassword })
      .pipe(tap((r) => this.store(r)));
  }

  /**
   * Re-reads the signed-in user from the server so the screen follows role changes made by HR
   * (the API already applies them immediately; this keeps the menu and buttons in step).
   */
  refresh(): Observable<User> {
    return this.http.get<User>(`${API_URL}/auth/me`).pipe(
      tap((u) => {
        localStorage.setItem(USER_KEY, JSON.stringify(u));
        this._user.set(u);
      }),
    );
  }

  /** Called when the API says the temporary password must be changed first (e.g. HR just reset it). */
  markPasswordChangeRequired(): void {
    const u = this._user();
    if (!u || u.mustChangePassword) return;
    const updated = { ...u, mustChangePassword: true };
    localStorage.setItem(USER_KEY, JSON.stringify(updated));
    this._user.set(updated);
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._user.set(null);
    this.router.navigateByUrl('/login');
  }

  private store(r: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, r.token);
    localStorage.setItem(USER_KEY, JSON.stringify(r.user));
    this._user.set(r.user);
  }

  private loadUser(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }
}
