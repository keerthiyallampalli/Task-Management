import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from './api';
import { UserRole } from './roles';
import { Shell } from './shell';

const stored = (role: UserRole) => ({ id: 1, email: 'a@b.c', username: 'u', fullName: 'Maria Garcia', role, mustChangePassword: false });

function render(role: UserRole): { fixture: ComponentFixture<Shell>; http: HttpTestingController } {
  localStorage.clear();
  localStorage.setItem('taskflow_token', 't');
  localStorage.setItem('taskflow_user', JSON.stringify(stored(role)));
  TestBed.configureTestingModule({ imports: [Shell], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  const fixture = TestBed.createComponent(Shell);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne(`${API_URL}/auth/me`).flush(stored(role)); // the profile refresh on load
  fixture.detectChanges();
  return { fixture, http };
}

const links = (el: HTMLElement) => [...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim().replace(/^\S+\s+/, '') ?? '');

describe('Shell navigation by role', () => {
  it.each<[UserRole, string[]]>([
    ['Developer', ['Issues', 'Agile Boards', 'Timesheets']],
    ['Manager', ['Issues', 'Agile Boards', 'Timesheets']],
    ['Owner', ['Issues', 'Agile Boards', 'Timesheets']],
    ['Hr', ['Users']],
    ['Admin', ['Issues', 'Agile Boards', 'Timesheets', 'Users']],
  ])('%s sees %j', (role, expected) => {
    const { fixture } = render(role);
    expect(links(fixture.nativeElement)).toEqual(expected);
  });

  it("shows the person's name, initials and role label", () => {
    const el = render('Hr').fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.uname')?.textContent).toContain('Maria Garcia');
    expect(el.querySelector('.avatar')?.textContent).toContain('MG');
    expect(el.querySelector('.role')?.textContent?.trim()).toBe('HR');
  });

  it('follows a role change made by HR since the last sign-in (menu and label update after the profile refresh)', () => {
    localStorage.clear();
    localStorage.setItem('taskflow_token', 't');
    localStorage.setItem('taskflow_user', JSON.stringify(stored('Manager'))); // what this browser remembers
    TestBed.configureTestingModule({ imports: [Shell], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.role')?.textContent?.trim()).toBe('Manager');

    // the server says HR has since made this person HR
    TestBed.inject(HttpTestingController).expectOne(`${API_URL}/auth/me`).flush(stored('Hr'));
    fixture.detectChanges();

    expect(el.querySelector('.role')?.textContent?.trim()).toBe('HR');
    expect(links(el)).toEqual(['Users']);
    expect(JSON.parse(localStorage.getItem('taskflow_user')!).role).toBe('Hr');
  });
});
