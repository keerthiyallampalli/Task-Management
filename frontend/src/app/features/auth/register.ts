import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink],
  styleUrl: './auth-form.scss',
  template: `
    <div class="auth-page">
      <form class="card" (ngSubmit)="submit()" #f="ngForm">
        <div class="brand"><span class="logo">TF</span> TaskFlow</div>
        <h2>Create your account</h2>

        <label for="fn">Full name</label>
        <input id="fn" name="fn" [(ngModel)]="fullName" required />

        <label for="un">Username</label>
        <input id="un" name="un" [(ngModel)]="username" required minlength="3" autocomplete="username" />

        <label for="em">Email</label>
        <input id="em" name="em" type="email" [(ngModel)]="email" required email autocomplete="email" />

        <label for="pw">Password (min 6 characters)</label>
        <input id="pw" name="pw" type="password" [(ngModel)]="password" required minlength="6" autocomplete="new-password" />

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <button class="primary" type="submit" [disabled]="f.invalid || busy()">
          {{ busy() ? 'Creating…' : 'Create account' }}
        </button>
        <div class="alt">Already have an account? <a routerLink="/login">Sign in</a></div>
      </form>
    </div>
  `,
})
export class Register {
  private auth = inject(AuthService);
  private router = inject(Router);

  protected fullName = '';
  protected username = '';
  protected email = '';
  protected password = '';
  protected busy = signal(false);
  protected error = signal('');

  protected submit(): void {
    this.busy.set(true);
    this.error.set('');
    this.auth
      .register({ fullName: this.fullName, username: this.username, email: this.email, password: this.password })
      .subscribe({
        next: () => this.router.navigateByUrl('/'),
        error: (e: HttpErrorResponse) => {
          this.busy.set(false);
          const validation = e.error?.errors ? Object.values(e.error.errors).flat().join(' ') : null;
          this.error.set(e.status === 0 ? 'Cannot reach the server.' : (e.error?.message ?? validation ?? 'Registration failed.'));
        },
      });
  }
}
