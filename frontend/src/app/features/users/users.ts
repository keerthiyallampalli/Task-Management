import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, UserRole, assignableRoles } from '../../core/roles';
import { ManagedUser, UserAdminService } from '../../core/user-admin.service';
import { CreateUserDialog } from './create-user-dialog';
import { ResetPasswordDialog } from './reset-password-dialog';

interface Notice {
  kind: 'ok' | 'err';
  text: string;
  /** Shown once so HR can pass it on; it is never stored or shown again. */
  temporaryPassword?: string;
}

@Component({
  selector: 'app-users',
  imports: [FormsModule, DatePipe, CreateUserDialog, ResetPasswordDialog],
  template: `
    <div class="page">
      <header class="top">
        <div>
          <h1>Users <span class="total">{{ users().length }}</span></h1>
          <div class="sub">Create accounts, choose roles and reset passwords.</div>
        </div>
        <button class="btn primary" (click)="showCreate.set(true)">New user</button>
      </header>

      @if (notice(); as n) {
        <div class="notice" [class.err]="n.kind === 'err'" role="status">
          <span>{{ n.text }}</span>
          @if (n.temporaryPassword) {
            <span class="temp">Temporary password: <code>{{ n.temporaryPassword }}</code>
              <button class="link" (click)="copy(n.temporaryPassword)">{{ copied() ? 'Copied' : 'Copy' }}</button>
            </span>
            <span class="once">Shown only now. Give it to the person; they must change it when they sign in.</span>
          }
          <button class="x" (click)="notice.set(null)" aria-label="Dismiss">&times;</button>
        </div>
      }

      <div class="legend">
        @for (r of roleKeys; track r) { <span><strong>{{ labels[r] }}</strong> {{ descriptions[r] }}</span> }
      </div>

      <input class="input search" type="search" placeholder="Search name, username or email" [ngModel]="query()" (ngModelChange)="query.set($event)" />

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th>Status</th><th>Created</th><th></th></tr>
          </thead>
          <tbody>
            @for (u of visible(); track u.id) {
              <tr>
                <td>{{ u.fullName }}@if (u.id === me()?.id) { <span class="you">you</span> }</td>
                <td>{{ u.username }}</td>
                <td>{{ u.email }}</td>
                <td>
                  @if (canEditRole(u)) {
                    <select class="input role" (change)="changeRole(u, $any($event.target))" [attr.aria-label]="'Role of ' + u.fullName">
                      @for (r of assignable(); track r) { <option [value]="r" [selected]="r === u.role">{{ labels[r] }}</option> }
                    </select>
                  } @else {
                    <span class="role-fixed" [title]="lockReason(u)">{{ labels[u.role] }}</span>
                  }
                </td>
                <td>
                  @if (u.mustChangePassword) { <span class="badge pending">Must change password</span> } @else { <span class="badge active">Active</span> }
                </td>
                <td>{{ u.createdAt | date: 'mediumDate' }}</td>
                <td class="actions">
                  <button class="btn small" (click)="resetting.set(u)" [disabled]="!canModify(u)" [title]="canModify(u) ? '' : lockReason(u)">Reset password</button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="empty">{{ loading() ? 'Loading…' : 'No users match.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (showCreate()) {
      <app-create-user-dialog [actorRole]="me()?.role ?? null" (closed)="showCreate.set(false)" (created)="onCreated($event)" />
    }
    @if (resetting(); as target) {
      <app-reset-password-dialog [user]="target" (closed)="resetting.set(null)" (done)="onReset($event)" />
    }
  `,
  styles: `
    .page { padding: 24px 32px 40px; max-width: 1200px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
    h1 { margin: 0; font-size: 24px; } .total { font-size: 15px; color: #8b87a8; font-weight: 400; margin-left: 6px; }
    .sub { color: #8b87a8; font-size: 13px; margin-top: 2px; }
    .notice { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-bottom: 14px; padding: 12px 14px; border-radius: 10px;
      background: #1d4a38; color: #9df0c8; font-size: 14px; position: relative; padding-right: 36px; }
    .notice.err { background: #4a1d2b; color: #ffb4c4; }
    .temp code { background: rgba(0,0,0,.3); padding: 2px 8px; border-radius: 6px; color: #fff; font-size: 14px; }
    .once { flex-basis: 100%; font-size: 12px; opacity: .85; }
    .notice .x { position: absolute; right: 10px; top: 8px; background: none; border: 0; color: inherit; font-size: 20px; cursor: pointer; }
    .link { background: none; border: 0; color: #fff; text-decoration: underline; cursor: pointer; margin-left: 6px; font-size: 13px; }
    .legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0 0 12px; font-size: 12px; color: #8b87a8; }
    .legend strong { color: #cfc8ff; margin-right: 4px; }
    .search { width: 100%; max-width: 380px; margin-bottom: 12px; }
    .table-wrap { border: 1px solid #2f2e42; border-radius: 10px; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; min-width: 860px; }
    th { text-align: left; padding: 10px 12px; font-size: 12px; color: #8b87a8; background: #201f2d; }
    td { padding: 10px 12px; border-top: 1px solid #2b2a3a; vertical-align: middle; }
    .you { margin-left: 8px; font-size: 11px; color: #a78bfa; border: 1px solid #4a4766; border-radius: 999px; padding: 0 6px; }
    .role { width: auto; padding: 6px 8px; }
    .role-fixed { color: #b9b5d3; }
    .badge.active { background: #1d5a45; color: #9df0c8; } .badge.pending { background: #5a4a1d; color: #ffd98a; }
    .actions { text-align: right; } .btn.small { padding: 5px 12px; font-size: 13px; }
    .empty { text-align: center; color: #8b87a8; padding: 28px; }
    .input { padding: 8px 10px; border-radius: 8px; background: #1b1a24; border: 1px solid #3d3b57; color: #fff; font: inherit; font-size: 14px; outline: none; }
  `,
})
export class Users implements OnInit {
  private api = inject(UserAdminService);
  protected auth = inject(AuthService);

