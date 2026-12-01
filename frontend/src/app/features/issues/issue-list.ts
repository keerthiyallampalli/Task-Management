import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { IssueService, ProjectService } from '../../core/issue.service';
import { ISSUE_STATES, IssueListItem, IssueState, Project, STATE_LABELS } from '../../core/models';
import { CreateProjectDialog } from '../projects/create-project-dialog';
import { CreateIssueDialog } from './create-issue-dialog';

interface Preset {
  id: string;
  label: string;
  params: Record<string, string | boolean>;
}

const PRESETS: Preset[] = [
  { id: 'all', label: 'All my issues', params: { reporter: 'me' } }, // only issues I created
  { id: 'assigned', label: 'Assigned to me', params: { assignee: 'me' } },
  { id: 'reported', label: 'Reported by me', params: { reporter: 'me' } },
  { id: 'commented', label: 'Commented by me', params: { commentedByMe: true } },
  { id: 'starred', label: 'Starred', params: { starred: true } },
];

@Component({
  selector: 'app-issue-list',
  imports: [FormsModule, RouterLink, CreateIssueDialog, CreateProjectDialog],
  template: `
    <div class="layout">
      <aside class="side">
        <h3>Saved searches</h3>
        @for (p of presets; track p.id) {
          <button class="preset" [class.active]="preset().id === p.id" (click)="selectPreset(p)">{{ p.label }}</button>
        }
        <h3 class="proj-head">Projects
          @if (auth.canCreateProjects()) { <button class="add" (click)="showCreateProject.set(true)" aria-label="New project">+ New</button> }
        </h3>
        <button class="preset" [class.active]="projectId() === null" (click)="setProject(null)">All projects</button>
        @for (pr of projects(); track pr.id) {
          <button class="preset" [class.active]="projectId() === pr.id" (click)="setProject(pr.id)">
            {{ pr.key }} <span class="count">{{ pr.issueCount }}</span>
          </button>
        }
      </aside>

      <section class="main">
        <header class="top">
          <div>
            <h1>Issues <span class="total">{{ total() }}</span></h1>
            <div class="sub">{{ preset().label }}</div>
          </div>
          <button class="btn primary" (click)="showCreate.set(true)" [disabled]="!projects().length"
                  [title]="projects().length ? '' : 'Create a project first'">New issue</button>
        </header>

        <div class="filters">
          <input class="input search" type="search" placeholder="Search text or ATHENA-12…" [ngModel]="q()" (ngModelChange)="onSearch($event)" />
          <select class="input" [ngModel]="state()" (ngModelChange)="setState($event)" aria-label="Filter by state">
            <option [ngValue]="''">Any state</option>
            @for (s of states; track s) { <option [value]="s">{{ labels[s] }}</option> }
          </select>
          <select class="input" [ngModel]="sort()" (ngModelChange)="setSort($event)" aria-label="Sort by">
            <option value="updated">Sort: Updated</option>
            <option value="created">Sort: Created</option>
            <option value="priority">Sort: Priority</option>
            <option value="state">Sort: State</option>
          </select>
        </div>

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <div class="table-wrap">
          <table>
            <thead>
              <tr><th class="c-star"></th><th class="c-id">ID</th><th>Summary</th><th class="c-state">State</th><th class="c-asg">Assignee</th><th class="c-pri">Priority</th><th class="c-spr">Sprint</th></tr>
            </thead>
            <tbody>
              @for (i of items(); track i.id) {
                <tr (click)="open(i)">
                  <td class="c-star">
                    <button class="star" [class.on]="i.isStarred" (click)="toggleStar($event, i)" [attr.aria-label]="i.isStarred ? 'Unstar' : 'Star'">{{ i.isStarred ? '★' : '☆' }}</button>
                  </td>
                  <td class="c-id"><a [routerLink]="['/issues', i.id]" (click)="$event.stopPropagation()">{{ i.key }}</a></td>
                  <td class="sum"><span class="type-chip" [class]="'type-chip type-' + i.type" [title]="i.type">{{ i.type[0] }}</span> {{ i.title }}</td>
                  <td><span class="badge" [class]="'badge state-' + i.state">{{ labels[i.state] }}</span></td>
                  <td>{{ i.assigneeName ?? '—' }}</td>
                  <td [class]="'prio-' + i.priority">{{ i.priority }}</td>
                  <td>{{ i.sprintName ?? '—' }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="7" class="empty">
                    @if (loading()) {
                      Loading…
                    } @else if (projectsLoaded() && !projects().length) {
                      <p class="empty-title">You are not a member of any project yet.</p>
                      @if (auth.canCreateProjects()) {
                        <p>Create a project to start adding issues, planning sprints and logging time.</p>
                        <button class="btn primary" (click)="showCreateProject.set(true)">Create your first project</button>
                      } @else {
                        <p>Ask a Manager or Owner to add you to a project. It will appear here as soon as they do.</p>
                      }
                    } @else {
                      No issues match this search.
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <footer class="pager">
          <span>{{ rangeText() }}</span>
          <div>
            <button class="btn" (click)="goto(page() - 1)" [disabled]="page() <= 1">Prev</button>
            <button class="btn" (click)="goto(page() + 1)" [disabled]="page() >= pages()">Next</button>
          </div>
        </footer>
      </section>
    </div>

    @if (showCreateProject()) {
      <app-create-project-dialog (closed)="showCreateProject.set(false)" (created)="onProjectCreated($event)" />
    }

    @if (showCreate()) {
      <app-create-issue-dialog
        [projects]="projects()"
        [defaultProjectId]="projectId()"
        (closed)="showCreate.set(false)"
        (created)="onCreated($event.id)" />
    }
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 230px 1fr; min-height: 100%; }
    .side { padding: 20px 14px; border-right: 1px solid #2b2a3a; background: #1f1e2b; }
    .side h3 { margin: 18px 8px 8px; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #8b87a8; }
    .side h3:first-child { margin-top: 0; }
    .proj-head { display: flex; justify-content: space-between; align-items: center; }
    .add { background: none; border: 1px solid #4a4766; border-radius: 6px; color: #cfc8ff; font-size: 11px; padding: 2px 8px; cursor: pointer; text-transform: none; letter-spacing: 0; }
    .add:hover { background: rgba(255,255,255,.08); }
    .empty-title { font-size: 16px; color: #e8e6f2; margin: 0 0 6px; }
    .empty p { margin: 0 0 14px; }
    .preset { display: flex; justify-content: space-between; width: 100%; text-align: left; padding: 9px 10px; margin: 2px 0;
      border: 0; border-radius: 8px; background: none; color: #d6d2ee; font-size: 14px; cursor: pointer; }
    .preset:hover { background: rgba(255,255,255,.05); }
    .preset.active { background: #3a3566; color: #fff; }
    .count { color: #8b87a8; }
    .main { padding: 24px 28px; min-width: 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 24px; }
    .total { font-size: 15px; color: #8b87a8; font-weight: 400; margin-left: 6px; }
    .sub { color: #8b87a8; font-size: 13px; margin-top: 2px; }
    .filters { display: flex; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
    .search { flex: 1; min-width: 220px; }
    .filters select.input { width: auto; }
    .error { margin-bottom: 12px; padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    .table-wrap { border: 1px solid #2f2e42; border-radius: 10px; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th { text-align: left; padding: 10px 12px; font-size: 12px; color: #8b87a8; font-weight: 600; background: #201f2d; position: sticky; top: 0; }
    td { padding: 10px 12px; border-top: 1px solid #2b2a3a; }
    tbody tr { cursor: pointer; }
    tbody tr:hover { background: rgba(255,255,255,.04); }
    .c-star { width: 36px; } .c-id { width: 96px; white-space: nowrap; } .c-state { width: 130px; white-space: nowrap; }
    .c-asg { width: 130px; white-space: nowrap; } .c-pri { width: 76px; } .c-spr { width: 84px; white-space: nowrap; }
    table { min-width: 760px; }
    .c-id a { color: #a78bfa; text-decoration: none; font-weight: 600; }
    .sum { min-width: 280px; }
    .sum .type-chip { margin-right: 6px; vertical-align: middle; }
    .star { background: none; border: 0; cursor: pointer; font-size: 17px; color: #6f6b8c; }
    .star.on { color: #ffc83d; }
    .empty { text-align: center; color: #8b87a8; padding: 30px; cursor: default; }
    .pager { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; color: #8b87a8; font-size: 13px; }
    .pager .btn { margin-left: 8px; padding: 6px 14px; }
    @media (max-width: 800px) { .layout { grid-template-columns: 1fr; } .side { display: none; } }
  `,
})
export class IssueList implements OnInit {
  private api = inject(IssueService);
  private projectApi = inject(ProjectService);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected presets = PRESETS;
  protected states = ISSUE_STATES;
  protected labels = STATE_LABELS;

