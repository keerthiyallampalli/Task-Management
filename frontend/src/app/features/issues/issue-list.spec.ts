import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../core/api';
import { IssueList } from './issue-list';

const PROJECT = { id: 7, key: 'ATHENA', name: 'Athena Platform', description: null, memberCount: 1, issueCount: 0, boardId: 3 };
const EMPTY_PAGE = { items: [], total: 0, page: 1, pageSize: 15 };

describe('IssueList: users without a project', () => {
  let fixture: ComponentFixture<IssueList>;
  let http: HttpTestingController;
  let firstListParams: HttpParams;

  const root = () => fixture.nativeElement as HTMLElement;
  const buttonByText = (text: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ id: 2, email: 'a@b.c', username: 'ben', fullName: 'Ben Carter', role: 'Manager', mustChangePassword: false }));
    await TestBed.configureTestingModule({
      imports: [IssueList],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(IssueList);
    fixture.detectChanges();
    http.expectOne(`${API_URL}/projects`).flush([]);
    const first = http.expectOne((r) => r.url === `${API_URL}/issues`);
    firstListParams = first.request.params;
    first.flush(EMPTY_PAGE);
    await settle();
  });

  it('the default list only asks for issues the signed-in user created', () => {
    expect(firstListParams.get('reporter')).toBe('me');
    expect(root().querySelector('.preset.active')?.textContent?.trim()).toBe('All my issues');
  });

  afterEach(() => http.verify());

  it('explains why there are no issues and offers to create a project', () => {
    expect(root().querySelector('.empty')?.textContent).toContain('not a member of any project');
    expect(buttonByText('Create your first project')).toBeTruthy();
  });

  it('disables "New issue" with a hint until a project exists', () => {
    const newIssue = buttonByText('New issue')!;
    expect(newIssue.disabled).toBe(true);
    expect(newIssue.title).toBe('Create a project first');
  });

  it('creating a project from the empty state adds it to the sidebar and enables "New issue"', async () => {
    buttonByText('Create your first project')!.click();
    await settle();
    expect(root().querySelector('app-create-project-dialog')).toBeTruthy();

    const name = root().querySelector('#pname') as HTMLInputElement;
    name.value = 'Athena Platform';
    name.dispatchEvent(new Event('input'));
    await settle();
    (root().querySelector('app-create-project-dialog button[type=submit]') as HTMLButtonElement).click();

    http.expectOne(`${API_URL}/projects`).flush(PROJECT);
    http.expectOne((r) => r.url === `${API_URL}/issues`).flush(EMPTY_PAGE); // list reloads, filtered to the new project
    await settle();

    expect(root().querySelector('app-create-project-dialog')).toBeNull();
    expect(root().textContent).toContain('ATHENA');
    expect(buttonByText('New issue')!.disabled).toBe(false);
    expect(root().querySelector('.empty')?.textContent).toContain('No issues match');
  });

  it('the sidebar "+ New" button also opens the dialog', async () => {
    (root().querySelector('.proj-head .add') as HTMLButtonElement).click();
    await settle();
    expect(root().querySelector('app-create-project-dialog')).toBeTruthy();
  });
});
