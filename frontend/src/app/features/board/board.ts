import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { BoardData, BoardService, Burndown } from '../../core/board.service';
import { formatDuration } from '../../core/duration';
import { ProjectService } from '../../core/issue.service';
import { IssueDetail, IssueListItem, IssueState, Project, Sprint } from '../../core/models';
import { CreateIssueDialog } from '../issues/create-issue-dialog';

interface Column {
  state: IssueState;
  label: string;
}

interface Cell {
  lane: string; // 'none' or a user id
  state: IssueState;
  cards: IssueListItem[];
}

interface Lane {
  key: string;
  name: string;
  userId: number | null;
  count: number;
  cells: Cell[];
}

const COLUMNS: Column[] = [
  { state: 'Impeded', label: 'Impeded / On Hold' },
  { state: 'Open', label: 'Open' },
  { state: 'InProgress', label: 'In Progress' },
  { state: 'ReadyForBuild', label: 'Ready for Build' },
  { state: 'Resolved', label: 'Resolved' },
  { state: 'Closed', label: 'Closed' },
];

const SIZE_LABELS = ['S', 'M', 'L', 'XL'];

@Component({
  selector: 'app-board',
  imports: [FormsModule, DatePipe, RouterLink, CdkDropListGroup, CdkDropList, CdkDrag, CreateIssueDialog],
  template: `
    <div class="page">
      <header class="top">
        <div class="crumb">
          <span class="muted">Agile boards /</span>
          <select class="proj" [ngModel]="projectId()" (ngModelChange)="onProject($event)" aria-label="Project board">
            @for (p of projects(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
          </select>
        </div>
        <div class="top-right">
          <input class="input filter" type="search" placeholder="Filter cards on the board" [ngModel]="filter()" (ngModelChange)="filter.set($event)" />
          <button class="btn primary" (click)="showCreate.set(true)" [disabled]="!projects().length">New card</button>
        </div>
      </header>

      <div class="toolbar">
        <select class="input sprint-select" [ngModel]="sprintId()" (ngModelChange)="onSprint($event)" aria-label="Sprint">
          @for (s of sprints(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
        </select>

        @if (sprint(); as s) {
          <span class="dates">{{ s.startDate | date: 'd MMM' }} — {{ s.endDate | date: 'd MMM' }}</span>
          <svg class="burn" viewBox="0 0 120 34" role="img" aria-label="Sprint burndown">
            <polyline [attr.points]="idealPath()" class="ideal" />
            <polyline [attr.points]="actualPath()" class="actual" />
          </svg>
          <span class="status" [class.late]="daysLeft() !== null && daysLeft()! <= 2 && s.status === 'Active'">{{ statusText() }}</span>
          <span class="progress">{{ burndown()?.done ?? 0 }}/{{ burndown()?.total ?? 0 }} done</span>
          @if (auth.canManageSprints()) {
            @if (s.status === 'Planned') { <button class="btn small" (click)="startSprint()">Start sprint</button> }
            @if (s.status === 'Active') { <button class="btn small" (click)="completeSprint()">Complete sprint</button> }
          }
        }
        @if (auth.canManageSprints()) {
          <button class="btn small" (click)="openNewSprint()" [disabled]="!boardId()">New sprint</button>
        }

        <span class="spacer"></span>
        <label class="size">
          <span>{{ sizeLabels[0] }}</span>
          <input type="range" min="0" max="3" step="1" [ngModel]="cardSize()" (ngModelChange)="cardSize.set(+$event)" aria-label="Card size" />
          <span>{{ sizeLabels[3] }}</span>
        </label>
      </div>

      @if (message()) { <div class="banner" [class.err]="isError()" role="status">{{ message() }}</div> }

      <div class="scroller" cdkDropListGroup>
        <div class="grid heads">
          @for (c of columns; track c.state) {
            <div class="head">{{ c.label }} <span class="n">{{ columnCount(c.state) }}</span></div>
          }
        </div>

        @for (lane of lanes(); track lane.key) {
          <div class="lane-head" (click)="toggleLane(lane.key)" role="button" tabindex="0" (keydown.enter)="toggleLane(lane.key)">
            <span class="chev">{{ isCollapsed(lane.key) ? '▸' : '▾' }}</span>
            <strong>{{ lane.name }}</strong>
            <span class="n">{{ lane.count }}</span>
          </div>
          @if (!isCollapsed(lane.key)) {
            <div class="grid cells">
              @for (cell of lane.cells; track cell.state) {
                <div class="cell" cdkDropList [cdkDropListData]="cell" (cdkDropListDropped)="drop($event)">
                  @for (c of cell.cards; track c.id) {
                    <div class="card" [class]="'card size-' + cardSize() + ' pri-' + c.priority" [class.selected]="selected().has(c.id)"
                         cdkDrag [cdkDragData]="c" (cdkDragStarted)="dragging = true" (cdkDragEnded)="endDrag()" (click)="open(c)">
                      <div class="row1">
                        <span class="key">{{ c.key }}</span>
                        <input type="checkbox" [checked]="selected().has(c.id)" (click)="toggleSelect($event, c)" [attr.aria-label]="'Select ' + c.key" />
                      </div>
                      <div class="title">{{ c.title }}</div>
                      @if (cardSize() >= 1) {
                        <div class="meta">
                          <span class="type-chip" [class]="'type-chip type-' + c.type" [title]="c.type">{{ c.type[0] }}</span>
                          @if (c.assigneeName) { <span class="avatar" [title]="c.assigneeName">{{ initials(c.assigneeName) }}</span> }
                          @if (c.estimateMinutes) { <span class="est">{{ fmt(c.estimateMinutes) }}</span> }
                          @if (cardSize() >= 2) { <span class="pr">{{ c.priority }}</span> }
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>
          }
        }
        @if (!lanes().length && !loading()) {
          @if (projectsLoaded() && !projects().length) {
            @if (auth.canCreateProjects()) {
              <p class="muted pad">You are not a member of any project yet. <a routerLink="/issues">Create one from the Issues page</a> to get a board.</p>
            } @else {
              <p class="muted pad">You are not a member of any project yet. Ask a Manager or Owner to add you to one.</p>
            }
          } @else if (projectsLoaded() && !sprints().length) {
            @if (auth.canManageSprints()) {
              <p class="muted pad">This project has no sprints yet. Use <strong>New sprint</strong> above to create the first one.</p>
            } @else {
              <p class="muted pad">This project has no sprints yet. A Manager or Owner needs to create the first one.</p>
            }
          } @else {
            <p class="muted pad">No sprint selected.</p>
          }
        }
      </div>

      @if (selected().size > 0) {
        <div class="bulk" role="toolbar" aria-label="Bulk actions">
          <strong>{{ selected().size }} card{{ selected().size === 1 ? '' : 's' }} selected</strong>
          <button class="x" (click)="selected.set(emptySet())" aria-label="Clear selection">&times;</button>
          <select class="input" (change)="bulkAssign($any($event.target).value); $any($event.target).value = ''" aria-label="Assign selected">
            <option value="" selected disabled>Assign to…</option>
            <option value="none">Unassigned</option>
            @for (m of board()?.members ?? []; track m.id) { <option [value]="m.id">{{ m.fullName }}</option> }
          </select>
          <span class="spacer"></span>
          <button class="btn" (click)="moveToNextSprint()" [disabled]="!nextSprint()">
            Move to next sprint{{ nextSprint() ? ' (' + nextSprint()!.name + ')' : '' }}
          </button>
        </div>
      }
    </div>

    @if (showCreate()) {
      <app-create-issue-dialog
        [projects]="projects()"
        [defaultProjectId]="projectId()"
        [defaultSprintId]="sprintId()"
        (closed)="showCreate.set(false)"
        (created)="onCreated($event)" />
    }

    @if (showNewSprint()) {
      <div class="backdrop" (click)="showNewSprint.set(false)">
        <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="createSprint()" #sf="ngForm" role="dialog" aria-label="New sprint">
          <h2>New sprint</h2>
          <div class="field"><label for="sn">Name</label><input id="sn" name="sn" [(ngModel)]="newName" required maxlength="120" /></div>
          <div class="two">
            <div class="field"><label for="ss">Start</label><input id="ss" name="ss" type="date" [(ngModel)]="newStart" required /></div>
            <div class="field"><label for="se">End</label><input id="se" name="se" type="date" [(ngModel)]="newEnd" required /></div>
          </div>
          <footer>
            <button type="button" class="btn" (click)="showNewSprint.set(false)">Cancel</button>
            <button type="submit" class="btn primary" [disabled]="sf.invalid">Create sprint</button>
          </footer>
        </form>
      </div>
    }
  `,
  styles: `
    :host { display: block; height: 100%; }
    .page { display: flex; flex-direction: column; height: 100%; min-width: 0; }
    .top { display: flex; justify-content: space-between; align-items: center; padding: 18px 24px 10px; gap: 12px; flex-wrap: wrap; }
    .crumb { display: flex; align-items: center; gap: 8px; font-size: 20px; }
    .muted { color: #8b87a8; }
    .proj { font-size: 20px; font-weight: 600; background: transparent; color: #fff; border: 0; outline: none; cursor: pointer; }
    .proj option { font-size: 14px; color: #000; }
    .top-right { display: flex; gap: 10px; align-items: center; }
    .filter { width: 260px; }
    .toolbar { display: flex; align-items: center; gap: 14px; padding: 6px 24px 12px; flex-wrap: wrap; border-bottom: 1px solid #2b2a3a; }
    .sprint-select { width: auto; min-width: 170px; }
    .dates { color: #b9b5d3; font-size: 14px; }
    .burn { width: 120px; height: 34px; }
    .burn .ideal { fill: none; stroke: #4b4868; stroke-width: 1.5; stroke-dasharray: 3 3; }
    .burn .actual { fill: none; stroke: #8b6cff; stroke-width: 2; }
    .status { font-size: 14px; color: #9df0c8; }
    .status.late { color: #ff8aa3; }
    .progress { font-size: 13px; color: #8b87a8; }
    .btn.small { padding: 6px 12px; font-size: 13px; }
    .spacer { flex: 1; }
    .size { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #8b87a8; }
    .size input { width: 110px; accent-color: #8b6cff; }
    .banner { margin: 10px 24px 0; padding: 9px 12px; border-radius: 8px; background: #1d4a38; color: #9df0c8; font-size: 14px; }
    .banner.err { background: #4a1d2b; color: #ffb4c4; }
    .scroller { flex: 1; overflow: auto; position: relative; padding-bottom: 70px; }
    .grid { display: grid; grid-template-columns: repeat(6, minmax(172px, 1fr)); min-width: 1060px; }
    .heads { position: sticky; top: 0; z-index: 5; background: #1b1a24; border-bottom: 1px solid #2b2a3a; }
    .head { padding: 12px 14px; font-weight: 600; font-size: 14px; border-right: 1px solid #2b2a3a; }
    .n { display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 999px; background: #34324a; color: #cfc8ff; font-size: 12px; font-weight: 600; }
    .lane-head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; background: #211f2e; border-bottom: 1px solid #2b2a3a;
      position: sticky; left: 0; cursor: pointer; min-width: 1060px; }
    .lane-head:hover { background: #262437; }
    .chev { width: 14px; color: #a9a5c4; }
    .cells .cell { min-height: 78px; padding: 8px; border-right: 1px solid #2b2a3a; border-bottom: 1px solid #2b2a3a; display: flex; flex-direction: column; gap: 8px; }
    .cell.cdk-drop-list-dragging, .cell.cdk-drop-list-receiving { background: rgba(124, 92, 255, .08); }
    .card { position: relative; padding: 9px 10px 9px 14px; border-radius: 8px; background: #2a2839; border: 1px solid #3a3850; cursor: grab; }
    .card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; border-radius: 8px 0 0 8px; background: #6b6890; }
    .card.pri-Normal::before { background: #8ab4ff; } .card.pri-Major::before { background: #ffb86b; } .card.pri-Critical::before { background: #ff5c80; }
    .card:hover { border-color: #6a668f; }
    .card.selected { outline: 2px solid #8b6cff; }
    .card.cdk-drag-preview { box-shadow: 0 10px 30px rgba(0,0,0,.5); cursor: grabbing; }
    .card.cdk-drag-placeholder { opacity: .35; }
    .row1 { display: flex; justify-content: space-between; align-items: center; }
    .key { font-size: 12px; color: #a78bfa; font-weight: 700; }
    .row1 input { accent-color: #8b6cff; cursor: pointer; }
    .title { margin-top: 4px; font-size: 13.5px; line-height: 1.35; display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
    .size-0 .title { -webkit-line-clamp: 1; line-clamp: 1; font-size: 12.5px; }
    .size-1 .title { -webkit-line-clamp: 2; line-clamp: 2; }
    .size-2 .title { -webkit-line-clamp: 3; line-clamp: 3; font-size: 14.5px; padding: 2px 0; }
    .size-3 .title { font-size: 15.5px; padding: 4px 0 6px; }
    .size-3, .size-2 { padding-top: 12px; padding-bottom: 12px; }
    .meta { display: flex; gap: 8px; align-items: center; margin-top: 8px; font-size: 12px; color: #b9b5d3; }
    .avatar { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #a855f7; color: #fff; font-size: 10px; font-weight: 700; }
    .est { color: #8b87a8; } .pr { margin-left: auto; color: #8b87a8; }
    .pad { padding: 24px; }
    .bulk { position: fixed; left: 270px; right: 24px; bottom: 16px; z-index: 20; display: flex; align-items: center; gap: 14px; padding: 12px 16px;
      background: #2b2940; border: 1px solid #4a4766; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,.45); }
    .bulk .input { width: auto; }
    .x { background: none; border: 0; color: #a9a5c4; font-size: 22px; cursor: pointer; line-height: 1; }
    .backdrop { position: fixed; inset: 0; background: rgba(8, 6, 18, .65); display: grid; place-items: center; padding: 16px; z-index: 50; }
    .dialog { width: 100%; max-width: 440px; background: #232231; border: 1px solid #34324a; border-radius: 14px; padding: 22px 24px; display: flex; flex-direction: column; gap: 14px; }
    .dialog h2 { margin: 0; font-size: 20px; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 6px; }
    .input { padding: 8px 10px; border-radius: 8px; background: #1b1a24; border: 1px solid #3d3b57; color: #fff; font: inherit; font-size: 14px; outline: none; }
  `,
})
export class Board implements OnInit {
  private api = inject(BoardService);
  private projectApi = inject(ProjectService);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected columns = COLUMNS;
  protected sizeLabels = SIZE_LABELS;
  protected fmt = formatDuration;

