import { Routes } from '@angular/router';
import { authGuard, guestGuard, passwordChangeGuard, usersGuard, workGuard } from './core/auth.guard';
import { Login } from './features/auth/login';
import { ChangePassword } from './features/auth/change-password';
import { Shell } from './core/shell';
import { Timesheets } from './features/timesheets/timesheets';
import { IssueList } from './features/issues/issue-list';
import { Board } from './features/board/board';
import { IssueDetail } from './features/issues/issue-detail';
import { Users } from './features/users/users';

export const routes: Routes = [
  { path: 'login', component: Login, canActivate: [guestGuard] },
  { path: 'change-password', component: ChangePassword, canActivate: [passwordChangeGuard] },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'issues' }, // HR is sent on to /users by workGuard
      { path: 'issues', component: IssueList, canActivate: [workGuard] },
      { path: 'issues/:id', component: IssueDetail, canActivate: [workGuard] },
      { path: 'boards', component: Board, canActivate: [workGuard] },
      { path: 'timesheets', component: Timesheets, canActivate: [workGuard] },
      { path: 'users', component: Users, canActivate: [usersGuard] },
    ],
  },
  { path: '**', redirectTo: '' },
];
