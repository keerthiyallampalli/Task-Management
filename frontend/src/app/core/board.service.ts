import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api';
import { IssueListItem, IssueState, Sprint, UserSummary } from './models';

export interface BoardData {
  sprint: Sprint;
  projectId: number;
  projectKey: string;
  cards: IssueListItem[];
  members: UserSummary[];
}

export interface BurndownPoint {
  date: string;
  remaining: number | null;
  ideal: number;
}

export interface Burndown {
  total: number;
  done: number;
  points: BurndownPoint[];
}

export interface CompleteSprintResult {
  movedCount: number;
  movedToSprintId: number | null;
  movedToSprintName: string | null;
}

@Injectable({ providedIn: 'root' })
export class BoardService {
  private http = inject(HttpClient);

  board(sprintId: number): Observable<BoardData> {
    return this.http.get<BoardData>(`${API_URL}/sprints/${sprintId}/board`);
  }

  burndown(sprintId: number): Observable<Burndown> {
    return this.http.get<Burndown>(`${API_URL}/sprints/${sprintId}/burndown`);
  }

  createSprint(boardId: number, name: string, startDate: string, endDate: string): Observable<Sprint> {
    return this.http.post<Sprint>(`${API_URL}/boards/${boardId}/sprints`, { name, startDate, endDate });
  }

  startSprint(id: number): Observable<void> {
    return this.http.post<void>(`${API_URL}/sprints/${id}/start`, {});
  }

  completeSprint(id: number): Observable<CompleteSprintResult> {
    return this.http.post<CompleteSprintResult>(`${API_URL}/sprints/${id}/complete`, {});
  }

  move(issueId: number, state: IssueState, assigneeId: number | null, changeAssignee: boolean): Observable<void> {
    return this.http.patch<void>(`${API_URL}/issues/${issueId}/board`, { state, assigneeId, changeAssignee });
  }

  bulkAssign(issueIds: number[], assigneeId: number | null): Observable<{ updated: number }> {
    return this.http.post<{ updated: number }>(`${API_URL}/issues/bulk/assign`, { issueIds, assigneeId });
  }

  bulkMoveSprint(issueIds: number[], sprintId: number | null): Observable<{ updated: number }> {
    return this.http.post<{ updated: number }>(`${API_URL}/issues/bulk/move-sprint`, { issueIds, sprintId });
  }
}
