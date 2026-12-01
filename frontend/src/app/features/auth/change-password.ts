import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

/** Shown to anyone who signs in with a temporary password (new account, or reset by HR). */
@Component({
  selector: 'app-change-password',
  imports: [FormsModule],
  styleUrl: './auth-form.scss',
  template: `
    <div class="auth-page">
      <form class="card" (ngSubmit)="submit()" #f="ngForm">
        <div class="brand"><span class="logo">TF</span> TaskFlow</div>
        <h2>Choose your own password</h2>
        <p class="hint">Hi {{ auth.user()?.fullName }}. You signed in with a temporary password, so please choose a new one before continuing.</p>

        <label for="cur">Temporary password</label>
        <input id="cur" name="cur" type="password" [(ngModel)]="current" required autocomplete="current-password" />

        <label for="new">New password (at least 8 characters)</label>
        <input id="new" name="new" type="password" [(ngModel)]="next" required minlength="8" autocomplete="new-password" />

        <label for="again">Repeat the new password</label>
        <input id="again" name="again" type="password" [(ngModel)]="again" required autocomplete="new-password" />
        @if (again && again !== next) { <div class="mismatch">The passwords do not match.</div> }

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <button class="primary" type="submit" [disabled]="f.invalid || next !== again || busy()">
          {{ busy() ? 'Saving…' : 'Save and continue' }}
        </button>
        <div class="alt"><a href="javascript:void(0)" (click)="auth.logout()">Sign out</a></div>
      </form>
    </div>
  `,
  styles: `
    .hint { margin: -8px 0 6px; color: #b9b5d3; font-size: 14px; line-height: 1.4; }
    .mismatch { margin-top: 8px; color: #ffb4c4; font-size: 13px; }
  `,
})
export class ChangePassword {
  protected auth = inject(AuthService);
  private router = inject(Router);

  protected current = '';
  protected next = '';
  protected again = '';
  protected busy = signal(false);
  protected error = signal('');

  protected submit(): void {
    if (this.next !== this.again) return;
    this.busy.set(true);
    this.error.set('');
    this.auth.changePassword(this.current, this.next).subscribe({
      next: () => this.router.navigateByUrl(this.auth.homeUrl()),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        const validation = e.error?.errors ? Object.values(e.error.errors).flat().join(' ') : null;
        this.error.set(e.status === 0 ? 'Cannot reach the server.' : (e.error?.message ?? validation ?? 'Could not change the password.'));
      },
    });
  }
}
