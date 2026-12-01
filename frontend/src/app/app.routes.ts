import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';
import { Login } from './features/auth/login';
import { Register } from './features/auth/register';
import { Shell } from './core/shell';
import { Timesheets } from './features/timesheets/timesheets';
import { IssueList } from './features/issues/issue-list';
import { Board } from './features/board/board';
import { IssueDetail } from './features/issues/issue-detail';

export const routes: Routes = [
  { path: 'login', component: Login, canActivate: [guestGuard] },
  { path: 'register', component: Register, canActivate: [guestGuard] },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'issues' },
      { path: 'issues', component: IssueList },
      { path: 'issues/:id', component: IssueDetail },
      { path: 'boards', component: Board },
      { path: 'timesheets', component: Timesheets },
    ],
  },
  { path: '**', redirectTo: '' },
];
