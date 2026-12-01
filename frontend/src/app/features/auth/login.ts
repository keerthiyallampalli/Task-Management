import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  styleUrl: './auth-form.scss',
  template: `
    <div class="auth-page">
      <form class="card" (ngSubmit)="submit()" #f="ngForm">
        <div class="brand"><span class="logo">TF</span> TaskFlow</div>
        <h2>Sign in</h2>

        <label for="id">Email or username</label>
        <input id="id" name="id" [(ngModel)]="id" required autocomplete="username" />

        <label for="pw">Password</label>
        <input id="pw" name="pw" type="password" [(ngModel)]="password" required autocomplete="current-password" />

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <button class="primary" type="submit" [disabled]="f.invalid || busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
        <div class="alt">Accounts are created by HR. Ask HR if you need one.</div>
      </form>
    </div>
  `,
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);

  protected id = '';
  protected password = '';
  protected busy = signal(false);
  protected error = signal('');

  protected submit(): void {
    this.busy.set(true);
    this.error.set('');
    this.auth.login(this.id, this.password).subscribe({
      // HR lands on Users, people with a temporary password on Change password, everyone else on Issues
      next: () => this.router.navigateByUrl(this.auth.homeUrl()),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(e.status === 0 ? 'Cannot reach the server.' : (e.error?.message ?? 'Sign in failed.'));
      },
    });
  }
}