  protected projects = signal<Project[]>([]);
  protected items = signal<IssueListItem[]>([]);
  protected total = signal(0);
  protected page = signal(1);
  protected pageSize = 15;
  protected loading = signal(false);
  protected error = signal('');
  protected showCreate = signal(false);
  protected showCreateProject = signal(false);
  protected projectsLoaded = signal(false);

  protected preset = signal<Preset>(PRESETS[0]);
  protected projectId = signal<number | null>(null);
  protected state = signal<IssueState | ''>('');
  protected sort = signal('updated');
  protected q = signal('');
  private searchTimer?: ReturnType<typeof setTimeout>;

  protected pages = () => Math.max(1, Math.ceil(this.total() / this.pageSize));
  protected rangeText = () => {
    if (!this.total()) return '0 issues';
    const from = (this.page() - 1) * this.pageSize + 1;
    return `${from}–${Math.min(this.total(), from + this.pageSize - 1)} of ${this.total()}`;
  };

  ngOnInit(): void {
    this.projectApi.projects().subscribe({
      next: (p) => { this.projects.set(p); this.projectsLoaded.set(true); },
      error: () => this.projectsLoaded.set(true),
    });
    this.load();
  }

  protected onProjectCreated(project: Project): void {
    this.showCreateProject.set(false);
    this.projects.update((list) => [...list, project].sort((a, b) => a.name.localeCompare(b.name)));
    this.setProject(project.id);
  }

