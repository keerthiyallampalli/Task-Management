import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProjectService } from '../../core/issue.service';
import { Project } from '../../core/models';

const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9]{1,9}$/;

/** "Athena Platform" -> "AP", "Website" -> "WEBS" (a starting suggestion the user can edit). */
export function suggestProjectKey(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const raw = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 4);
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
}

@Component({
  selector: 'app-create-project-dialog',
  imports: [FormsModule],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <form class="dialog" (click)="$event.stopPropagation()" (ngSubmit)="save()" #f="ngForm" role="dialog" aria-label="New project">
        <header>
          <h2>New project</h2>
          <button type="button" class="x" (click)="closed.emit()" aria-label="Close">&times;</button>
        </header>

        <div class="field">
          <label for="pname">Name</label>
          <input id="pname" name="pname" [ngModel]="name" (ngModelChange)="onName($event)" required maxlength="120" placeholder="e.g. Athena Platform" />
        </div>

        <div class="field">
          <label for="pkey">Key (2-10 letters or digits, used in issue IDs like {{ key || 'KEY' }}-1)</label>
          <input id="pkey" name="pkey" [ngModel]="key" (ngModelChange)="onKey($event)" required maxlength="10" placeholder="e.g. ATHENA" />
          @if (key && !keyValid()) { <span class="field-error">Start with a letter; use only letters and digits (2-10 characters).</span> }
        </div>

        <div class="field">
          <label for="pdesc">Description</label>
          <textarea id="pdesc" name="pdesc" [(ngModel)]="description" rows="3" maxlength="2000" placeholder="Optional"></textarea>
        </div>

        @if (error()) { <div class="error" role="alert">{{ error() }}</div> }

        <footer>
          <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="!name.trim() || !keyValid() || busy()">{{ busy() ? 'Creating…' : 'Create project' }}</button>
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
    .error { padding: 10px 12px; border-radius: 8px; background: #4a1d2b; color: #ffb4c4; font-size: 14px; }
    footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
  `,
})
export class CreateProjectDialog {
  private api = inject(ProjectService);

  readonly created = output<Project>();
  readonly closed = output<void>();

  protected name = '';
  protected key = '';
  protected description = '';
  private keyTouched = false;
  protected busy = signal(false);
  protected error = signal('');

  protected keyValid = () => KEY_PATTERN.test(this.key);

  protected onName(value: string): void {
    this.name = value;
    if (!this.keyTouched) this.key = suggestProjectKey(value);
  }

  protected onKey(value: string): void {
    this.keyTouched = true;
    this.key = value.toUpperCase();
  }

  protected save(): void {
    if (!this.name.trim() || !this.keyValid()) return;
    this.busy.set(true);
    this.error.set('');
    this.api.create(this.key, this.name.trim(), this.description.trim() || null).subscribe({
      next: (p) => this.created.emit(p),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        const validation = e.error?.errors ? Object.values(e.error.errors).flat().join(' ') : null;
        this.error.set(e.error?.message ?? validation ?? 'Could not create the project.');
      },
    });
  }
}
