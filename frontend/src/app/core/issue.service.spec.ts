import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from './api';
import { IssueService, ProjectService } from './issue.service';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { issues: TestBed.inject(IssueService), projects: TestBed.inject(ProjectService), http: TestBed.inject(HttpTestingController) };
}

describe('IssueService', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('list sends only meaningful query params (skips empty, null, undefined and false)', () => {
    const { issues, http } = setup();
    issues.list({ q: 'login', state: '', assignee: 'me', starred: false, commentedByMe: true, projectId: null, sprintId: undefined, page: 2 }).subscribe();

    const req = http.expectOne((r) => r.url === `${API_URL}/issues`);
    expect(req.request.params.get('q')).toBe('login');
    expect(req.request.params.get('assignee')).toBe('me');
    expect(req.request.params.get('commentedByMe')).toBe('true');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.has('state')).toBe(false);
    expect(req.request.params.has('starred')).toBe(false);
    expect(req.request.params.has('projectId')).toBe(false);
    expect(req.request.params.has('sprintId')).toBe(false);
    req.flush({ items: [], total: 0, page: 1, pageSize: 25 });
  });

  it('keeps 0 as a real value (page index, ids)', () => {
    const { issues, http } = setup();
    issues.list({ page: 0 }).subscribe();
    const req = http.expectOne((r) => r.url === `${API_URL}/issues`);
    expect(req.request.params.get('page')).toBe('0');
    req.flush({ items: [], total: 0, page: 1, pageSize: 25 });
  });

  it('create merges the project id into the body', () => {
    const { issues, http } = setup();
    issues.create(7, { title: 'T', description: null, type: 'Bug', priority: 'Major', assigneeId: null, sprintId: 3, estimateMinutes: 90, dueDate: null }).subscribe();
    const req = http.expectOne(`${API_URL}/issues`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ projectId: 7, title: 'T', type: 'Bug', sprintId: 3, estimateMinutes: 90 });
    req.flush({});
  });

  it('update, changeState, toggleStar, remove and comments hit the right endpoints', () => {
    const { issues, http } = setup();

    issues.update(5, { title: 'x', description: null, type: 'Task', priority: 'Minor', assigneeId: null, sprintId: null, estimateMinutes: null, dueDate: null, state: 'Closed' }).subscribe();
    expect(http.expectOne(`${API_URL}/issues/5`).request.method).toBe('PUT');

    issues.changeState(5, 'Resolved').subscribe();
    const patch = http.expectOne(`${API_URL}/issues/5/state`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ state: 'Resolved' });

    issues.toggleStar(5).subscribe();
    expect(http.expectOne(`${API_URL}/issues/5/star`).request.method).toBe('POST');

    issues.remove(5).subscribe();
    expect(http.expectOne(`${API_URL}/issues/5`).request.method).toBe('DELETE');

    issues.addComment(5, 'hi').subscribe();
    expect(http.expectOne(`${API_URL}/issues/5/comments`).request.body).toEqual({ body: 'hi' });

    issues.deleteComment(5, 9).subscribe();
    expect(http.expectOne(`${API_URL}/issues/5/comments/9`).request.method).toBe('DELETE');
  });
});

describe('ProjectService', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('requests projects, users, members and sprints', () => {
    const { projects, http } = setup();
    projects.projects().subscribe();
    projects.users().subscribe();
    projects.members(3).subscribe();
    projects.sprints(3).subscribe();
    for (const url of ['/projects', '/users', '/projects/3/members', '/projects/3/sprints']) {
      expect(http.expectOne(`${API_URL}${url}`).request.method).toBe('GET');
    }
  });
});
