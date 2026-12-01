import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../core/api';
import { UserRole } from '../../core/roles';
import { Board } from './board';

const PROJECT = { id: 7, key: 'NEW', name: 'New', description: null, memberCount: 1, issueCount: 0, boardId: 3 };
const SPRINTS = [{ id: 2, boardId: 3, name: 'Sprint 2', startDate: '2030-01-01T00:00:00', endDate: '2030-01-14T00:00:00', status: 'Active' }];

describe('Board: empty states and role-aware buttons', () => {
  let fixture: ComponentFixture<Board>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const toolbarButtons = () => [...root().querySelectorAll('.toolbar button')].map((b) => b.textContent?.trim());

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function setup(role: UserRole): Promise<void> {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ id: 2, email: 'a@b.c', username: 'u', fullName: 'Some One', role, mustChangePassword: false }));
    await TestBed.configureTestingModule({
      imports: [Board],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Board);
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('tells a Manager with no project where to create one', async () => {
    await setup('Manager');
    http.expectOne(`${API_URL}/projects`).flush([]);
    await settle();
    expect(root().textContent).toContain('not a member of any project');
    expect(root().querySelector('a[href="/issues"]')).toBeTruthy();
  });

  it('tells a Developer with no project to ask a Manager or Owner (they cannot create one)', async () => {
    await setup('Developer');
    http.expectOne(`${API_URL}/projects`).flush([]);
    await settle();
    expect(root().textContent).toContain('Ask a Manager or Owner');
    expect(root().querySelector('a[href="/issues"]')).toBeNull();
  });

  it('tells a Manager to create the first sprint when the project has none', async () => {
    await setup('Manager');
    http.expectOne(`${API_URL}/projects`).flush([PROJECT]);
    http.expectOne(`${API_URL}/projects/7/sprints`).flush([]);
    await settle();
    expect(root().textContent).toContain('no sprints yet');
    expect(root().textContent).toContain('New sprint');
  });

  it('tells a Developer a Manager must create the first sprint', async () => {
    await setup('Developer');
    http.expectOne(`${API_URL}/projects`).flush([PROJECT]);
    http.expectOne(`${API_URL}/projects/7/sprints`).flush([]);
    await settle();
    expect(root().textContent).toContain('A Manager or Owner needs to create the first one');
    expect(toolbarButtons()).not.toContain('New sprint');
  });

  it.each<UserRole>(['Manager', 'Owner', 'Admin'])('%s sees the sprint buttons', async (role) => {
    await setup(role);
    http.expectOne(`${API_URL}/projects`).flush([PROJECT]);
    http.expectOne(`${API_URL}/projects/7/sprints`).flush(SPRINTS);
    http.expectOne(`${API_URL}/sprints/2/board`).flush({ sprint: SPRINTS[0], projectId: 7, projectKey: 'NEW', cards: [], members: [] });
    http.expectOne(`${API_URL}/sprints/2/burndown`).flush({ total: 0, done: 0, points: [] });
    await settle();
    expect(toolbarButtons()).toContain('Complete sprint');
    expect(toolbarButtons()).toContain('New sprint');
  });

  it('a Developer can use the board but has no sprint buttons', async () => {
    await setup('Developer');
    http.expectOne(`${API_URL}/projects`).flush([PROJECT]);
    http.expectOne(`${API_URL}/projects/7/sprints`).flush(SPRINTS);
    http.expectOne(`${API_URL}/sprints/2/board`).flush({ sprint: SPRINTS[0], projectId: 7, projectKey: 'NEW', cards: [], members: [] });
    http.expectOne(`${API_URL}/sprints/2/burndown`).flush({ total: 0, done: 0, points: [] });
    await settle();
    expect(toolbarButtons()).not.toContain('Complete sprint');
    expect(toolbarButtons()).not.toContain('Start sprint');
    expect(toolbarButtons()).not.toContain('New sprint');
    expect(root().querySelector('.sprint-select')).toBeTruthy(); // can still pick a sprint and see it
  });
});
