import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { addDays, addMonths, endOfMonth, fromIso, startOfMonth, startOfWeek, todayIso } from '../../core/dates';
import { formatDuration } from '../../core/duration';
import { ProjectService } from '../../core/issue.service';
import { Project, UserSummary } from '../../core/models';
import { TimesheetService, WorkItem } from '../../core/timesheet.service';
import { LogTimeDialog } from './log-time-dialog';

type Tab = 'people' | 'projects';
type Mode = 'week' | 'month';

const DAILY_TARGET_MIN = 6 * 60;
const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

interface Day {
  iso: string;
  dow: string;
  num: number;
  isToday: boolean;
  inPeriod: boolean;
  items: WorkItem[];
  total: number;
}

interface UserRow {
  userId: number;
  name: string;
  total: number;
  byDay: Map<string, number>;
}

@Component({
  selector: 'app-timesheets',
  imports: [FormsModule, LogTimeDialog],
  template: `
    <div class="page">
      <h1>Timesheets</h1>

      <div class="tabs" role="tablist">
        <button role="tab" [class.active]="tab() === 'people'" [attr.aria-selected]="tab() === 'people'" (click)="setTab('people')">People</button>
        <button role="tab" [class.active]="tab() === 'projects'" [attr.aria-selected]="tab() === 'projects'" (click)="setTab('projects')">Projects</button>
      </div>

      <div class="who">
        @if (tab() === 'people') {
          <select class="who-select" [ngModel]="userId()" (ngModelChange)="onUser($event)" aria-label="Person">
            @for (u of users(); track u.id) { <option [ngValue]="u.id">{{ u.fullName }}</option> }
          </select>
        } @else {
          <select class="who-select" [ngModel]="projectId()" (ngModelChange)="onProject($event)" aria-label="Project">
            @for (p of projects(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
          </select>
        }
      </div>

      <h2 class="period">{{ periodTitle() }}</h2>

      <div class="bar">
        <span class="spent">Spent time <strong>{{ fmt(periodTotal()) }}</strong></span>
        <span class="spacer"></span>
        <button class="btn icon" (click)="shift(-1)" aria-label="Previous">&larr;</button>
        <button class="btn" (click)="today()">Today</button>
        <button class="btn icon" (click)="shift(1)" aria-label="Next">&rarr;</button>
        <span class="seg">
          <button [class.on]="mode() === 'week'" (click)="setMode('week')">Week</button>
          <button [class.on]="mode() === 'month'" (click)="setMode('month')">Month</button>
        </span>
        <button class="btn primary" (click)="openAdd(todayIso())">Add spent time</button>
      </div>

      @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

      @if (tab() === 'people') {
        <div class="days" [class.month]="mode() === 'month'">
          @for (d of days(); track d.iso) {
            <div class="day" [class.today]="d.isToday" [class.dim]="!d.inPeriod" (click)="onDayClick(d)">
              <div class="day-head">
                <span class="dn"><strong>{{ d.dow }}</strong> {{ d.num }}</span>
                <span class="tot" [class.ok]="d.total >= target" [class.some]="d.total > 0 && d.total < target">{{ fmtH(d.total) }} of 6h</span>
              </div>
              <div class="items">
                @for (it of d.items; track it.id) {
                  <button class="item" (click)="openEdit($event, it)" [disabled]="!canEdit(it)" [title]="it.issueTitle + ' — ' + it.workType">
                    <span class="ik">{{ it.issueKey }}</span>
                    <span class="it">{{ it.issueTitle }}</span>
                    <span class="id">{{ fmt(it.durationMinutes) }}</span>
                  </button>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Person</th>
                @for (d of periodDays(); track d.iso) { <th class="num" [class.today-col]="d.isToday">{{ d.dow }} {{ d.num }}</th> }
                <th class="num">Total</th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.userId) {
                <tr>
                  <td>{{ r.name }}</td>
                  @for (d of periodDays(); track d.iso) { <td class="num">{{ r.byDay.get(d.iso) ? fmt(r.byDay.get(d.iso)!) : '' }}</td> }
                  <td class="num strong">{{ fmt(r.total) }}</td>
                </tr>
              } @empty {
                <tr><td [attr.colspan]="periodDays().length + 2" class="empty">{{ loading() ? 'Loading…' : 'No time logged in this period.' }}</td></tr>
              }
            </tbody>
            @if (rows().length) {
              <tfoot>
                <tr>
                  <td>Total</td>
                  @for (d of periodDays(); track d.iso) { <td class="num">{{ d.total ? fmt(d.total) : '' }}</td> }
                  <td class="num strong">{{ fmt(periodTotal()) }}</td>
                </tr>
              </tfoot>
            }
          </table>
        </div>
      }
    </div>

    @if (dialog(); as dlg) {
      <app-log-time-dialog
        [item]="dlg.item"
        [defaultDate]="dlg.date"
        (saved)="onSaved()"
        (deleted)="onSaved()"
        (closed)="dialog.set(null)" />
    }
  `,
  styles: `
    .page { padding: 24px 32px 40px; }
    h1 { margin: 0 0 12px; font-size: 22px; }
    .tabs { display: flex; gap: 22px; border-bottom: 1px solid #2b2a3a; margin-bottom: 18px; }
    .tabs button { background: none; border: 0; padding: 8px 2px 10px; color: #a9a5c4; font-size: 15px; cursor: pointer; border-bottom: 2px solid transparent; }
    .tabs button.active { color: #fff; font-weight: 600; border-bottom-color: #a78bfa; }
    .who-select { font-size: 24px; font-weight: 700; color: #fff; background: transparent; border: 0; outline: none; cursor: pointer; padding: 0; }
    .who-select option { font-size: 14px; color: #000; }
    .period { margin: 14px 0 12px; font-size: 26px; }
    .bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
    .spent { color: #b9b5d3; font-size: 15px; } .spent strong { color: #fff; margin-left: 4px; }
    .spacer { flex: 1; }
    .btn.icon { padding: 8px 12px; }
    .seg { display: inline-flex; border: 1px solid #4a4766; border-radius: 8px; overflow: hidden; margin-left: 6px; }
    .seg button { background: transparent; border: 0; color: #cfcbe6; padding: 8px 14px; cursor: pointer; font-size: 14px; }
    .seg button.on { background: #3a3566; color: #fff; }
    .error { margin-bottom: 12px; padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    .days { display: grid; grid-template-columns: repeat(7, minmax(120px, 1fr)); border: 1px solid #2b2a3a; border-radius: 10px; overflow: auto; }
    .day { min-height: 260px; border-right: 1px solid #2b2a3a; background: #1f1e2b; cursor: pointer; display: flex; flex-direction: column; }
    .day:last-child { border-right: 0; }
    .month .day { min-height: 130px; border-bottom: 1px solid #2b2a3a; }
    .day.today { background: #3a3478; }
    .day.dim { opacity: .45; }
    .day-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 10px; font-size: 13px; }
    .dn strong { font-weight: 700; margin-right: 4px; }
    .tot { padding: 3px 8px; border-radius: 6px; background: #34324a; color: #b9b5d3; font-size: 12px; white-space: nowrap; }
    .tot.some { background: #5a4a1d; color: #ffd98a; } .tot.ok { background: #1d5a45; color: #9df0c8; }
    .items { display: flex; flex-direction: column; gap: 6px; padding: 0 8px 10px; }
    .item { display: grid; grid-template-columns: auto 1fr auto; gap: 6px; align-items: center; text-align: left; padding: 6px 8px; border-radius: 6px;
      background: #2b2940; border: 1px solid #3f3c5c; color: #e8e6f2; font-size: 12px; cursor: pointer; }
    .item:disabled { cursor: default; opacity: .85; }
    .item:hover:not(:disabled) { border-color: #8b6cff; }
    .ik { color: #a78bfa; font-weight: 700; } .it { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9c5e0; } .id { font-weight: 700; }
    .table-wrap { border: 1px solid #2f2e42; border-radius: 10px; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 9px 12px; border-top: 1px solid #2b2a3a; text-align: left; white-space: nowrap; }
    th { font-size: 12px; color: #8b87a8; background: #201f2d; border-top: 0; }
    .num { text-align: right; } .strong { font-weight: 700; } .today-col { color: #fff; }
    tfoot td { background: #201f2d; font-weight: 600; }
    .empty { text-align: center; color: #8b87a8; padding: 28px; }
    @media (max-width: 900px) { .page { padding: 16px; } .days { grid-template-columns: repeat(7, 150px); } }
  `,
})
export class Timesheets implements OnInit {
  private api = inject(TimesheetService);
  private projectApi = inject(ProjectService);
  protected auth = inject(AuthService);

