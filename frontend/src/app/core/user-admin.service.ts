import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api';
import { UserRole } from './roles';

export interface ManagedUser {
  id: number;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface NewUser {
  fullName: string;
  username: string;
  email: string;
  role: UserRole;
  temporaryPassword: string;
}

/** Account management for HR and Admin. */
@Injectable({ providedIn: 'root' })
export class UserAdminService {
  private http = inject(HttpClient);

  list(): Observable<ManagedUser[]> {
    return this.http.get<ManagedUser[]>(`${API_URL}/users/manage`);
  }

  create(user: NewUser): Observable<ManagedUser> {
    return this.http.post<ManagedUser>(`${API_URL}/users`, user);
  }

  changeRole(id: number, role: UserRole): Observable<ManagedUser> {
    return this.http.put<ManagedUser>(`${API_URL}/users/${id}/role`, { role });
  }

  resetPassword(id: number, temporaryPassword: string): Observable<void> {
    return this.http.post<void>(`${API_URL}/users/${id}/reset-password`, { temporaryPassword });
  }
}
