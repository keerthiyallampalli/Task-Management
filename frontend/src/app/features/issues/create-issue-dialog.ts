import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatDuration, parseDuration } from '../../core/duration';
import { IssueService, ProjectService } from '../../core/issue.service';
import {
  ISSUE_PRIORITIES,
  ISSUE_TYPES,
  IssueDetail,
  IssuePriority,
  IssueType,
  Project,
  Sprint,
  UserSummary,
} from '../../core/models';

@Component({
  selector: 'app-create-issue-dialog',
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="closed.emit()" (keydown.escape)="closed.emit()">
      <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="submit()" #f="ngForm" role="dialog" aria-label="Create issue">
        <header>
          <h2>New issue</h2>
          <button type="button" class="x" (click)="closed.emit()" aria-label="Close">&times;</button>
        </header>

        <div class="grid">
          <div class="field">
            <label for="proj">Project</label>
            <select id="proj" name="proj" [ngModel]="projectId()" (ngModelChange)="onProject($event)" required>
              @for (p of projects(); track p.id) { <option [ngValue]="p.id">{{ p.key }} - {{ p.name }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="type">Type</label>
            <select id="type" name="type" [(ngModel)]="type">
              @for (t of types; track t) { <option [value]="t">{{ t }}</option> }
            </select>
          </div>

          <div class="field span2">
            <label for="title">Summary</label>
            <input id="title" name="title" [(ngModel)]="title" required maxlength="250" placeholder="What needs to be done?" />
          </div>
          <div class="field span2">
            <label for="desc">Description</label>
            <textarea id="desc" name="desc" [(ngModel)]="description" placeholder="Add details (optional)"></textarea>
          </div>

          <div class="field">
            <label for="prio">Priority</label>
            <select id="prio" name="prio" [(ngModel)]="priority">
              @for (p of priorities; track p) { <option [value]="p">{{ p }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="asg">Assignee</label>
            <select id="asg" name="asg" [(ngModel)]="assigneeId">
              <option [ngValue]="null">Unassigned</option>
              @for (m of members(); track m.id) { <option [ngValue]="m.id">{{ m.fullName }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="spr">Sprint</label>
            <select id="spr" name="spr" [(ngModel)]="sprintId">
              <option [ngValue]="null">No sprint</option>
              @for (s of sprints(); track s.id) { <option [ngValue]="s.id">{{ s.name }} ({{ s.status }})</option> }
            </select>
          </div>
          <div class="field">
            <label for="est">Estimate (e.g. 1h 30m)</label>
            <input id="est" name="est" [(ngModel)]="estimate" placeholder="2h" />
            @if (estimateInvalid()) { <span class="field-error">Use formats like 90m, 2h, 1h 30m, 1d.</span> }
          </div>
          <div class="field">
            <label for="due">Due date</label>
            <input id="due" name="due" type="date" [(ngModel)]="dueDate" />
          </div>
        </div>

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <footer>
          <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="f.invalid || busy() || estimateInvalid() || !projectId()">
            {{ busy() ? 'Creating…' : 'Create issue' }}
          </button>
        </footer>
      </form>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; background: rgba(8, 6, 18, .65); display: grid; place-items: center; padding: 16px; z-index: 50; }
    .dialog { width: 100%; max-width: 640px; max-height: 92vh; overflow: auto; background: #232231;
      border: 1px solid #34324a; border-radius: 14px; padding: 22px 24px; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
    h2 { margin: 0; font-size: 20px; }
    .x { background: none; border: 0; color: #a9a5c4; font-size: 26px; cursor: pointer; line-height: 1; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .span2 { grid-column: span 2; }
    .error { margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
    @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } .span2 { grid-column: span 1; } }
  `,
})
export class CreateIssueDialog implements OnInit {
  private issues = inject(IssueService);
  private projectApi = inject(ProjectService);

  readonly projects = input.required<Project[]>();
  readonly defaultProjectId = input<number | null>(null);
  readonly defaultSprintId = input<number | null>(null);
  readonly created = output<IssueDetail>();
  readonly closed = output<void>();

  protected types = ISSUE_TYPES;
  protected priorities = ISSUE_PRIORITIES;

  protected projectId = signal<number | null>(null);
  protected members = signal<UserSummary[]>([]);
  protected sprints = signal<Sprint[]>([]);
  protected busy = signal(false);
  protected error = signal('');

  protected title = '';
  protected description = '';
  protected type: IssueType = 'Task';
  protected priority: IssuePriority = 'Normal';
  protected assigneeId: number | null = null;
  protected sprintId: number | null = null;
  protected estimate = '';
  protected dueDate = '';

  ngOnInit(): void {
    const initial = this.defaultProjectId() ?? this.projects()[0]?.id ?? null;
    if (initial) this.onProject(initial);
  }

  protected estimateInvalid(): boolean {
    return this.estimate.trim() !== '' && parseDuration(this.estimate) === null;
  }

  protected onProject(id: number): void {
    this.projectId.set(id);
    this.assigneeId = null;
    this.sprintId = null;
    this.projectApi.members(id).subscribe((m) => this.members.set(m));
    this.projectApi.sprints(id).subscribe((s) => {
      this.sprints.set(s);
      const preferred = this.defaultSprintId();
      this.sprintId = s.find((x) => x.id === preferred)?.id ?? s.find((x) => x.status === 'Active')?.id ?? null;
    });
  }

  protected submit(): void {
    const projectId = this.projectId();
    if (!projectId || this.estimateInvalid()) return;
    this.busy.set(true);
    this.error.set('');
    this.issues
      .create(projectId, {
        title: this.title.trim(),
        description: this.description.trim() || null,
        type: this.type,
        priority: this.priority,
        assigneeId: this.assigneeId,
        sprintId: this.sprintId,
        estimateMinutes: parseDuration(this.estimate),
        dueDate: this.dueDate || null,
      })
      .subscribe({
        next: (issue) => this.created.emit(issue),
        error: (e: HttpErrorResponse) => {
          this.busy.set(false);
          this.error.set(e.error?.message ?? 'Could not create the issue.');
        },
      });
  }

  protected readonly formatDuration = formatDuration;
}
