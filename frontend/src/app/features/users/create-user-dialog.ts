import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { generateTempPassword } from '../../core/password';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, UserRole, assignableRoles } from '../../core/roles';
import { ManagedUser, UserAdminService } from '../../core/user-admin.service';

/** "Maria Garcia" -> "maria.garcia" (a suggestion HR can edit). */
export function suggestUsername(fullName: string): string {
  return fullName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .join('.')
    .replace(/[^a-z0-9._-]/g, '');
}

@Component({
  selector: 'app-create-user-dialog',
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="save()" #f="ngForm" role="dialog" aria-label="New user">
        <header>
          <h2>New user</h2>
          <button type="button" class="x" (click)="closed.emit()" aria-label="Close">&times;</button>
        </header>

        <div class="field">
          <label for="fn">Full name</label>
          <input id="fn" name="fn" [ngModel]="fullName" (ngModelChange)="onName($event)" required maxlength="120" />
        </div>

        <div class="two">
          <div class="field">
            <label for="un">Username</label>
            <input id="un" name="un" [(ngModel)]="username" required minlength="3" autocomplete="off" />
          </div>
          <div class="field">
            <label for="em">Email</label>
            <input id="em" name="em" type="email" [(ngModel)]="email" required email autocomplete="off" />
          </div>
        </div>

        <div class="field">
          <label for="role">Role</label>
          <select id="role" name="role" [(ngModel)]="role">
            @for (r of roles(); track r) { <option [value]="r">{{ labels[r] }}</option> }
          </select>
          <span class="role-hint">{{ descriptions[role] }}</span>
        </div>

        <div class="field">
          <label for="pw">Temporary password (at least 8 characters)</label>
          <div class="pw-row">
            <input id="pw" name="pw" [(ngModel)]="password" required minlength="8" autocomplete="off" />
            <button type="button" class="btn" (click)="generate()">Generate</button>
          </div>
          <span class="role-hint">Give this to the person. They must choose their own password the first time they sign in.</span>
        </div>

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <footer>
          <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="f.invalid || busy()">{{ busy() ? 'Creating…' : 'Create account' }}</button>
        </footer>
      </form>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; background: rgba(8, 6, 18, .65); display: grid; place-items: center; padding: 16px; z-index: 50; }
    .dialog { width: 100%; max-width: 520px; max-height: 92vh; overflow: auto; background: #232231; border: 1px solid #34324a; border-radius: 14px;
      padding: 22px 24px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
    header { display: flex; justify-content: space-between; align-items: center; }
    h2 { margin: 0; font-size: 20px; }
    .x { background: none; border: 0; color: #a9a5c4; font-size: 26px; cursor: pointer; line-height: 1; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .pw-row { display: flex; gap: 8px; } .pw-row input { flex: 1; font-family: Consolas, monospace; }
    .role-hint { font-size: 12px; color: #8b87a8; }
    .error { padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
    @media (max-width: 520px) { .two { grid-template-columns: 1fr; } }
  `,
})
export class CreateUserDialog {
  private api = inject(UserAdminService);

  /** The role of the person creating the account decides which roles they may hand out. */
  readonly actorRole = input<UserRole | null>(null);
  readonly created = output<{ user: ManagedUser; temporaryPassword: string }>();
  readonly closed = output<void>();

  protected labels = ROLE_LABELS;
  protected descriptions = ROLE_DESCRIPTIONS;
  protected roles = () => assignableRoles(this.actorRole());

  protected fullName = '';
  protected username = '';
  protected email = '';
  protected role: UserRole = 'Developer';
  protected password = generateTempPassword();
  private usernameTouched = false;
  protected busy = signal(false);
  protected error = signal('');

  protected onName(value: string): void {
    this.fullName = value;
    if (!this.usernameTouched) this.username = suggestUsername(value);
  }

  protected generate(): void {
    this.password = generateTempPassword();
  }

  protected save(): void {
    this.usernameTouched = true;
    this.busy.set(true);
    this.error.set('');
    const temporaryPassword = this.password;
    this.api
      .create({ fullName: this.fullName.trim(), username: this.username.trim(), email: this.email.trim(), role: this.role, temporaryPassword })
      .subscribe({
        next: (user) => this.created.emit({ user, temporaryPassword }),
        error: (e: HttpErrorResponse) => {
          this.busy.set(false);
          const validation = e.error?.errors ? Object.values(e.error.errors).flat().join(' ') : null;
          this.error.set(e.error?.message ?? validation ?? 'Could not create the account.');
        },
      });
  }
}
