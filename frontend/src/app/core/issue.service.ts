import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api';
import {
  IssueComment,
  IssueDetail,
  IssueListItem,
  IssuePayload,
  IssueState,
  PagedResult,
  Project,
  Sprint,
  UserSummary,
} from './models';

export type IssueQuery = Record<string, string | number | boolean | null | undefined>;

@Injectable({ providedIn: 'root' })
export class IssueService {
  private http = inject(HttpClient);

  list(query: IssueQuery): Observable<PagedResult<IssueListItem>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== null && v !== undefined && v !== '' && v !== false) params = params.set(k, String(v));
    }
    return this.http.get<PagedResult<IssueListItem>>(`${API_URL}/issues`, { params });
  }

  get(id: number): Observable<IssueDetail> {
    return this.http.get<IssueDetail>(`${API_URL}/issues/${id}`);
  }

  create(projectId: number, payload: IssuePayload): Observable<IssueDetail> {
    return this.http.post<IssueDetail>(`${API_URL}/issues`, { projectId, ...payload });
  }

  update(id: number, payload: IssuePayload & { state: IssueState }): Observable<IssueDetail> {
    return this.http.put<IssueDetail>(`${API_URL}/issues/${id}`, payload);
  }

  changeState(id: number, state: IssueState): Observable<void> {
    return this.http.patch<void>(`${API_URL}/issues/${id}/state`, { state });
  }

  toggleStar(id: number): Observable<{ isStarred: boolean }> {
    return this.http.post<{ isStarred: boolean }>(`${API_URL}/issues/${id}/star`, {});
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`${API_URL}/issues/${id}`);
  }

  comments(id: number): Observable<IssueComment[]> {
    return this.http.get<IssueComment[]>(`${API_URL}/issues/${id}/comments`);
  }

  addComment(id: number, body: string): Observable<IssueComment> {
    return this.http.post<IssueComment>(`${API_URL}/issues/${id}/comments`, { body });
  }

  deleteComment(id: number, commentId: number): Observable<void> {
    return this.http.delete<void>(`${API_URL}/issues/${id}/comments/${commentId}`);
  }
}

@Injectable({ providedIn: 'root' })
export class ProjectService {
  private http = inject(HttpClient);

  projects(): Observable<Project[]> {
    return this.http.get<Project[]>(`${API_URL}/projects`);
  }

  create(key: string, name: string, description: string | null): Observable<Project> {
    return this.http.post<Project>(`${API_URL}/projects`, { key, name, description });
  }

  users(): Observable<UserSummary[]> {
    return this.http.get<UserSummary[]>(`${API_URL}/users`);
  }

  members(projectId: number): Observable<UserSummary[]> {
    return this.http.get<UserSummary[]>(`${API_URL}/projects/${projectId}/members`);
  }

  sprints(projectId: number): Observable<Sprint[]> {
    return this.http.get<Sprint[]>(`${API_URL}/projects/${projectId}/sprints`);
  }
}
