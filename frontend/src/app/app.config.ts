import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { RouterFeatures, provideRouter, withHashLocation } from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth.interceptor';

// Hash URLs (/#/issues) need no server-side fallback to index.html, which makes static hosting trivial.
const routerFeatures: RouterFeatures[] = environment.useHashRouting ? [withHashLocation()] : [];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, ...routerFeatures),
    provideHttpClient(withInterceptors([authInterceptor])),
  ],
};
