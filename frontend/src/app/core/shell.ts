import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './auth.service';
import { ROLE_LABELS } from './roles';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell" [class.collapsed]="collapsed()">
      <aside class="sidebar">
        <div class="brand">
          <span class="logo">TF</span>
          @if (!collapsed()) { <span class="brand-name">TaskFlow</span> }
        </div>
        <nav>
          @if (auth.usesProjects()) {
            <a routerLink="/issues" routerLinkActive="active"><span class="ico">&#10003;</span>@if (!collapsed()) { Issues }</a>
            <a routerLink="/boards" routerLinkActive="active"><span class="ico">&#9638;</span>@if (!collapsed()) { Agile Boards }</a>
            <a routerLink="/timesheets" routerLinkActive="active"><span class="ico">&#9719;</span>@if (!collapsed()) { Timesheets }</a>
          }
          @if (auth.canManageUsers()) {
            <a routerLink="/users" routerLinkActive="active"><span class="ico">&#9786;</span>@if (!collapsed()) { Users }</a>
          }
        </nav>
        <div class="spacer"></div>
        <div class="user">
          <span class="avatar">{{ auth.initials() }}</span>
          @if (!collapsed()) {
            <span class="who">
              <span class="uname">{{ auth.user()?.fullName }}</span>
              <span class="role">{{ roleLabel() }}</span>
            </span>
            <button class="link" (click)="auth.logout()" title="Sign out">Sign out</button>
          }
        </div>
        <button class="link collapse" (click)="collapsed.set(!collapsed())">
          {{ collapsed() ? '»' : '« Collapse' }}
        </button>
      </aside>
      <main class="content"><router-outlet /></main>
    </div>
  `,
  styles: `
    .shell { display: grid; grid-template-columns: 240px 1fr; height: 100vh; }
    .shell.collapsed { grid-template-columns: 64px 1fr; }
    .sidebar { display: flex; flex-direction: column; padding: 16px 10px;
      background: linear-gradient(180deg, #2a1650 0%, #1a1033 100%); color: #e8e3f5; }
    .brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 20px; font-size: 22px; font-weight: 700; }
    .logo { display: inline-grid; place-items: center; width: 34px; height: 34px; border-radius: 8px;
      background: linear-gradient(135deg, #ff318c, #7c3aed); color: #fff; font-size: 14px; }
    nav a { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 8px;
      color: #cfc7e6; text-decoration: none; font-size: 15px; }
    nav a:hover { background: rgba(255, 255, 255, .06); }
    nav a.active { background: rgba(255, 255, 255, .12); color: #fff; }
    .ico { width: 20px; text-align: center; }
    .spacer { flex: 1; }
    .user { display: flex; align-items: center; gap: 10px; padding: 10px 8px; flex-wrap: wrap; }
    .avatar { display: inline-grid; place-items: center; width: 34px; height: 34px; border-radius: 50%;
      background: #a855f7; color: #fff; font-size: 13px; font-weight: 600; }
    .who { display: flex; flex-direction: column; flex: 1; min-width: 0; }
    .uname { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .role { font-size: 11px; color: #b9aee0; }
    .link { background: none; border: 0; color: #b9aee0; cursor: pointer; font-size: 13px; padding: 6px 8px; text-align: left; }
    .link:hover { color: #fff; }
    .content { overflow: auto; background: #1b1a24; }
  `,
})
export class Shell implements OnInit {
  protected auth = inject(AuthService);

  ngOnInit(): void {
    // pick up a role change made by HR since this person last signed in (errors are handled by the interceptor)
    this.auth.refresh().subscribe({ error: () => undefined });
  }
  protected collapsed = signal(false);
  protected roleLabel = computed(() => (this.auth.role() ? ROLE_LABELS[this.auth.role()!] : ''));
}