  protected labels = ROLE_LABELS;
  protected descriptions = ROLE_DESCRIPTIONS;
  protected roleKeys: UserRole[] = ['Developer', 'Manager', 'Owner', 'Hr', 'Admin'];

  protected users = signal<ManagedUser[]>([]);
  protected loading = signal(false);
  protected query = signal('');
  protected notice = signal<Notice | null>(null);
  protected copied = signal(false);
  protected showCreate = signal(false);
  protected resetting = signal<ManagedUser | null>(null);

  protected me = this.auth.user;
  protected assignable = computed(() => assignableRoles(this.auth.role()));
  protected visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.users().filter((u) => `${u.fullName} ${u.username} ${u.email}`.toLowerCase().includes(q)) : this.users();
  });

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.list().subscribe({
      next: (u) => { this.users.set(u); this.loading.set(false); },
      error: () => { this.loading.set(false); this.notice.set({ kind: 'err', text: 'Could not load the users.' }); },
    });
  }

  /** HR may not touch Admin accounts; nobody can change their own role. */
  protected canModify(u: ManagedUser): boolean {
    return this.auth.role() === 'Admin' || u.role !== 'Admin';
  }
  protected canEditRole(u: ManagedUser): boolean {
    return this.canModify(u) && u.id !== this.me()?.id;
  }
  protected lockReason(u: ManagedUser): string {
    if (u.id === this.me()?.id && this.canModify(u)) return 'You cannot change your own role';
    return 'Only an Admin can change Admin accounts';
  }

  protected changeRole(u: ManagedUser, select: HTMLSelectElement): void {
    const role = select.value as UserRole;
    if (role === u.role) return;
    this.api.changeRole(u.id, role).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.notice.set({ kind: 'ok', text: `${updated.fullName} is now ${ROLE_LABELS[updated.role]}. It takes effect on their next action in the app.` });
      },
      error: (e: HttpErrorResponse) => {
        select.value = u.role; // snap the dropdown back to the role that is actually saved
        this.notice.set({ kind: 'err', text: e.error?.message ?? 'Could not change the role.' });
      },
    });
  }

  protected onCreated(ev: { user: ManagedUser; temporaryPassword: string }): void {
    this.showCreate.set(false);
    this.users.update((list) => [...list, ev.user].sort((a, b) => a.fullName.localeCompare(b.fullName)));
    this.copied.set(false);
    this.notice.set({ kind: 'ok', text: `Account created for ${ev.user.fullName} (${ROLE_LABELS[ev.user.role]}).`, temporaryPassword: ev.temporaryPassword });
  }

  protected onReset(ev: { user: ManagedUser; temporaryPassword: string }): void {
    this.resetting.set(null);
    this.users.update((list) => list.map((x) => (x.id === ev.user.id ? { ...x, mustChangePassword: true } : x)));
    this.copied.set(false);
    this.notice.set({ kind: 'ok', text: `Password reset for ${ev.user.fullName}.`, temporaryPassword: ev.temporaryPassword });
  }

  protected copy(text: string): void {
    navigator.clipboard?.writeText(text).then(() => this.copied.set(true), () => undefined);
  }
}
