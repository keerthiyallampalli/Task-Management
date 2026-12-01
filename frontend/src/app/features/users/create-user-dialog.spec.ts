import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { UserRole } from '../../core/roles';
import { CreateUserDialog, suggestUsername } from './create-user-dialog';

describe('suggestUsername', () => {
  it.each([
    ['Maria Garcia', 'maria.garcia'],
    ['  Ben   Carter  ', 'ben.carter'],
    ['Zoë O\'Neil', 'zo.oneil'],
    ['Single', 'single'],
    ['', ''],
  ])('%j -> %j', (name, username) => expect(suggestUsername(name)).toBe(username));
});

describe('CreateUserDialog', () => {
  let fixture: ComponentFixture<CreateUserDialog>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const q = <T extends Element>(sel: string) => root().querySelector(sel) as T;
  const submit = () => q<HTMLButtonElement>('button[type=submit]');

  async function setup(actor: UserRole): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [CreateUserDialog],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CreateUserDialog);
    fixture.componentRef.setInput('actorRole', actor);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function type(selector: string, value: string): Promise<void> {
    const el = q<HTMLInputElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('HR is offered every role except Admin', async () => {
    await setup('Hr');
    const options = [...root().querySelectorAll('#role option')].map((o) => o.textContent?.trim());
    expect(options).toEqual(['Developer', 'Manager', 'Owner', 'HR']);
  });

  it('an Admin is offered Admin as well', async () => {
    await setup('Admin');
    expect([...root().querySelectorAll('#role option')].map((o) => o.textContent?.trim())).toContain('Admin');
  });

  it('suggests a username from the name and pre-fills a temporary password', async () => {
    await setup('Hr');
    await type('#fn', 'Maria Garcia');
    expect(q<HTMLInputElement>('#un').value).toBe('maria.garcia');
    expect(q<HTMLInputElement>('#pw').value.length).toBeGreaterThanOrEqual(8);
  });

  it('Generate replaces the temporary password', async () => {
    await setup('Hr');
    const before = q<HTMLInputElement>('#pw').value;
    (root().querySelector('.pw-row button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(q<HTMLInputElement>('#pw').value).not.toBe(before);
  });

  it('shows what the chosen role can do', async () => {
    await setup('Hr');
    expect(root().querySelector('.role-hint')?.textContent).toContain('Works on issues');
  });

  it('posts the account with the chosen role and hands the password back to the page', async () => {
    await setup('Hr');
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);

    await type('#fn', 'Maria Garcia');
    await type('#em', 'maria@company.com');
    await type('#pw', 'Temp-Pass-123');
    const role = q<HTMLSelectElement>('#role');
    role.value = 'Manager';
    role.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    submit().click();

    const req = http.expectOne(`${API_URL}/users`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      fullName: 'Maria Garcia', username: 'maria.garcia', email: 'maria@company.com', role: 'Manager', temporaryPassword: 'Temp-Pass-123',
    });
    const user = { id: 11, username: 'maria.garcia', email: 'maria@company.com', fullName: 'Maria Garcia', role: 'Manager', mustChangePassword: true, createdAt: '2026-12-01T00:00:00' };
    req.flush(user);
    expect(created).toHaveBeenCalledWith({ user, temporaryPassword: 'Temp-Pass-123' });
  });

  it('shows the server message (for example a duplicate email) and lets HR fix it', async () => {
    await setup('Hr');
    await type('#fn', 'Maria Garcia');
    await type('#em', 'maria@company.com');
    submit().click();
    http.expectOne(`${API_URL}/users`).flush({ message: 'Email is already registered.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(root().querySelector('[role=alert]')?.textContent).toContain('already registered');
    expect(submit().disabled).toBe(false);
  });

  it('cannot be submitted while required fields are empty', async () => {
    await setup('Hr');
    expect(submit().disabled).toBe(true);
  });
});