  protected selectPreset(p: Preset): void { this.preset.set(p); this.page.set(1); this.load(); }
  protected setProject(id: number | null): void { this.projectId.set(id); this.page.set(1); this.load(); }
  protected setState(s: IssueState | ''): void { this.state.set(s); this.page.set(1); this.load(); }
  protected setSort(s: string): void { this.sort.set(s); this.page.set(1); this.load(); }
  protected goto(p: number): void { this.page.set(Math.min(Math.max(1, p), this.pages())); this.load(); }

  protected onSearch(text: string): void {
    this.q.set(text);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.page.set(1); this.load(); }, 300);
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .list({
        ...this.preset().params,
        projectId: this.projectId(),
        state: this.state(),
        q: this.q(),
        sort: this.sort(),
        page: this.page(),
        pageSize: this.pageSize,
      })
      .subscribe({
        next: (r) => { this.items.set(r.items); this.total.set(r.total); this.loading.set(false); },
        error: () => { this.loading.set(false); this.error.set('Could not load issues.'); },
      });
  }

  protected open(i: IssueListItem): void { this.router.navigate(['/issues', i.id]); }

  protected toggleStar(ev: Event, i: IssueListItem): void {
    ev.stopPropagation();
    this.api.toggleStar(i.id).subscribe((r) =>
      this.items.update((list) => list.map((x) => (x.id === i.id ? { ...x, isStarred: r.isStarred } : x))),
    );
  }

  protected onCreated(id: number): void {
    this.showCreate.set(false);
    this.router.navigate(['/issues', id]);
  }
}
