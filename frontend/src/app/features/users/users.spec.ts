import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api';
import { UserRole } from '../../core/roles';
import { ManagedUser } from '../../core/user-admin.service';
import { Users } from './users';

const user = (over: Partial<ManagedUser>): ManagedUser => ({
  id: 1, username: 'admin', email: 'admin@taskflow.local', fullName: 'Admin User', role: 'Admin', mustChangePassword: false, createdAt: '2026-12-01T09:00:00', ...over,
});

const USERS: ManagedUser[] = [
  user({}),
  user({ id: 2, username: 'asha', email: 'asha@taskflow.local', fullName: 'Asha Rao', role: 'Owner' }),
  user({ id: 3, username: 'ben', email: 'ben@taskflow.local', fullName: 'Ben Carter', role: 'Manager' }),
  user({ id: 4, username: 'chen', email: 'chen@taskflow.local', fullName: 'Chen Li', role: 'Developer', mustChangePassword: true }),
  user({ id: 5, username: 'hr', email: 'hr@taskflow.local', fullName: 'Hana Rivera', role: 'Hr' }),
];

describe('Users page', () => {
  let fixture: ComponentFixture<Users>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const rows = () => [...root().querySelectorAll('tbody tr')];
  const rowFor = (name: string) => rows().find((r) => r.textContent?.includes(name)) as HTMLElement;
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };

  async function setup(actor: { id: number; role: UserRole }): Promise<void> {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify({ id: actor.id, email: 'x@y.z', username: 'x', fullName: 'Me', role: actor.role, mustChangePassword: false }));
    await TestBed.configureTestingModule({
      imports: [Users],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Users);
    fixture.detectChanges();
    http.expectOne(`${API_URL}/users/manage`).flush(USERS);
    await settle();
  }

  afterEach(() => http.verify());

  it('lists every account with role and password status', async () => {
    await setup({ id: 5, role: 'Hr' });
    expect(rows().length).toBe(5);
    expect(rowFor('Chen Li').textContent).toContain('Must change password');
    expect(rowFor('Asha Rao').textContent).toContain('Active');
    expect(root().querySelector('h1')?.textContent).toContain('5');
  });

  it('search filters by name, username or email', async () => {
    await setup({ id: 5, role: 'Hr' });
    const search = root().querySelector('input.search') as HTMLInputElement;
    search.value = 'carter';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Ben Carter');
  });

  // ---------- who can edit whom ----------

  it('HR can change everyone except themselves and Admin accounts', async () => {
    await setup({ id: 5, role: 'Hr' });
    expect(rowFor('Chen Li').querySelector('select')).toBeTruthy();
    expect(rowFor('Ben Carter').querySelector('select')).toBeTruthy();
    expect(rowFor('Hana Rivera').querySelector('select')).toBeNull();   // self
    expect(rowFor('Admin User').querySelector('select')).toBeNull();    // admin
    expect((rowFor('Admin User').querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    expect((rowFor('Chen Li').querySelector('button') as HTMLButtonElement).disabled).toBe(false);
    expect(rowFor('Hana Rivera').textContent).toContain('you');
  });

  it('HR is not offered the Admin role in the dropdown', async () => {
    await setup({ id: 5, role: 'Hr' });
    const options = [...rowFor('Chen Li').querySelectorAll('select option')].map((o) => o.textContent?.trim());
    expect(options).toEqual(['Developer', 'Manager', 'Owner', 'HR']);
  });

  it('an Admin can edit Admin accounts and is offered the Admin role', async () => {
    await setup({ id: 1, role: 'Admin' });
    expect(rowFor('Hana Rivera').querySelector('select')).toBeTruthy();
    expect([...rowFor('Chen Li').querySelectorAll('select option')].map((o) => o.textContent?.trim())).toContain('Admin');
    expect(rowFor('Admin User').querySelector('select')).toBeNull(); // still not their own role
  });

  // ---------- changing a role ----------

  it('changing the dropdown saves the role and confirms', async () => {
    await setup({ id: 5, role: 'Hr' });
    const select = rowFor('Chen Li').querySelector('select') as HTMLSelectElement;
    select.value = 'Manager';
    select.dispatchEvent(new Event('change'));

    const req = http.expectOne(`${API_URL}/users/4/role`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ role: 'Manager' });
    req.flush({ ...USERS[3], role: 'Manager' });
    await settle();

    expect(root().querySelector('.notice')?.textContent).toContain('Chen Li is now Manager');
    expect((rowFor('Chen Li').querySelector('select') as HTMLSelectElement).value).toBe('Manager');
  });

  it('shows the server message and keeps the old role when a change is refused', async () => {
    await setup({ id: 5, role: 'Hr' });
    const select = rowFor('Chen Li').querySelector('select') as HTMLSelectElement;
    select.value = 'Owner';
    select.dispatchEvent(new Event('change'));
    http.expectOne(`${API_URL}/users/4/role`).flush({ message: 'Nope.' }, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(root().querySelector('.notice.err')?.textContent).toContain('Nope.');
    expect((rowFor('Chen Li').querySelector('select') as HTMLSelectElement).value).toBe('Developer');
  });

  // ---------- creating accounts ----------

  it('creating an account adds it to the list and shows the temporary password once', async () => {
    await setup({ id: 5, role: 'Hr' });
    (root().querySelector('header button') as HTMLButtonElement).click();
    await settle();
    expect(root().querySelector('app-create-user-dialog')).toBeTruthy();

    const type = async (sel: string, value: string) => {
      const el = root().querySelector(sel) as HTMLInputElement;
      el.value = value;
      el.dispatchEvent(new Event('input'));
      await settle();
    };
    await type('#fn', 'Maria Garcia');
    await type('#em', 'maria@company.com');
    await type('#pw', 'Temp-Pass-123');
    (root().querySelector('app-create-user-dialog button[type=submit]') as HTMLButtonElement).click();

    http.expectOne(`${API_URL}/users`).flush({ id: 9, username: 'maria.garcia', email: 'maria@company.com', fullName: 'Maria Garcia', role: 'Developer', mustChangePassword: true, createdAt: '2026-12-01T10:00:00' });
    await settle();

    expect(root().querySelector('app-create-user-dialog')).toBeNull();
    expect(rows().length).toBe(6);
    expect(rowFor('Maria Garcia').textContent).toContain('Must change password');
    const notice = root().querySelector('.notice')!.textContent!;
    expect(notice).toContain('Account created for Maria Garcia');
    expect(notice).toContain('Temp-Pass-123');
    expect(notice).toContain('change it when they sign in');

    (root().querySelector('.notice .x') as HTMLButtonElement).click(); // dismissing removes the password from the screen
    await settle();
    expect(root().textContent).not.toContain('Temp-Pass-123');
  });

  // ---------- resetting a password ----------

  it('resetting a password sends the new temporary password and shows it once', async () => {
    await setup({ id: 5, role: 'Hr' });
    (rowFor('Ben Carter').querySelector('button') as HTMLButtonElement).click();
    await settle();
    expect(root().querySelector('app-reset-password-dialog')?.textContent).toContain('Ben Carter');

    const input = root().querySelector('#tp') as HTMLInputElement;
    input.value = 'Reset-Pass-77';
    input.dispatchEvent(new Event('input'));
    await settle();
    (root().querySelector('app-reset-password-dialog button[type=submit]') as HTMLButtonElement).click();

    const req = http.expectOne(`${API_URL}/users/3/reset-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ temporaryPassword: 'Reset-Pass-77' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(root().querySelector('app-reset-password-dialog')).toBeNull();
    expect(rowFor('Ben Carter').textContent).toContain('Must change password');
    expect(root().querySelector('.notice')?.textContent).toContain('Reset-Pass-77');
  });
});
