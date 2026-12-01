import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { IssueListItem } from '../../core/models';
import { Board } from './board';

const card = (over: Partial<IssueListItem>): IssueListItem => ({
  id: 10, key: 'ATHENA-3', projectId: 1, projectKey: 'ATHENA', number: 3, title: 'Login page', type: 'Story', priority: 'Normal',
  state: 'InProgress', assigneeId: 2, assigneeName: 'Asha Rao', sprintId: 2, sprintName: 'Sprint 2', estimateMinutes: 120,
  dueDate: null, isStarred: false, updatedAt: '2026-12-01T00:00:00', ...over,
});

const CARDS = [
  card({}),
  card({ id: 11, key: 'ATHENA-4', number: 4, title: 'Fix token bug', type: 'Bug', state: 'Open', assigneeId: null, assigneeName: null }),
  card({ id: 12, key: 'ATHENA-5', number: 5, title: 'Spike delivery points', type: 'Spike', state: 'Closed', assigneeId: 3, assigneeName: 'Ben Carter' }),
];

const SPRINTS = [
  { id: 2, boardId: 1, name: 'Sprint 2', startDate: '2030-01-01T00:00:00', endDate: '2030-01-14T00:00:00', status: 'Active' },
  { id: 3, boardId: 1, name: 'Sprint 3', startDate: '2030-01-15T00:00:00', endDate: '2030-01-28T00:00:00', status: 'Planned' },
];