  protected projects = signal<Project[]>([]);
  protected projectsLoaded = signal(false);
  protected projectId = signal<number | null>(null);
  protected sprints = signal<Sprint[]>([]);
  protected sprintId = signal<number | null>(null);
  protected board = signal<BoardData | null>(null);
  protected burndown = signal<Burndown | null>(null);
  protected loading = signal(false);

  protected filter = signal('');
  protected cardSize = signal(1);
  protected collapsed = signal<Set<string>>(new Set());
  protected selected = signal<Set<number>>(new Set());
  protected message = signal('');
  protected isError = signal(false);
  protected showCreate = signal(false);
  protected showNewSprint = signal(false);
  protected dragging = false;

  protected newName = '';
  protected newStart = '';
  protected newEnd = '';

  protected emptySet = () => new Set<number>();

  protected boardId = computed(() => this.projects().find((p) => p.id === this.projectId())?.boardId ?? null);
  protected sprint = computed(() => this.sprints().find((s) => s.id === this.sprintId()) ?? null);

  protected nextSprint = computed(() => {
    const cur = this.sprint();
    if (!cur) return null;
    return (
      this.sprints()
        .filter((s) => s.id !== cur.id && s.status !== 'Completed' && new Date(s.startDate) > new Date(cur.startDate))
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null
    );
  });

