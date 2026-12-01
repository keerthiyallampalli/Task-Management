import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { Login } from './login';

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  const root = () => fixture.nativeElement as HTMLElement;
  const submitButton = () => root().querySelector('button[type=submit]') as HTMLButtonElement;

  async function type(selector: string, value: string): Promise<void> {
    const input = root().querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    await fixture.whenStable(); // template-driven form controls register asynchronously
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('disables Sign in until both fields are filled', async () => {
    expect(submitButton().disabled).toBe(true);
    await type('#id', 'asha');
    expect(submitButton().disabled).toBe(true);
    await type('#pw', 'secret');
    expect(submitButton().disabled).toBe(false);
  });

  it('submits credentials and navigates home on success', async () => {
    await type('#id', 'asha');
    await type('#pw', 'secret');
    submitButton().click();

    const req = http.expectOne(`${API_URL}/auth/login`);
    expect(req.request.body).toEqual({ emailOrUsername: 'asha', password: 'secret' });
    req.flush({ token: 't', expiresAt: '2030-01-01', user: { id: 2, email: 'a@b.c', username: 'asha', fullName: 'Asha Rao', role: 'Member' } });

    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('shows the server message and re-enables the button after a failed login', async () => {
    await type('#id', 'asha');
    await type('#pw', 'wrong');
    submitButton().click();
    http.expectOne(`${API_URL}/auth/login`).flush({ message: 'Invalid credentials.' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(root().querySelector('[role=alert]')?.textContent).toContain('Invalid credentials.');
    expect(submitButton().disabled).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows a friendly message when the server is unreachable', async () => {
    await type('#id', 'asha');
    await type('#pw', 'secret');
    submitButton().click();
    http.expectOne(`${API_URL}/auth/login`).error(new ProgressEvent('error'));
    fixture.detectChanges();

    expect(root().querySelector('[role=alert]')?.textContent).toContain('Cannot reach the server');
  });

  it('links to the registration page', () => {
    expect(root().querySelector('a[href="/register"]')).toBeTruthy();
  });
});
