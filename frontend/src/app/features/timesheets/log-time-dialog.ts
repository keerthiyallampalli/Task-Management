import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { todayIso } from '../../core/dates';
import { formatDuration, parseDuration } from '../../core/duration';
import { IssueService } from '../../core/issue.service';
import { IssueListItem } from '../../core/models';
import { TimesheetService, WORK_TYPES, WorkItem } from '../../core/timesheet.service';

export interface FixedIssue {
  id: number;
  key: string;
  title: string;
}

@Component({
  selector: 'app-log-time-dialog',
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="save()" #f="ngForm" role="dialog" [attr.aria-label]="item() ? 'Edit spent time' : 'Add spent time'">
        <header>
          <h2>{{ item() ? 'Edit spent time' : 'Add spent time' }}</h2>
          <button type="button" class="x" (click)="closed.emit()" aria-label="Close">&times;</button>
        </header>

        <div class="field">
          <label for="issue">Issue</label>
          @if (fixed(); as fx) {
            <div class="fixed"><strong>{{ fx.key }}</strong> {{ fx.title }}</div>
          } @else {
            <select id="issue" name="issue" [(ngModel)]="issueId" required>
              <option [ngValue]="null" disabled>Select an issue…</option>
              @for (i of issues(); track i.id) { <option [ngValue]="i.id">{{ i.key }} — {{ i.title }}</option> }
            </select>
          }
        </div>

        <div class="two">
          <div class="field">
            <label for="date">Date</label>
            <input id="date" name="date" type="date" [(ngModel)]="date" required />
          </div>
          <div class="field">
            <label for="dur">Spent time (e.g. 1h 30m)</label>
            <input id="dur" name="dur" [(ngModel)]="duration" required placeholder="1h 30m" />
            @if (durationInvalid()) { <span class="field-error">Use formats like 45m, 2h, 1h 30m, 1d (8h).</span> }
          </div>
        </div>

        <div class="field">
          <label for="type">Work type</label>
          <select id="type" name="type" [(ngModel)]="workType">
            @for (t of types; track t) { <option [value]="t">{{ t }}</option> }
          </select>
        </div>

        <div class="field">
          <label for="desc">Description</label>
          <textarea id="desc" name="desc" [(ngModel)]="description" rows="3" maxlength="1000" placeholder="What did you work on? (optional)"></textarea>
        </div>

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <footer>
          @if (item()) { <button type="button" class="btn danger" (click)="remove()" [disabled]="busy()">Delete</button> }
          <span class="spacer"></span>
          <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="f.invalid || busy() || durationInvalid() || !minutes() || (!fixed() && !issueId)">
            {{ busy() ? 'Saving…' : item() ? 'Save' : 'Add' }}
          </button>
        </footer>
      </form>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; background: rgba(8, 6, 18, .65); display: grid; place-items: center; padding: 16px; z-index: 50; }
    .dialog { width: 100%; max-width: 500px; max-height: 92vh; overflow: auto; background: #232231; border: 1px solid #34324a;
      border-radius: 14px; padding: 22px 24px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
    header { display: flex; justify-content: space-between; align-items: center; }
    h2 { margin: 0; font-size: 20px; }
    .x { background: none; border: 0; color: #a9a5c4; font-size: 26px; cursor: pointer; line-height: 1; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .fixed { padding: 9px 11px; border-radius: 8px; background: #1b1a24; border: 1px solid #3d3b57; font-size: 14px; }
    .fixed strong { color: #a78bfa; margin-right: 6px; }
    .error { padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    footer { display: flex; gap: 10px; align-items: center; margin-top: 4px; }
    .spacer { flex: 1; }
    @media (max-width: 520px) { .two { grid-template-columns: 1fr; } }
  `,
})
export class LogTimeDialog implements OnInit {
  private api = inject(TimesheetService);
  private issueApi = inject(IssueService);

  /** Lock the dialog to one issue (used from the issue page). */
  readonly fixedIssue = input<FixedIssue | null>(null);
  /** Existing entry to edit. */
  readonly item = input<WorkItem | null>(null);
  readonly defaultDate = input<string>(todayIso());

  readonly saved = output<WorkItem>();
  readonly deleted = output<number>();
  readonly closed = output<void>();

  protected types = WORK_TYPES;
  protected issues = signal<IssueListItem[]>([]);
  protected busy = signal(false);
  protected error = signal('');

  protected issueId: number | null = null;
  protected date = todayIso();
  protected duration = '';
  protected workType = WORK_TYPES[0];
  protected description = '';

  protected fixed = () => {
    const it = this.item();
    if (it) return { id: it.issueId, key: it.issueKey, title: it.issueTitle } as FixedIssue;
    return this.fixedIssue();
  };

  protected minutes = () => parseDuration(this.duration);
  protected durationInvalid = () => this.duration.trim() !== '' && (this.minutes() === null || this.minutes()! < 1 || this.minutes()! > 1440);

  ngOnInit(): void {
    const it = this.item();
    this.date = it ? it.workDate.substring(0, 10) : this.defaultDate();
    if (it) {
      this.duration = formatDuration(it.durationMinutes);
      this.workType = it.workType;
      this.description = it.description ?? '';
    }
    if (!this.fixed()) {
      this.issueApi.list({ pageSize: 100, sort: 'updated' }).subscribe((r) => this.issues.set(r.items));
    }
  }

  protected save(): void {
    const minutes = this.minutes();
    const issueId = this.fixed()?.id ?? this.issueId;
    if (!minutes || !issueId || this.durationInvalid()) return;
    this.busy.set(true);
    this.error.set('');
    const payload = { issueId, workDate: this.date, durationMinutes: minutes, workType: this.workType, description: this.description.trim() || null };
    const it = this.item();
    (it ? this.api.update(it.id, payload) : this.api.create(payload)).subscribe({
      next: (w) => this.saved.emit(w),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        const validation = e.error?.errors ? Object.values(e.error.errors).flat().join(' ') : null;
        this.error.set(e.error?.message ?? validation ?? 'Could not save the time entry.');
      },
    });
  }

  protected remove(): void {
    const it = this.item();
    if (!it || !confirm('Delete this time entry?')) return;
    this.busy.set(true);
    this.api.remove(it.id).subscribe({
      next: () => this.deleted.emit(it.id),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(e.error?.message ?? 'Could not delete the entry.');
      },
    });
  }
}
