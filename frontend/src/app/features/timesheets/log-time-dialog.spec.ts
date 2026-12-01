import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { todayIso } from '../../core/dates';
import { WorkItem } from '../../core/timesheet.service';
import { LogTimeDialog } from './log-time-dialog';

const ISSUE = { id: 3, key: 'ATHENA-3', title: 'Login page' };

const EXISTING: WorkItem = {
  id: 11, issueId: 3, issueKey: 'ATHENA-3', issueTitle: 'Login page', projectId: 1, userId: 2, userName: 'Asha Rao',
  workDate: '2026-12-01T00:00:00', durationMinutes: 90, workType: 'Testing', description: 'old notes',
};

describe('LogTimeDialog', () => {
  let fixture: ComponentFixture<LogTimeDialog>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const q = <T extends Element>(sel: string) => root().querySelector(sel) as T;
  const addButton = () => q<HTMLButtonElement>('button[type=submit]');

  async function setup(inputs: Record<string, unknown>): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [LogTimeDialog],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LogTimeDialog);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function type(selector: string, value: string): Promise<void> {
    const el = q<HTMLInputElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => http.verify());

  it('with a fixed issue: shows it, needs a valid duration, and posts parsed minutes', async () => {
    await setup({ fixedIssue: ISSUE });
    expect(root().textContent).toContain('ATHENA-3');
    expect(root().textContent).toContain('Login page');
    expect(q<HTMLInputElement>('#date').value).toBe(todayIso());
    expect(addButton().disabled).toBe(true); // no duration yet

    await type('#dur', '1h 30m');
    expect(addButton().disabled).toBe(false);

    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    addButton().click();

    const req = http.expectOne(`${API_URL}/workitems`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      issueId: 3, workDate: todayIso(), durationMinutes: 90, workType: 'Development', description: null,
    });
    req.flush({ ...EXISTING });
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid duration with a hint and a disabled button', async () => {
    await setup({ fixedIssue: ISSUE });
    await type('#dur', 'abc');
    expect(root().querySelector('.field-error')?.textContent).toContain('Use formats like');
    expect(addButton().disabled).toBe(true);
  });

  it.each([['0m'], ['25h']])('rejects out-of-range duration %s (must be 1 minute to 24 hours)', async (value) => {
    await setup({ fixedIssue: ISSUE });
    await type('#dur', value);
    expect(addButton().disabled).toBe(true);
  });

  it('without a fixed issue: loads issues to pick from and requires a selection', async () => {
    await setup({});
    http.expectOne((r) => r.url === `${API_URL}/issues`).flush({
      items: [{ id: 4, key: 'ATHENA-4', title: 'Fix token', projectId: 1 }], total: 1, page: 1, pageSize: 100,
    });
    fixture.detectChanges();

    expect(root().querySelectorAll('#issue option').length).toBe(2); // placeholder + 1 issue
    await type('#dur', '30m');
    expect(addButton().disabled).toBe(true); // still no issue chosen
  });

  it('edit mode: prefills the entry, offers Delete, and PUTs changes', async () => {
    await setup({ item: EXISTING });
    expect(root().querySelector('h2')?.textContent).toContain('Edit spent time');
    expect(q<HTMLInputElement>('#date').value).toBe('2026-12-01');
    expect(q<HTMLInputElement>('#dur').value).toBe('1h 30m');
    expect(q<HTMLSelectElement>('#type').value).toBe('Testing');
    expect(q<HTMLTextAreaElement>('#desc').value).toBe('old notes');
    expect(root().textContent).toContain('Delete');

    await type('#dur', '2h');
    addButton().click();
    const req = http.expectOne(`${API_URL}/workitems/11`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.durationMinutes).toBe(120);
    expect(req.request.body.issueId).toBe(3);
    req.flush({ ...EXISTING, durationMinutes: 120 });
  });

  it('shows the server error and re-enables the form when saving fails', async () => {
    await setup({ fixedIssue: ISSUE });
    await type('#dur', '1h');
    addButton().click();
    http.expectOne(`${API_URL}/workitems`).flush({ message: 'Duration must be between 1 minute and 24 hours.' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(root().querySelector('[role=alert]')?.textContent).toContain('Duration must be between');
    expect(addButton().disabled).toBe(false);
  });

  it('delete asks for confirmation and emits the deleted id', async () => {
    await setup({ item: EXISTING });
    const deleted = vi.fn();
    fixture.componentInstance.deleted.subscribe(deleted);

    const confirm = vi.spyOn(window, 'confirm');
    confirm.mockReturnValueOnce(false);
    (root().querySelector('button.danger') as HTMLButtonElement).click();
    http.expectNone(`${API_URL}/workitems/11`); // cancelled: nothing sent

    confirm.mockReturnValueOnce(true);
    (root().querySelector('button.danger') as HTMLButtonElement).click();
    const req = http.expectOne(`${API_URL}/workitems/11`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(deleted).toHaveBeenCalledWith(11);
  });
});
