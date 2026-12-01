import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api';

export interface WorkItem {
  id: number;
  issueId: number;
  issueKey: string;
  issueTitle: string;
  projectId: number;
  userId: number;
  userName: string;
  workDate: string;
  durationMinutes: number;
  workType: string;
  description: string | null;
}

export interface SaveWorkItem {
  issueId: number;
  workDate: string;
  durationMinutes: number;
  workType: string;
  description: string | null;
}

export const WORK_TYPES = ['Development', 'Testing', 'Code review', 'Design', 'Documentation', 'Meeting', 'Support'];

@Injectable({ providedIn: 'root' })
export class TimesheetService {
  private http = inject(HttpClient);

  list(from: string, to: string, filters: { userId?: number | null; projectId?: number | null; issueId?: number | null } = {}): Observable<WorkItem[]> {
    let params = new HttpParams().set('from', from).set('to', to);
    if (filters.userId) params = params.set('userId', filters.userId);
    if (filters.projectId) params = params.set('projectId', filters.projectId);
    if (filters.issueId) params = params.set('issueId', filters.issueId);
    return this.http.get<WorkItem[]>(`${API_URL}/workitems`, { params });
  }

  create(item: SaveWorkItem): Observable<WorkItem> {
    return this.http.post<WorkItem>(`${API_URL}/workitems`, item);
  }

  update(id: number, item: SaveWorkItem): Observable<WorkItem> {
    return this.http.put<WorkItem>(`${API_URL}/workitems/${id}`, item);
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`${API_URL}/workitems/${id}`);
  }
}