  protected target = DAILY_TARGET_MIN;
  protected fmt = formatDuration;
  protected todayIso = todayIso;

  protected tab = signal<Tab>('people');
  protected mode = signal<Mode>('week');
  protected anchor = signal(todayIso());
  protected users = signal<UserSummary[]>([]);
  protected projects = signal<Project[]>([]);
  protected userId = signal<number | null>(null);
  protected projectId = signal<number | null>(null);
  protected items = signal<WorkItem[]>([]);
  protected loading = signal(false);
  protected error = signal('');
  protected dialog = signal<{ item: WorkItem | null; date: string } | null>(null);

  /** Visible range, including leading/trailing days of the month grid. */
  private range = computed(() => {
    const a = this.anchor();
    if (this.mode() === 'week') {
      const s = startOfWeek(a);
      return { from: s, to: addDays(s, 6), periodFrom: s, periodTo: addDays(s, 6) };
    }
    const first = startOfMonth(a);
    const last = endOfMonth(a);
    const gridFrom = startOfWeek(first);
    const gridTo = addDays(startOfWeek(last), 6);
    return { from: gridFrom, to: gridTo, periodFrom: first, periodTo: last };
  });

  protected days = computed<Day[]>(() => {
    const { from, to, periodFrom, periodTo } = this.range();
    const byDate = new Map<string, WorkItem[]>();
    for (const it of this.items()) {
      const k = it.workDate.substring(0, 10);
      (byDate.get(k) ?? byDate.set(k, []).get(k)!).push(it);
    }
    const today = todayIso();
    const out: Day[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const items = byDate.get(d) ?? [];
      const date = fromIso(d);
      out.push({
        iso: d, dow: DOW[date.getDay()], num: date.getDate(), isToday: d === today,
        inPeriod: d >= periodFrom && d <= periodTo, items,
        total: items.reduce((s, i) => s + i.durationMinutes, 0),
      });
    }
    return out;
  });

