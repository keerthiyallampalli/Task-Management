import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { API_URL } from '../../core/api';
import { CreateProjectDialog, suggestProjectKey } from './create-project-dialog';

describe('suggestProjectKey', () => {
  it.each([
    ['Athena Platform', 'AP'],
    ['Website', 'WEBS'],
    ['  my   cool   app  ', 'MCA'],
    ['Q4 Roadmap 2027 Launch', 'QR2L'],
    ['', ''],
    ['!!!', ''],
    ['A really very long project name with many words in it', 'ARVLPNWMWI'], // capped at 10
  ])('suggests %j -> %j', (name, key) => {
    expect(suggestProjectKey(name)).toBe(key);
  });
});

describe('CreateProjectDialog', () => {
  let fixture: ComponentFixture<CreateProjectDialog>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;
  const q = <T extends Element>(sel: string) => root().querySelector(sel) as T;
  const submit = () => q<HTMLButtonElement>('button[type=submit]');

  async function type(selector: string, value: string): Promise<void> {
    const el = q<HTMLInputElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreateProjectDialog],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CreateProjectDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('starts disabled and suggests a key from the name', async () => {
    expect(submit().disabled).toBe(true);
    await type('#pname', 'Athena Platform');
    expect(q<HTMLInputElement>('#pkey').value).toBe('AP');
    expect(submit().disabled).toBe(false);
  });

  it('stops suggesting once the user edits the key, and upper-cases what they type', async () => {
    await type('#pname', 'Athena Platform');
    await type('#pkey', 'athena');
    expect(q<HTMLInputElement>('#pkey').value).toBe('ATHENA');
    await type('#pname', 'Something Else Entirely');
    expect(q<HTMLInputElement>('#pkey').value).toBe('ATHENA'); // not overwritten
  });

  it.each([['1A'], ['A'], ['AB-CD']])('rejects the invalid key %j with a hint and a disabled button', async (key) => {
    await type('#pname', 'Some project');
    await type('#pkey', key);
    expect(root().querySelector('.field-error')?.textContent).toContain('Start with a letter');
    expect(submit().disabled).toBe(true);
  });

  it('posts the project and emits it', async () => {
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    await type('#pname', 'Athena Platform');
    await type('#pkey', 'ATHENA');
    await type('#pdesc', 'Main platform');
    submit().click();

    const req = http.expectOne(`${API_URL}/projects`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ key: 'ATHENA', name: 'Athena Platform', description: 'Main platform' });
    const project = { id: 7, key: 'ATHENA', name: 'Athena Platform', description: 'Main platform', memberCount: 1, issueCount: 0, boardId: 3 };
    req.flush(project);
    expect(created).toHaveBeenCalledWith(project);
  });

  it('sends a null description when it is left blank', async () => {
    await type('#pname', 'Plain');
    submit().click();
    expect(http.expectOne(`${API_URL}/projects`).request.body.description).toBeNull();
  });

  it('shows the server message (e.g. duplicate key) and lets the user retry', async () => {
    await type('#pname', 'Athena');
    await type('#pkey', 'ATHENA');
    submit().click();
    http.expectOne(`${API_URL}/projects`).flush({ message: "Project key 'ATHENA' is already in use." }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(root().querySelector('[role=alert]')?.textContent).toContain('already in use');
    expect(submit().disabled).toBe(false);
  });
});
