import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../core/api';
import { Board } from './board';

describe('Board: empty states', () => {
  let fixture: ComponentFixture<Board>;
  let http: HttpTestingController;

  const root = () => fixture.nativeElement as HTMLElement;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Board],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Board);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('tells a user with no project where to create one', async () => {
    http.expectOne(`${API_URL}/projects`).flush([]);
    await settle();
    expect(root().textContent).toContain('not a member of any project');
    expect(root().querySelector('a[href="/issues"]')).toBeTruthy();
  });

  it('tells the user to create a sprint when the project has none', async () => {
    http.expectOne(`${API_URL}/projects`).flush([{ id: 7, key: 'NEW', name: 'New', description: null, memberCount: 1, issueCount: 0, boardId: 3 }]);
    http.expectOne(`${API_URL}/projects/7/sprints`).flush([]);
    await settle();
    expect(root().textContent).toContain('no sprints yet');
  });
});