  protected periodDays = computed(() => this.days().filter((d) => d.inPeriod));
  protected periodTotal = computed(() => this.periodDays().reduce((s, d) => s + d.total, 0));

  protected rows = computed<UserRow[]>(() => {
    const { periodFrom, periodTo } = this.range();
    const map = new Map<number, UserRow>();
    for (const it of this.items()) {
      const day = it.workDate.substring(0, 10);
      if (day < periodFrom || day > periodTo) continue;
      const row = map.get(it.userId) ?? { userId: it.userId, name: it.userName, total: 0, byDay: new Map<string, number>() };
      row.total += it.durationMinutes;
      row.byDay.set(day, (row.byDay.get(day) ?? 0) + it.durationMinutes);
      map.set(it.userId, row);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  protected periodTitle = computed(() => {
    const { periodFrom, periodTo } = this.range();
    const f = fromIso(periodFrom);
    const t = fromIso(periodTo);
    if (this.mode() === 'month') return f.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const left = f.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    const right = t.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    return `${left} – ${right}`;
  });

  ngOnInit(): void {
    this.userId.set(this.auth.user()?.id ?? null);
    this.projectApi.users().subscribe((u) => this.users.set(u));
    this.projectApi.projects().subscribe((p) => {
      this.projects.set(p);
      this.projectId.set(p[0]?.id ?? null);
    });
    this.load();
  }

  protected fmtH(minutes: number): string {
    return minutes === 0 ? '0h' : formatDuration(minutes);
  }

  protected setTab(t: Tab): void { this.tab.set(t); this.load(); }
  protected setMode(m: Mode): void { this.mode.set(m); this.load(); }
  protected onUser(id: number): void { this.userId.set(id); this.load(); }
  protected onProject(id: number): void { this.projectId.set(id); this.load(); }
  protected today(): void { this.anchor.set(todayIso()); this.load(); }

  protected shift(dir: number): void {
    this.anchor.set(this.mode() === 'week' ? addDays(this.anchor(), 7 * dir) : addMonths(this.anchor(), dir));
    this.load();
  }

  protected load(): void {
    const { from, to } = this.range();
    this.loading.set(true);
    this.error.set('');
    const people = this.tab() === 'people';
    if (!people && !this.projectId()) { this.items.set([]); this.loading.set(false); return; }
    this.api.list(from, to, people ? { userId: this.userId() } : { projectId: this.projectId() }).subscribe({
      next: (items) => { this.items.set(items); this.loading.set(false); },
      error: () => { this.loading.set(false); this.error.set('Could not load time entries.'); },
    });
  }

  protected canEdit(it: WorkItem): boolean {
    return it.userId === this.auth.user()?.id || this.auth.user()?.role === 'Admin';
  }

  protected onDayClick(d: Day): void { this.openAdd(d.iso); }
  protected openAdd(date: string): void { this.dialog.set({ item: null, date }); }

  protected openEdit(ev: Event, it: WorkItem): void {
    ev.stopPropagation();
    if (this.canEdit(it)) this.dialog.set({ item: it, date: it.workDate.substring(0, 10) });
  }

  protected onSaved(): void {
    this.dialog.set(null);
    this.load();
  }
}
