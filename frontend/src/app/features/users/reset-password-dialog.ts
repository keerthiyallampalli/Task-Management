import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { generateTempPassword } from '../../core/password';
import { ManagedUser, UserAdminService } from '../../core/user-admin.service';

@Component({
  selector: 'app-reset-password-dialog',
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="save()" #f="ngForm" role="dialog" aria-label="Reset password">
        <header>
          <h2>Reset password</h2>
          <button type="button" class="x" (click)="closed.emit()" aria-label="Close">&times;</button>
        </header>
        <p class="who">For <strong>{{ user().fullName }}</strong> ({{ user().username }}). They will have to choose a new password the next time they use the app.</p>

        <div class="field">
          <label for="tp">New temporary password (at least 8 characters)</label>
          <div class="pw-row">
            <input id="tp" name="tp" [(ngModel)]="password" required minlength="8" autocomplete="off" />
            <button type="button" class="btn" (click)="generate()">Generate</button>
          </div>
        </div>

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <footer>
          <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="f.invalid || busy()">{{ busy() ? 'Saving…' : 'Reset password' }}</button>
        </footer>
      </form>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; background: rgba(8, 6, 18, .65); display: grid; place-items: center; padding: 16px; z-index: 50; }
    .dialog { width: 100%; max-width: 460px; background: #232231; border: 1px solid #34324a; border-radius: 14px; padding: 22px 24px;
      display: flex; flex-direction: column; gap: 14px; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
    header { display: flex; justify-content: space-between; align-items: center; }
    h2 { margin: 0; font-size: 20px; }
    .x { background: none; border: 0; color: #a9a5c4; font-size: 26px; cursor: pointer; line-height: 1; }
    .who { margin: 0; color: #b9b5d3; font-size: 14px; line-height: 1.4; }
    .pw-row { display: flex; gap: 8px; } .pw-row input { flex: 1; font-family: Consolas, monospace; }
    .error { padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    footer { display: flex; justify-content: flex-end; gap: 10px; }
  `,
})
export class ResetPasswordDialog {
  private api = inject(UserAdminService);

  readonly user = input.required<ManagedUser>();
  readonly done = output<{ user: ManagedUser; temporaryPassword: string }>();
  readonly closed = output<void>();

  protected password = generateTempPassword();
  protected busy = signal(false);
  protected error = signal('');

  protected generate(): void {
    this.password = generateTempPassword();
  }

  protected save(): void {
    this.busy.set(true);
    this.error.set('');
    const temporaryPassword = this.password;
    this.api.resetPassword(this.user().id, temporaryPassword).subscribe({
      next: () => this.done.emit({ user: this.user(), temporaryPassword }),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        const validation = e.error?.errors ? Object.values(e.error.errors).flat().join(' ') : null;
        this.error.set(e.error?.message ?? validation ?? 'Could not reset the password.');
      },
    });
  }
}
