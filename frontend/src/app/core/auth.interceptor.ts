import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token;
  const authed = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authed).pipe(
    catchError((err: HttpErrorResponse) => {
      // Expired/invalid token on a protected call: sign out (but not for the login call itself).
      if (err.status === 401 && !req.url.includes('/auth/login') && auth.isLoggedIn()) {
        auth.logout();
      }
      // HR reset this person's password while they were signed in: they must choose a new one now.
      if (err.status === 403 && err.error?.code === 'PASSWORD_CHANGE_REQUIRED' && auth.isLoggedIn()) {
        auth.markPasswordChangeRequired();
        router.navigateByUrl('/change-password');
      }
      return throwError(() => err);
    }),
  );
};