  private filtered = computed(() => {
    const cards = this.board()?.cards ?? [];
    const q = this.filter().trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((c) => `${c.key} ${c.title} ${c.assigneeName ?? ''} ${c.type} ${c.priority}`.toLowerCase().includes(q));
  });

  protected lanes = computed<Lane[]>(() => {
    const b = this.board();
    if (!b) return [];
    const cards = this.filtered();
    const make = (key: string, name: string, userId: number | null): Lane => {
      const mine = cards.filter((c) => (userId === null ? c.assigneeId === null : c.assigneeId === userId));
      return {
        key, name, userId, count: mine.length,
        cells: COLUMNS.map((col) => ({ lane: key, state: col.state, cards: mine.filter((c) => c.state === col.state) })),
      };
    };
    return [make('none', 'Uncategorized Cards', null), ...b.members.map((m) => make(String(m.id), m.fullName, m.id))];
  });

  protected daysLeft = computed<number | null>(() => {
    const s = this.sprint();
    if (!s) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((new Date(s.endDate).getTime() - today.getTime()) / 86400000);
  });

  protected statusText = computed(() => {
    const s = this.sprint();
    const d = this.daysLeft();
    if (!s || d === null) return '';
    if (s.status === 'Completed') return 'Completed';
    if (s.status === 'Planned') return 'Not started';
    return d < 0 ? 'Past end date' : d === 1 ? '1 day left' : `${d} days left`;
  });

