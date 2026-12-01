import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Signed-in users only. Someone with a temporary password is sent to choose a new one first. */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  if (auth.mustChangePassword()) return router.createUrlTree(['/change-password']);
  return true;
};

/** Login page: signed-in users go to their own home instead. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? inject(Router).createUrlTree([auth.homeUrl()]) : true;
};

/** The change-password page: signed-in users who actually have a temporary password. */
export const passwordChangeGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  return auth.mustChangePassword() ? true : router.createUrlTree([auth.homeUrl()]);
};

/** Issues, boards and timesheets: everyone except HR (HR works with accounts only). */
export const workGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.usesProjects() ? true : inject(Router).createUrlTree([auth.homeUrl()]);
};

/** The Users page: HR and Admin. */
export const usersGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.canManageUsers() ? true : inject(Router).createUrlTree([auth.homeUrl()]);
};
