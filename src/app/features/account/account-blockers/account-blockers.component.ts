import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { AccountBlocker } from '../account.service';

/**
 * What stands between somebody and deleting their account, or their agency.
 *
 * One component for both because the server sends both lists in the same
 * shape, and the point of each line is the same: name the thing, and say what
 * to do about it. A disabled delete button with no reason beside it reads as
 * the site being broken.
 */
@Component({
  selector: 'app-account-blockers',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  template: `
    <div class="blockers" *ngIf="blockers.length > 0" role="alert">
      <strong class="blockers-title">
        <i class="mdi mdi-alert-circle-outline"></i>
        {{ (scope === 'agency' ? 'account.agency.blockedTitle' : 'account.delete.blockedTitle') | t }}
      </strong>

      <ul>
        <li *ngFor="let blocker of blockers">
          <ng-container [ngSwitch]="blocker.kind">

            <ng-container *ngSwitchCase="'primaryAdmin'">
              <span>{{ 'account.delete.blockerPrimaryAdmin' | t: { agency: blocker.title } }}</span>
              <span class="note">{{ 'account.delete.handOverNote' | t }}</span>
              <a class="link" routerLink="/agent/settings">{{ 'account.delete.openConsole' | t }}</a>
            </ng-container>

            <ng-container *ngSwitchCase="'tenancy'">
              <span *ngIf="scope === 'user'">
                {{ 'account.delete.blockerTenancy' | t: { title: blocker.title, code: blocker.code ?? '', role: roleLabel(blocker.role) } }}
              </span>
              <span *ngIf="scope === 'agency'">
                {{ 'account.agency.blockerTenancy' | t: { title: blocker.title, code: blocker.code ?? '' } }}
              </span>

              <!-- The person's own tenancies only. One an agency colleague
                   manages is not necessarily one this person can open. -->
              <a class="link" *ngIf="scope === 'user' && blocker.code"
                 [routerLink]="['/user-profile/tenancies', blocker.code]">
                {{ 'account.delete.openTenancy' | t }}
              </a>
            </ng-container>

            <!-- A kind this build does not know yet: its title is still the
                 server's description of it. -->
            <span *ngSwitchDefault>{{ blocker.title }}</span>
          </ng-container>
        </li>
      </ul>
    </div>
  `,
  styles: [`
    .blockers {
      border: 1px solid #fecaca;
      background: #fef2f2;
      color: #7f1d1d;
      border-radius: 10px;
      padding: 0.75rem 0.9rem;
      font-size: 0.83rem;
    }

    .blockers-title {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      font-weight: 700;
      margin-bottom: 0.35rem;
    }

    ul { margin: 0; padding-left: 1.1rem; list-style: disc; }
    li { margin: 0.3rem 0; }
    li > span, li .note { display: block; }
    .note { color: #991b1b; opacity: 0.85; font-size: 0.78rem; margin-top: 0.15rem; }
    .link { color: #1d4ed8; font-weight: 600; text-decoration: underline; }

    :host-context(.dark) .blockers {
      border-color: #7f1d1d;
      background: rgba(127, 29, 29, 0.25);
      color: #fecaca;
    }

    :host-context(.dark) .note { color: #fecaca; }
    :host-context(.dark) .link { color: #93c5fd; }
  `]
})
export class AccountBlockersComponent {
  private readonly i18n = inject(I18nService);

  @Input() blockers: AccountBlocker[] = [];
  @Input() scope: 'user' | 'agency' = 'user';

  /** "tenant", "landlord", "property manager" - in the reader's language. */
  roleLabel(role: string): string {
    const key = `account.role.${role}`;
    const text = this.i18n.t(key);

    // Falls back to the server's own word for a role this build has no name for.
    return text === key ? role : text;
  }
}