  // Burndown mini-chart (120x34 viewBox): remaining vs ideal.
  protected idealPath = computed(() => this.path((p) => p.ideal));
  protected actualPath = computed(() => this.path((p) => p.remaining));

  private path(pick: (p: { remaining: number | null; ideal: number }) => number | null): string {
    const bd = this.burndown();
    if (!bd || bd.points.length < 2 || bd.total === 0) return '';
    const n = bd.points.length - 1;
    return bd.points
      .map((p, i) => ({ i, v: pick(p) }))
      .filter((p) => p.v !== null)
      .map((p) => `${(p.i / n) * 120},${32 - ((p.v as number) / bd.total) * 30}`)
      .join(' ');
  }

  ngOnInit(): void {
    this.projectApi.projects().subscribe((ps) => {
      this.projects.set(ps);
      this.projectsLoaded.set(true);
      if (ps.length) this.onProject(ps[0].id);
    });
  }

  protected onProject(id: number): void {
    this.projectId.set(id);
    this.loadSprints(null);
  }

  private loadSprints(preferSprintId: number | null): void {
    const pid = this.projectId();
    if (!pid) return;
    this.projectApi.sprints(pid).subscribe((ss) => {
      this.sprints.set(ss);
      const pick =
        ss.find((s) => s.id === preferSprintId) ?? ss.find((s) => s.status === 'Active') ?? ss.find((s) => s.status === 'Planned') ?? ss[ss.length - 1];
      this.sprintId.set(pick?.id ?? null);
      this.board.set(null);
      this.burndown.set(null);
      if (pick) this.loadBoard();
    });
  }