describe('Board', () => {
  let fixture: ComponentFixture<Board>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const component = () => fixture.componentInstance as unknown as { drop(ev: unknown): void };

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const flushBoard = (sprintId = 2) => {
    http.expectOne(`${API_URL}/sprints/${sprintId}/board`).flush({
      sprint: SPRINTS.find((s) => s.id === sprintId), projectId: 1, projectKey: 'ATHENA', cards: CARDS,
      members: [{ id: 2, username: 'asha', fullName: 'Asha Rao' }, { id: 3, username: 'ben', fullName: 'Ben Carter' }],
    });
    http.expectOne(`${API_URL}/sprints/${sprintId}/burndown`).flush({
      total: 3, done: 1, points: [{ date: '2030-01-01', remaining: 3, ideal: 3 }, { date: '2030-01-02', remaining: 2, ideal: 2.5 }, { date: '2030-01-03', remaining: null, ideal: 2 }],
    });
  };

  async function boot(): Promise<void> {
    http.expectOne(`${API_URL}/projects`).flush([{ id: 1, key: 'ATHENA', name: 'Athena Platform', description: null, memberCount: 3, issueCount: 3, boardId: 1 }]);
    http.expectOne(`${API_URL}/projects/1/sprints`).flush(SPRINTS);
    flushBoard();
    await settle();
  }

  /** Builds the event the CDK passes to (cdkDropListDropped), with only the fields our handler reads. */
  const dropEvent = (c: IssueListItem, lane: string, state: string, sameContainer = false) => {
    const container = { data: { lane, state, cards: [] } };
    return { previousContainer: sameContainer ? container : {}, container, item: { data: c } } as unknown as CdkDragDrop<unknown>;
  };

  const laneLabels = () =>
    [...root().querySelectorAll('.lane-head')].map((l) => `${l.querySelector('strong')?.textContent} ${l.querySelector('.n')?.textContent}`);
  const columnCounts = () => [...root().querySelectorAll('.heads .head')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim());
  const shownKeys = () => [...root().querySelectorAll('.card .key')].map((k) => k.textContent?.trim());

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ id: 2, email: 'a@b.c', username: 'ben', fullName: 'Ben Carter', role: 'Manager', mustChangePassword: false }));
    await TestBed.configureTestingModule({
      imports: [Board],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Board);
    fixture.detectChanges();
    await boot();
  });

  afterEach(() => http.verify());

  it('loads the active sprint and renders columns with counts', () => {
    expect(columnCounts()).toEqual([
      'Impeded / On Hold 0', 'Open 1', 'In Progress 1', 'Ready for Build 0', 'Resolved 0', 'Closed 1',
    ]);
    expect(root().querySelector('.sprint-select')).toBeTruthy();
    expect(root().querySelector('.progress')?.textContent).toContain('1/3 done');
  });

  it('renders an Uncategorized lane plus one lane per project member, with cards in the right lane', () => {
    expect(laneLabels()).toEqual(['Uncategorized Cards 1', 'Asha Rao 1', 'Ben Carter 1']);
    expect(shownKeys()).toEqual(['ATHENA-4', 'ATHENA-3', 'ATHENA-5']);
  });

  it('draws the burndown polylines from the sprint data', () => {
    const actual = root().querySelector('.burn .actual')?.getAttribute('points') ?? '';
    const ideal = root().querySelector('.burn .ideal')?.getAttribute('points') ?? '';
    expect(actual.split(' ').length).toBe(2);  // only days that have an actual value
    expect(ideal.split(' ').length).toBe(3);
  });

  it('shows the sprint status text', () => {
    expect(root().querySelector('.status')?.textContent).toMatch(/days? left|Past end date/);
  });

  it('filter hides non-matching cards and updates the counts', async () => {
    const input = root().querySelector('input.filter') as HTMLInputElement;
    input.value = 'token';
    input.dispatchEvent(new Event('input'));
    await settle();

    expect(shownKeys()).toEqual(['ATHENA-4']);
    expect(columnCounts()).toContain('Open 1');
    expect(columnCounts()).toContain('In Progress 0');
    expect(columnCounts()).toContain('Closed 0');
  });

  it('collapsing a lane hides its cards', async () => {
    const asha = [...root().querySelectorAll('.lane-head')].find((l) => l.textContent?.includes('Asha Rao')) as HTMLElement;
    asha.click();
    await settle();
    expect(shownKeys()).toEqual(['ATHENA-4', 'ATHENA-5']);
    asha.click();
    await settle();
    expect(shownKeys()).toContain('ATHENA-3');
  });

  it('clicking a card opens the issue; checking its box selects without navigating', async () => {
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const box = root().querySelector('.card input[type=checkbox]') as HTMLInputElement;
    box.click();
    await settle();
    expect(nav).not.toHaveBeenCalled();
    expect(root().querySelector('.bulk')?.textContent).toContain('1 card selected');

    (root().querySelector('.card') as HTMLElement).click();
    expect(nav).toHaveBeenCalledWith(['/issues', 11]);
  });

  // ---------- drag and drop ----------

  it('dropping into another column changes the state (and keeps the assignee in the same lane)', async () => {
    component().drop(dropEvent(CARDS[0], '2', 'ReadyForBuild')); // Asha's lane: same assignee
    const req = http.expectOne(`${API_URL}/issues/10/board`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ state: 'ReadyForBuild', assigneeId: 2, changeAssignee: false });

    await settle(); // optimistic update is visible before the server answers
    expect(columnCounts()).toContain('Ready for Build 1');
    expect(columnCounts()).toContain('In Progress 0');

    req.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(`${API_URL}/sprints/2/burndown`).flush({ total: 3, done: 1, points: [] });
  });

  it('dropping into another lane also reassigns the card', async () => {
    component().drop(dropEvent(CARDS[0], '3', 'InProgress')); // Ben's lane
    const req = http.expectOne(`${API_URL}/issues/10/board`);
    expect(req.request.body).toEqual({ state: 'InProgress', assigneeId: 3, changeAssignee: true });

    await settle();
    expect(laneLabels()).toContain('Asha Rao 0');
    expect(laneLabels()).toContain('Ben Carter 2');

    req.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(`${API_URL}/sprints/2/burndown`).flush({ total: 3, done: 1, points: [] });
  });

  it('dropping into the Uncategorized lane unassigns the card', () => {
    component().drop(dropEvent(CARDS[0], 'none', 'InProgress'));
    const req = http.expectOne(`${API_URL}/issues/10/board`);
    expect(req.request.body).toEqual({ state: 'InProgress', assigneeId: null, changeAssignee: true });
    req.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(`${API_URL}/sprints/2/burndown`).flush({ total: 3, done: 1, points: [] });
  });

  it('dropping back into the same cell does nothing', () => {
    component().drop(dropEvent(CARDS[0], '2', 'InProgress', true));
    http.expectNone(`${API_URL}/issues/10/board`);
  });

  it('rolls the card back and shows the error when the server rejects the move', async () => {
    component().drop(dropEvent(CARDS[0], '3', 'Closed'));
    http.expectOne(`${API_URL}/issues/10/board`).flush({ message: 'Assignee must be a member of the project.' }, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(columnCounts()).toContain('In Progress 1'); // back where it was
    expect(columnCounts()).toContain('Closed 1');
    expect(root().querySelector('.banner.err')?.textContent).toContain('Assignee must be a member');
  });

  // ---------- bulk actions ----------

  it('"Move to next sprint" moves the selected cards to the next planned sprint and reloads', async () => {
    (root().querySelector('.card input[type=checkbox]') as HTMLInputElement).click();
    await settle();

    const move = [...root().querySelectorAll('.bulk button')].find((b) => b.textContent?.includes('Move to next sprint')) as HTMLButtonElement;
    expect(move.textContent).toContain('Sprint 3');
    expect(move.disabled).toBe(false);
    move.click();

    const req = http.expectOne(`${API_URL}/issues/bulk/move-sprint`);
    expect(req.request.body).toEqual({ issueIds: [11], sprintId: 3 });
    req.flush({ updated: 1 });
    flushBoard(); // board is reloaded
    await settle();
    expect(root().querySelector('.banner')?.textContent).toContain('Moved 1 card(s) to Sprint 3');
    expect(root().querySelector('.bulk')).toBeNull(); // selection cleared
  });

  it('bulk assign sends the chosen assignee', async () => {
    (root().querySelector('.card input[type=checkbox]') as HTMLInputElement).click();
    await settle();

    const select = root().querySelector('.bulk select') as HTMLSelectElement;
    select.value = '3';
    select.dispatchEvent(new Event('change'));
    const req = http.expectOne(`${API_URL}/issues/bulk/assign`);
    expect(req.request.body).toEqual({ issueIds: [11], assigneeId: 3 });
    req.flush({ updated: 1 });
    flushBoard();
  });

  it('shows Complete sprint for an active sprint', () => {
    const labels = [...root().querySelectorAll('.toolbar button')].map((b) => b.textContent?.trim());
    expect(labels).toContain('Complete sprint');
    expect(labels).toContain('New sprint');
    expect(labels).not.toContain('Start sprint');
  });
});
