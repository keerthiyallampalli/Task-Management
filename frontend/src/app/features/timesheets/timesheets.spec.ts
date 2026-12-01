import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { WorkItem } from '../../core/timesheet.service';
import { Timesheets } from './timesheets';

const ME = { id: 2, email: 'asha@taskflow.local', username: 'asha', fullName: 'Asha Rao', role: 'Developer', mustChangePassword: false };

const item = (over: Partial<WorkItem>): WorkItem => ({
  id: 1, issueId: 3, issueKey: 'ATHENA-3', issueTitle: 'Login page', projectId: 1, userId: 2, userName: 'Asha Rao',
  workDate: '2026-12-01T00:00:00', durationMinutes: 90, workType: 'Development', description: null, ...over,
});

describe('Timesheets', () => {
  let fixture: ComponentFixture<Timesheets>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
  const listCalls = () => http.match((r) => r.url === `${API_URL}/workitems`);

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Answers the three startup requests; returns the work-item request so tests can inspect its params. */
  async function boot(items: WorkItem[] = []): Promise<TestRequest> {
    http.expectOne(`${API_URL}/users`).flush([{ id: 2, username: 'asha', fullName: 'Asha Rao' }, { id: 3, username: 'ben', fullName: 'Ben Carter' }]);
    http.expectOne(`${API_URL}/projects`).flush([{ id: 1, key: 'ATHENA', name: 'Athena Platform', description: null, memberCount: 4, issueCount: 10, boardId: 1 }]);
    const [req] = listCalls();
    req.flush(items);
    await settle();
    return req;
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0)); // Tuesday 1 Dec 2026
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify(ME));

    await TestBed.configureTestingModule({
      imports: [Timesheets],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Timesheets);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('loads the current week (Sunday to Saturday) for the signed-in user', async () => {
    const req = await boot();
    expect(req.request.params.get('from')).toBe('2026-11-29');
    expect(req.request.params.get('to')).toBe('2026-12-05');
    expect(req.request.params.get('userId')).toBe('2');
    expect(root().querySelector('.period')?.textContent).toBe('November 29 – December 5, 2026');
    expect(root().querySelectorAll('.day').length).toBe(7);
    expect(root().querySelector('.day.today')?.textContent).toContain('TUE');
  });

  it('shows per-day totals as "Xh of 6h" and the period total', async () => {
    await boot([
      item({ id: 1, durationMinutes: 90 }),
      item({ id: 2, issueKey: 'ATHENA-5', issueTitle: 'Spike', durationMinutes: 270 }), // same day: 90 + 270 = 6h
      item({ id: 3, workDate: '2026-12-02T00:00:00', durationMinutes: 60 }),
    ]);
    const badges = [...root().querySelectorAll('.day .tot')].map((e) => e.textContent?.trim());
    expect(badges).toEqual(['0h of 6h', '0h of 6h', '6h of 6h', '1h of 6h', '0h of 6h', '0h of 6h', '0h of 6h']);
    expect(root().querySelector('.spent')?.textContent).toContain('7h');
    expect(root().querySelector('.day.today .tot')?.classList.contains('ok')).toBe(true);   // reached the 6h target
    expect(root().querySelectorAll('.day')[3].querySelector('.tot')?.classList.contains('some')).toBe(true); // partial
  });

  it('Next/Previous move by a week and refetch; Today returns to the current week', async () => {
    await boot();
    button('→').click();
    let [req] = listCalls();
    expect(req.request.params.get('from')).toBe('2026-12-06');
    expect(req.request.params.get('to')).toBe('2026-12-12');
    req.flush([]);
    await settle();
    expect(root().querySelector('.period')?.textContent).toBe('December 6 – December 12, 2026');

    button('←').click();
    [req] = listCalls();
    expect(req.request.params.get('from')).toBe('2026-11-29');
    req.flush([]);
    await settle();

    button('→').click();
    listCalls()[0].flush([]);
    button('Today').click();
    [req] = listCalls();
    expect(req.request.params.get('from')).toBe('2026-11-29');
    req.flush([]);
  });

  it('Month view fetches the whole calendar grid and shows the month title', async () => {
    await boot();
    button('Month').click();
    const [req] = listCalls();
    expect(req.request.params.get('from')).toBe('2026-11-29'); // Sunday on/before 1 Dec
    expect(req.request.params.get('to')).toBe('2027-01-02');   // Saturday on/after 31 Dec
    req.flush([item({ workDate: '2026-11-30T00:00:00', durationMinutes: 600 })]);
    await settle();

    expect(root().querySelector('.period')?.textContent).toBe('December 2026');
    expect(root().querySelectorAll('.day').length).toBe(35);
    // 30 Nov is shown (leading day) but is not part of December, so it is dimmed and not counted
    expect(root().querySelectorAll('.day')[1].classList.contains('dim')).toBe(true);
    expect(root().querySelector('.spent')?.textContent).toContain('0m'); // the 10h on 30 Nov is not counted
  });

  it('switching person reloads with that userId', async () => {
    await boot();
    const select = root().querySelector('.who-select') as HTMLSelectElement;
    select.selectedIndex = 1; // Ben
    select.dispatchEvent(new Event('change'));
    const [req] = listCalls();
    expect(req.request.params.get('userId')).toBe('3');
    req.flush([]);
  });

  it('Projects tab loads by project (no userId) and aggregates minutes per person per day', async () => {
    await boot();
    button('Projects').click();
    const [req] = listCalls();
    expect(req.request.params.get('projectId')).toBe('1');
    expect(req.request.params.has('userId')).toBe(false);
    req.flush([
      item({ id: 1, userId: 2, userName: 'Asha Rao', durationMinutes: 60 }),
      item({ id: 2, userId: 2, userName: 'Asha Rao', durationMinutes: 30 }),
      item({ id: 3, userId: 3, userName: 'Ben Carter', durationMinutes: 120, workDate: '2026-12-02T00:00:00' }),
    ]);
    await settle();

    const rows = [...root().querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()));
    expect(rows.length).toBe(2);
    expect(rows[0][0]).toBe('Asha Rao');
    expect(rows[0].at(-1)).toBe('1h 30m');
    expect(rows[1][0]).toBe('Ben Carter');
    expect(rows[1].at(-1)).toBe('2h');
    expect(root().querySelector('tfoot td:last-child')?.textContent?.trim()).toBe('3h 30m');
  });

  it('Projects tab shows an empty message when nobody logged time', async () => {
    await boot();
    button('Projects').click();
    listCalls()[0].flush([]);
    await settle();
    expect(root().querySelector('.empty')?.textContent).toContain('No time logged');
  });

  it('clicking a day opens the add dialog preset to that date; own entries open for editing', async () => {
    await boot([item({ id: 7 })]);
    (root().querySelectorAll('.day')[0] as HTMLElement).click(); // Sunday 29 Nov
    await settle();
    http.match((r) => r.url === `${API_URL}/issues`).forEach((r) => r.flush({ items: [], total: 0, page: 1, pageSize: 100 }));
    await settle();
    expect(root().querySelector('app-log-time-dialog')).toBeTruthy();
    expect((root().querySelector('#date') as HTMLInputElement).value).toBe('2026-11-29');
  });

  it("other people's entries are read-only", async () => {
    // signed in as Asha (id 2); the entry belongs to Ben (id 3)
    await boot([item({ id: 7, userId: 3, userName: 'Ben Carter' })]);
    expect((root().querySelector('.item') as HTMLButtonElement).disabled).toBe(true);
  });

  it('own entries are editable', async () => {
    await boot([item({ id: 7, userId: 2 })]);
    expect((root().querySelector('.item') as HTMLButtonElement).disabled).toBe(false);
  });
});
