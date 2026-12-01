import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { formatDuration, parseDuration } from '../../core/duration';
import { IssueService, ProjectService } from '../../core/issue.service';
import {
  ISSUE_PRIORITIES,
  ISSUE_STATES,
  ISSUE_TYPES,
  IssueComment,
  IssueDetail as IssueDetailModel,
  IssuePriority,
  IssueState,
  IssueType,
  STATE_LABELS,
  Sprint,
  UserSummary,
} from '../../core/models';
import { TimesheetService, WorkItem } from '../../core/timesheet.service';
import { LogTimeDialog } from '../timesheets/log-time-dialog';

@Component({
  selector: 'app-issue-detail',
  imports: [FormsModule, RouterLink, DatePipe, LogTimeDialog],
  template: `
    <div class="page">
      <a routerLink="/issues" class="back">&larr; Issues</a>

      @if (loadError()) {
        <div class="error">{{ loadError() }}</div>
      } @else if (issue(); as i) {
        <header class="head">
          <div class="keyline">
            <span class="type-chip" [class]="'type-chip type-' + i.type">{{ i.type[0] }}</span>
            <span class="key">{{ i.key }}</span>
            <button class="star" [class.on]="i.isStarred" (click)="toggleStar()" aria-label="Toggle star">{{ i.isStarred ? '★' : '☆' }}</button>
          </div>
          <input class="title" name="title" [(ngModel)]="title" maxlength="250" aria-label="Summary" />
        </header>

        <div class="cols">
          <div class="left">
            <div class="field">
              <label for="desc">Description</label>
              <textarea id="desc" [(ngModel)]="description" rows="8" placeholder="No description"></textarea>
            </div>

            <h3 class="with-action">
              Spent time ({{ fmt(spent()) }})
              <button class="btn small" (click)="showLog.set(true)">Log time</button>
            </h3>
            @for (w of workItems(); track w.id) {
              <div class="work">
                <span class="wd">{{ w.workDate | date: 'MMM d' }}</span>
                <span class="wu">{{ w.userName }}</span>
                <span class="wt">{{ w.workType }}</span>
                <span class="wdesc">{{ w.description }}</span>
                <strong>{{ fmt(w.durationMinutes) }}</strong>
              </div>
            } @empty {
              <p class="muted">No time logged yet.</p>
            }

            <h3>Comments ({{ comments().length }})</h3>
            @for (c of comments(); track c.id) {
              <div class="comment">
                <div class="meta">
                  <strong>{{ c.authorName }}</strong>
                  <span>{{ c.createdAt | date: 'medium' }}</span>
                  @if (c.authorId === auth.user()?.id) { <button class="link" (click)="removeComment(c.id)">Delete</button> }
                </div>
                <p>{{ c.body }}</p>
              </div>
            } @empty {
              <p class="muted">No comments yet.</p>
            }
            <div class="field new-comment">
              <textarea [(ngModel)]="newComment" rows="3" placeholder="Write a comment…" aria-label="New comment"></textarea>
              <div><button class="btn primary" (click)="addComment()" [disabled]="!newComment.trim()">Comment</button></div>
            </div>
          </div>

          <aside class="right">
            <div class="field">
              <label for="state">State</label>
              <select id="state" [(ngModel)]="state">
                @for (s of states; track s) { <option [value]="s">{{ labels[s] }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="asg">Assignee</label>
              <select id="asg" [(ngModel)]="assigneeId">
                <option [ngValue]="null">Unassigned</option>
                @for (m of members(); track m.id) { <option [ngValue]="m.id">{{ m.fullName }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="prio">Priority</label>
              <select id="prio" [(ngModel)]="priority">
                @for (p of priorities; track p) { <option [value]="p">{{ p }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="type">Type</label>
              <select id="type" [(ngModel)]="type">
                @for (t of types; track t) { <option [value]="t">{{ t }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="spr">Sprint</label>
              <select id="spr" [(ngModel)]="sprintId">
                <option [ngValue]="null">No sprint</option>
                @for (s of sprints(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="est">Estimate</label>
              <input id="est" [(ngModel)]="estimate" placeholder="e.g. 2h 30m" />
              @if (estimateInvalid()) { <span class="field-error">Use formats like 90m, 2h, 1h 30m.</span> }
            </div>
            <div class="field">
              <label for="due">Due date</label>
              <input id="due" type="date" [(ngModel)]="dueDate" />
            </div>

            <dl class="facts">
              <dt>Spent time</dt><dd>{{ fmt(spent()) }}</dd>
              <dt>Reporter</dt><dd>{{ i.reporterName }}</dd>
              <dt>Created</dt><dd>{{ i.createdAt | date: 'medium' }}</dd>
              <dt>Updated</dt><dd>{{ i.updatedAt | date: 'medium' }}</dd>
            </dl>

            @if (saveError()) { <div class="error">{{ saveError() }}</div> }
            @if (saved()) { <div class="ok">Saved</div> }
            <div class="actions">
              <button class="btn primary" (click)="save()" [disabled]="saving() || !title.trim() || estimateInvalid()">{{ saving() ? 'Saving…' : 'Save changes' }}</button>
              <button class="btn danger" (click)="remove()">Delete</button>
            </div>
          </aside>
        </div>
      } @else {
        <p class="muted">Loading…</p>
      }
    </div>

    @if (showLog() && issue(); as i) {
      <app-log-time-dialog
        [fixedIssue]="{ id: i.id, key: i.key, title: i.title }"
        (saved)="onLogged()"
        (closed)="showLog.set(false)" />
    }
  `,
  styles: `
    .page { padding: 24px 32px; max-width: 1100px; }
    .back { color: #a78bfa; text-decoration: none; font-size: 14px; }
    .head { margin: 14px 0 20px; }
    .keyline { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    .key { color: #a78bfa; font-weight: 700; font-size: 15px; }
    .star { background: none; border: 0; cursor: pointer; font-size: 19px; color: #6f6b8c; }
    .star.on { color: #ffc83d; }
    .title { width: 100%; font-size: 24px; font-weight: 600; padding: 8px 10px; border-radius: 8px;
      background: transparent; border: 1px solid transparent; color: #fff; outline: none; }
    .title:hover, .title:focus { border-color: #3d3b57; background: #1b1a24; }
    .cols { display: grid; grid-template-columns: 1fr 300px; gap: 28px; }
    h3 { margin: 26px 0 10px; font-size: 16px; }
    .comment { padding: 12px 14px; border: 1px solid #2f2e42; border-radius: 10px; margin-bottom: 10px; background: #201f2d; }
    .meta { display: flex; gap: 10px; align-items: center; font-size: 13px; color: #8b87a8; }
    .meta strong { color: #e8e6f2; }
    .comment p { margin: 8px 0 0; white-space: pre-wrap; }
    .new-comment { margin-top: 12px; gap: 10px; }
    .muted { color: #8b87a8; }
    .with-action { display: flex; align-items: center; justify-content: space-between; }
    .btn.small { padding: 5px 12px; font-size: 13px; }
    .work { display: grid; grid-template-columns: 60px 110px 110px 1fr auto; gap: 10px; align-items: center; padding: 8px 12px;
      border: 1px solid #2f2e42; border-radius: 8px; margin-bottom: 6px; background: #201f2d; font-size: 13px; }
    .wd, .wt { color: #8b87a8; } .wdesc { color: #c9c5e0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .link { background: none; border: 0; color: #ff9db3; cursor: pointer; margin-left: auto; font-size: 13px; }
    .right { display: flex; flex-direction: column; gap: 14px; }
    .facts { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; font-size: 13px; margin: 6px 0; }
    .facts dt { color: #8b87a8; } .facts dd { margin: 0; }
    .actions { display: flex; gap: 10px; }
    .error { padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    .ok { padding: 8px 12px; border-radius: 8px; background: #1d4a38; color: #9df0c8; font-size: 14px; }
    @media (max-width: 860px) { .cols { grid-template-columns: 1fr; } .page { padding: 16px; } }
  `,
})
export class IssueDetail implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(IssueService);
  private projectApi = inject(ProjectService);
  private timesheets = inject(TimesheetService);
  protected auth = inject(AuthService);

  protected states = ISSUE_STATES;
  protected priorities = ISSUE_PRIORITIES;
  protected types = ISSUE_TYPES;
  protected labels = STATE_LABELS;
  protected fmt = formatDuration;

  protected issue = signal<IssueDetailModel | null>(null);
  protected members = signal<UserSummary[]>([]);
  protected sprints = signal<Sprint[]>([]);
  protected comments = signal<IssueComment[]>([]);
  protected workItems = signal<WorkItem[]>([]);
  protected showLog = signal(false);
  protected spent = computed(() => this.workItems().reduce((s, w) => s + w.durationMinutes, 0));
  protected loadError = signal('');
  protected saveError = signal('');
  protected saving = signal(false);
  protected saved = signal(false);

  // editable copy
  protected title = '';
  protected description = '';
  protected state: IssueState = 'Open';
  protected priority: IssuePriority = 'Normal';
  protected type: IssueType = 'Task';
  protected assigneeId: number | null = null;
  protected sprintId: number | null = null;
  protected estimate = '';
  protected dueDate = '';
  protected newComment = '';

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.get(id).subscribe({
      next: (i) => {
        this.apply(i);
        this.projectApi.members(i.projectId).subscribe((m) => this.members.set(m));
        this.projectApi.sprints(i.projectId).subscribe((s) => this.sprints.set(s));
        this.api.comments(id).subscribe((c) => this.comments.set(c));
        this.loadWork(id);
      },
      error: (e: HttpErrorResponse) =>
        this.loadError.set(e.status === 404 ? 'Issue not found.' : e.status === 403 ? 'You do not have access to this issue.' : 'Could not load the issue.'),
    });
  }

  private apply(i: IssueDetailModel): void {
    this.issue.set(i);
    this.title = i.title;
    this.description = i.description ?? '';
    this.state = i.state;
    this.priority = i.priority;
    this.type = i.type;
    this.assigneeId = i.assigneeId;
    this.sprintId = i.sprintId;
    this.estimate = i.estimateMinutes ? formatDuration(i.estimateMinutes) : '';
    this.dueDate = i.dueDate ? i.dueDate.substring(0, 10) : '';
  }

  private loadWork(issueId: number): void {
    this.timesheets.list('2000-01-01', '2100-01-01', { issueId }).subscribe((w) => this.workItems.set(w.slice().reverse()));
  }

  protected onLogged(): void {
    this.showLog.set(false);
    const i = this.issue();
    if (i) this.loadWork(i.id);
  }

  protected estimateInvalid(): boolean {
    return this.estimate.trim() !== '' && parseDuration(this.estimate) === null;
  }

  protected save(): void {
    const i = this.issue();
    if (!i) return;
    this.saving.set(true);
    this.saveError.set('');
    this.saved.set(false);
    this.api
      .update(i.id, {
        title: this.title.trim(),
        description: this.description.trim() || null,
        type: this.type,
        priority: this.priority,
        state: this.state,
        assigneeId: this.assigneeId,
        sprintId: this.sprintId,
        estimateMinutes: parseDuration(this.estimate),
        dueDate: this.dueDate || null,
      })
      .subscribe({
        next: (updated) => { this.apply(updated); this.saving.set(false); this.saved.set(true); },
        error: (e: HttpErrorResponse) => { this.saving.set(false); this.saveError.set(e.error?.message ?? 'Could not save.'); },
      });
  }

  protected toggleStar(): void {
    const i = this.issue();
    if (!i) return;
    this.api.toggleStar(i.id).subscribe((r) => this.issue.set({ ...i, isStarred: r.isStarred }));
  }

  protected addComment(): void {
    const i = this.issue();
    const body = this.newComment.trim();
    if (!i || !body) return;
    this.api.addComment(i.id, body).subscribe((c) => { this.comments.update((l) => [...l, c]); this.newComment = ''; });
  }

  protected removeComment(commentId: number): void {
    const i = this.issue();
    if (!i) return;
    this.api.deleteComment(i.id, commentId).subscribe(() => this.comments.update((l) => l.filter((c) => c.id !== commentId)));
  }

  protected remove(): void {
    const i = this.issue();
    if (!i || !confirm(`Delete ${i.key}? This cannot be undone.`)) return;
    this.api.remove(i.id).subscribe(() => this.router.navigateByUrl('/issues'));
  }
}
