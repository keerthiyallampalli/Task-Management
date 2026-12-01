import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { ChangePassword } from './change-password';

const USER = { id: 9, email: 'n@test.local', username: 'newcomer', fullName: 'New Comer', role: 'Developer', mustChangePassword: true };

describe('ChangePassword', () => {
  let fixture: ComponentFixture<ChangePassword>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  const root = () => fixture.nativeElement as HTMLElement;
  const submit = () => root().querySelector('button[type=submit]') as HTMLButtonElement;

  async function type(selector: string, value: string): Promise<void> {
    const el = root().querySelector(selector) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function fill(current: string, next: string, again: string): Promise<void> {
    await type('#cur', current);
    await type('#new', next);
    await type('#again', again);
  }

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 'temp-token');
    localStorage.setItem('taskflow_user', JSON.stringify(USER));
    await TestBed.configureTestingModule({
      imports: [ChangePassword],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChangePassword);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('greets the person by name and explains why', () => {
    expect(root().textContent).toContain('New Comer');
    expect(root().textContent).toContain('temporary password');
  });

  it('keeps Save disabled until everything is filled in, 8+ characters long and the repeat matches', async () => {
    expect(submit().disabled).toBe(true);
    await fill('Temp-1234', 'short', 'short');
    expect(submit().disabled).toBe(true); // under 8 characters
    await fill('Temp-1234', 'My-Own-Pass-9', 'different-9');
    expect(submit().disabled).toBe(true);
    expect(root().textContent).toContain('do not match');
    await fill('Temp-1234', 'My-Own-Pass-9', 'My-Own-Pass-9');
    expect(submit().disabled).toBe(false);
  });

  it('saves the new password and continues to the app', async () => {
    await fill('Temp-1234', 'My-Own-Pass-9', 'My-Own-Pass-9');
    submit().click();

    const req = http.expectOne(`${API_URL}/auth/change-password`);
    expect(req.request.body).toEqual({ currentPassword: 'Temp-1234', newPassword: 'My-Own-Pass-9' });
    req.flush({ token: 'real-token', expiresAt: '2030-01-01', user: { ...USER, mustChangePassword: false } });

    expect(localStorage.getItem('taskflow_token')).toBe('real-token');
    expect(navigate).toHaveBeenCalledWith('/issues');
  });

  it('shows the server message when the temporary password is wrong', async () => {
    await fill('wrong-temp', 'My-Own-Pass-9', 'My-Own-Pass-9');
    submit().click();
    http.expectOne(`${API_URL}/auth/change-password`).flush({ message: 'The current password is incorrect.' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(root().querySelector('[role=alert]')?.textContent).toContain('current password is incorrect');
    expect(submit().disabled).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('lets the person sign out instead', () => {
    (root().querySelector('.alt a') as HTMLElement).click();
    expect(localStorage.getItem('taskflow_token')).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