  protected onSprint(id: number): void {
    this.sprintId.set(id);
    this.selected.set(new Set());
    this.loadBoard();
  }

  protected loadBoard(): void {
    const id = this.sprintId();
    if (!id) return;
    this.loading.set(true);
    this.api.board(id).subscribe({
      next: (b) => { this.board.set(b); this.loading.set(false); },
      error: () => { this.loading.set(false); this.notify('Could not load the board.', true); },
    });
    this.api.burndown(id).subscribe((bd) => this.burndown.set(bd));
  }

  protected columnCount(state: IssueState): number {
    return this.filtered().filter((c) => c.state === state).length;
  }

  protected isCollapsed(key: string): boolean { return this.collapsed().has(key); }

  protected toggleLane(key: string): void {
    this.collapsed.update((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }

  protected initials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  // ---- drag and drop ----

  protected endDrag(): void { setTimeout(() => (this.dragging = false), 50); }

  protected drop(ev: CdkDragDrop<Cell>): void {
    if (ev.previousContainer === ev.container) return;
    const card = ev.item.data as IssueListItem;
    const target = ev.container.data;
    const targetAssignee = target.lane === 'none' ? null : Number(target.lane);
    const changeAssignee = targetAssignee !== card.assigneeId;
    const memberName = this.board()?.members.find((m) => m.id === targetAssignee)?.fullName ?? null;

    const previous = this.board()!.cards;
    this.patchCard(card.id, { state: target.state, ...(changeAssignee ? { assigneeId: targetAssignee, assigneeName: memberName } : {}) });

    this.api.move(card.id, target.state, targetAssignee, changeAssignee).subscribe({
      next: () => this.refreshBurndown(),
      error: (e: HttpErrorResponse) => {
        this.board.update((b) => (b ? { ...b, cards: previous } : b));
        this.notify(e.error?.message ?? 'Could not move the card.', true);
      },
    });
  }

  private patchCard(id: number, changes: Partial<IssueListItem>): void {
    this.board.update((b) => (b ? { ...b, cards: b.cards.map((c) => (c.id === id ? { ...c, ...changes } : c)) } : b));
  }

  private refreshBurndown(): void {
    const id = this.sprintId();
    if (id) this.api.burndown(id).subscribe((bd) => this.burndown.set(bd));
  }

  // ---- selection and bulk ----

  protected toggleSelect(ev: Event, c: IssueListItem): void {
    ev.stopPropagation();
    this.selected.update((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; });
  }

  protected open(c: IssueListItem): void {
    if (this.dragging) return;
    this.router.navigate(['/issues', c.id]);
  }

  protected bulkAssign(value: string): void {
    if (!value) return;
    const ids = [...this.selected()];
    const assigneeId = value === 'none' ? null : Number(value);
    this.api.bulkAssign(ids, assigneeId).subscribe({
      next: (r) => { this.notify(`Assigned ${r.updated} card(s).`); this.selected.set(new Set()); this.loadBoard(); },
      error: (e: HttpErrorResponse) => this.notify(e.error?.message ?? 'Could not assign.', true),
    });
  }

  protected moveToNextSprint(): void {
    const next = this.nextSprint();
    if (!next) return;
    const ids = [...this.selected()];
    this.api.bulkMoveSprint(ids, next.id).subscribe({
      next: (r) => { this.notify(`Moved ${r.updated} card(s) to ${next.name}.`); this.selected.set(new Set()); this.loadBoard(); },
      error: (e: HttpErrorResponse) => this.notify(e.error?.message ?? 'Could not move cards.', true),
    });
  }

  // ---- sprint actions ----

  protected startSprint(): void {
    const s = this.sprint();
    if (!s) return;
    this.api.startSprint(s.id).subscribe({
      next: () => { this.notify(`${s.name} started.`); this.loadSprints(s.id); },
      error: (e: HttpErrorResponse) => this.notify(e.error?.message ?? 'Could not start the sprint.', true),
    });
  }

  protected completeSprint(): void {
    const s = this.sprint();
    if (!s || !confirm(`Complete ${s.name}? Unfinished cards move to the next sprint.`)) return;
    this.api.completeSprint(s.id).subscribe({
      next: (r) => {
        this.notify(r.movedCount ? `${s.name} completed. ${r.movedCount} unfinished card(s) moved to ${r.movedToSprintName ?? 'the backlog'}.` : `${s.name} completed.`);
        this.loadSprints(r.movedToSprintId ?? s.id);
      },
      error: (e: HttpErrorResponse) => this.notify(e.error?.message ?? 'Could not complete the sprint.', true),
    });
  }

  protected openNewSprint(): void {
    const last = [...this.sprints()].sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
    const start = last ? new Date(last.endDate) : new Date();
    start.setDate(start.getDate() + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 13);
    this.newName = `Sprint ${this.sprints().length + 1}`;
    this.newStart = this.iso(start);
    this.newEnd = this.iso(end);
    this.showNewSprint.set(true);
  }

  protected createSprint(): void {
    const bid = this.boardId();
    if (!bid) return;
    this.api.createSprint(bid, this.newName.trim(), this.newStart, this.newEnd).subscribe({
      next: (s) => { this.showNewSprint.set(false); this.notify(`${s.name} created.`); this.loadSprints(s.id); },
      error: (e: HttpErrorResponse) => this.notify(e.error?.message ?? 'Could not create the sprint.', true),
    });
  }

  protected onCreated(issue: IssueDetail): void {
    this.showCreate.set(false);
    this.notify(`${issue.key} created.`);
    this.loadBoard();
  }

  private iso(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  private notify(text: string, error = false): void {
    this.message.set(text);
    this.isError.set(error);
    setTimeout(() => this.message() === text && this.message.set(''), 4500);
  }
}
