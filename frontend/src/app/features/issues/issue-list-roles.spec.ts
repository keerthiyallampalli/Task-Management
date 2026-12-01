import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../core/api';
import { UserRole } from '../../core/roles';
import { IssueList } from './issue-list';

const EMPTY_PAGE = { items: [], total: 0, page: 1, pageSize: 15 };

describe('IssueList: what each role is offered', () => {
  let fixture: ComponentFixture<IssueList>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const buttonByText = (text: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

  async function setup(role: UserRole): Promise<void> {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ id: 2, email: 'a@b.c', username: 'u', fullName: 'Some One', role, mustChangePassword: false }));
    await TestBed.configureTestingModule({
      imports: [IssueList],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(IssueList);
    fixture.detectChanges();
    http.expectOne(`${API_URL}/projects`).flush([]);
    http.expectOne((r) => r.url === `${API_URL}/issues`).flush(EMPTY_PAGE);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('a Developer with no project cannot create one and is told to ask a Manager or Owner', async () => {
    await setup('Developer');
    expect(root().querySelector('.proj-head .add')).toBeNull();
    expect(buttonByText('Create your first project')).toBeUndefined();
    expect(root().querySelector('.empty')?.textContent).toContain('Ask a Manager or Owner');
  });

  it.each<UserRole>(['Manager', 'Owner', 'Admin'])('%s can create projects', async (role) => {
    await setup(role);
    expect(root().querySelector('.proj-head .add')).toBeTruthy();
    expect(buttonByText('Create your first project')).toBeTruthy();
  });
});
