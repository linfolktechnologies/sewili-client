import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AgentAccessService } from '../user-profile/agent-dashboard/agent-access.service';
import {
  DomainVerificationState,
  TenantAgentService,
  TenantContext
} from '../user-profile/agent-dashboard/tenant-agent.service';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { FEATURE, PermissionsService } from '../../shared/services/permissions.service';
import { AuthLoginService } from '../auth/auth.service';

/**
 * The agency console: a full-page workspace, opened in its own tab.
 *
 * Deliberately not inside the public site's shell. Someone administering an
 * agency is doing a different job from someone browsing property, and the site
 * navbar - search, favourites, "add a post" - is noise against it. Its own tab
 * also means the console survives whatever the person was doing on the site.
 *
 * The shell owns the lock. Every child route assumes an elevated session,
 * because none of them render until this component has one.
 */
@Component({
  selector: 'app-agent-console',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  templateUrl: './agent-console.component.html',
  styleUrl: './agent-console.component.scss'
})
export class AgentConsoleComponent implements OnInit {
  private readonly access = inject(AgentAccessService);
  private readonly tenant = inject(TenantAgentService);

  context: TenantContext | null = null;

  password = '';
  isConfirming = false;
  confirmError = '';
  isChecking = true;

  /** Collapsed on small screens, where a permanent sidebar eats the page. */
  isNavOpen = false;

  /**
   * Domain verification, opened from the chip in the topbar.
   *
   * Lives in the shell rather than on the settings page because the chip is in
   * the shell: an unverified agency cannot publish its own adverts, so the fact
   * follows the administrator around, and so should the way to fix it.
   */
  domain: DomainVerificationState | null = null;
  isDomainOpen = false;
  domainEmail = '';
  domainCode = '';
  isSendingCode = false;
  isCheckingCode = false;
  domainError = '';
  domainNotice = '';

  /**
   * Every section, and who it is for.
   *
   * An approver administers an agency's adverts and nothing else - not its
   * people, its billing, its profile, and not the summary of the agency as a
   * whole. Offering them those pages opens screens whose calls the API refuses,
   * which is exactly what a menu is meant to prevent.
   *
   * Overview and analytics were open to them and are not any more. Both read
   * across the whole agency - every advert, every figure - and an approver's
   * business is the queue of adverts waiting on a decision. Overview also
   * reaches for the agency context, so leaving it as the landing page meant an
   * approver's first screen was one they had no business seeing.
   */
  /**
   * The console's sections, and the two independent things that gate them.
   *
   * adminOnly asks who this person is; feature asks what the agency pays for.
   * They are separate on purpose and both must pass: an agency on the right
   * plan is still full of people who may not manage staff, and an administrator
   * of an agency that has not bought the tier has nothing to administer.
   *
   * A section with no feature is part of the console itself rather than
   * something sold on top of it.
   */
  private readonly allSections = [
    { path: 'overview', label: 'agent.navOverview', icon: 'mdi-view-dashboard-outline', adminOnly: true, feature: '' },
    { path: 'adverts', label: 'agent.navAdverts', icon: 'mdi-home-city-outline', adminOnly: false, feature: '' },
    { path: 'team', label: 'agent.navTeam', icon: 'mdi-account-group-outline', adminOnly: true, feature: FEATURE.employeeManagement },
    { path: 'analytics', label: 'agent.navAnalytics', icon: 'mdi-chart-line', adminOnly: true, feature: FEATURE.analyticsDashboard },
    { path: 'settings', label: 'agent.navSettings', icon: 'mdi-cog-outline', adminOnly: true, feature: '' },
    // The videographer's jobs. Not the agency's to grant or sell: it follows
    // the person's own role, so it shows for any member who films for Sewili.
    { path: 'media-work', label: 'profile.mediaWork', icon: 'mdi-video-outline', adminOnly: false, feature: '', videographerOnly: true }
  ];

  private readonly permissions = inject(PermissionsService);

  private readonly auth = inject(AuthLoginService);

  get sections() {
    return this.allSections.filter((section) =>
      (!section.adminOnly || this.isTenantAdmin)
      && (!section.feature || this.permissions.hasFeature(section.feature))
      && (!(section as { videographerOnly?: boolean }).videographerOnly || this.isVideographer));
  }

  /**
   * The role saved from the sign-in token ("Videographer"), or the server's
   * answer that this person may attach tours. The saved roles can be missing
   * or out of date; the permissions are read fresh on every visit.
   */
  get isVideographer(): boolean {
    return this.auth.getRoles().some((role) => String(role).toUpperCase() === 'VIDEOGRAPHER')
      || this.permissions.has('Admin.AttachVirtualTour');
  }

  /** Administers the agency itself, as opposed to only its adverts. */
  get isTenantAdmin(): boolean {
    return this.access.status()?.isTenantAdmin === true;
  }

  ngOnInit(): void {
    // The plan, alongside the elevation check. Both answers are needed before
    // the menu is honest, and asking for them in parallel means the console
    // does not draw twice.
    this.permissions.load().subscribe();

    this.access.refresh().subscribe(() => {
      this.isChecking = false;

      if (this.access.isElevated()) {
        this.loadContext();
      }
    });
  }

  get isElevated(): boolean {
    return this.access.isElevated();
  }

  get canEnter(): boolean {
    return this.access.canEnter();
  }

  get status() {
    return this.access.status();
  }

  get agentName(): string {
    return this.context?.agentName || this.access.agentName() || 'Your agency';
  }

  get minutesRemaining(): number {
    return this.access.minutesRemaining();
  }

  /** The first letters of the agency name, for the badge before a logo is set. */
  get initials(): string {
    return this.agentName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() ?? '')
      .join('');
  }

  confirm(): void {
    if (!this.password) {
      this.confirmError = 'Enter your password to continue.';
      return;
    }

    this.isConfirming = true;
    this.confirmError = '';

    this.access.confirm(this.password).subscribe({
      next: () => {
        this.isConfirming = false;

        // Cleared as soon as it has been used; there is no reason for it to
        // stay bound to an input for the rest of the session.
        this.password = '';
        this.loadContext();
      },
      error: (error) => {
        this.isConfirming = false;
        this.password = '';
        this.confirmError = error?.message || 'That password was not correct.';
      }
    });
  }

  endSession(): void {
    this.access.end().subscribe(() => this.context = null);
  }

  // ---------- domain verification ----------

  openDomain(): void {
    if (this.context?.domainVerified) {
      return;
    }

    // Belt and braces with the disabled chip. Verifying a domain is an
    // administrator's act and the endpoints behind this dialog are all
    // Tenant.Admin, so opening it as an approver could only produce a row of
    // refusals.
    if (!this.isTenantAdmin) {
      return;
    }

    this.isDomainOpen = true;
    this.domainError = '';
    this.domainNotice = '';
    this.domainCode = '';

    this.tenant.getDomainState().subscribe({
      next: (state) => {
        this.domain = state;

        // Somebody who asked for a code, closed the dialog and came back should
        // land on the step they were actually on, not start again.
        this.domainEmail = state?.sentTo ?? '';
      },
      error: () => this.domain = null
    });
  }

  closeDomain(): void {
    this.isDomainOpen = false;
  }

  sendDomainCode(): void {
    this.isSendingCode = true;
    this.domainError = '';
    this.domainNotice = '';

    this.tenant.startDomainVerification(this.domainEmail.trim()).subscribe({
      next: (state) => {
        this.isSendingCode = false;
        this.domain = state;
        this.domainNotice = state?.message || '';
      },
      error: (error) => {
        this.isSendingCode = false;

        // The API's own words. It knows whether the problem was a public
        // mailbox, the wrong domain, or no domain set at all; a generic
        // "invalid email" here would throw all three away.
        this.domainError = error?.message || 'The code could not be sent.';
      }
    });
  }

  confirmDomainCode(): void {
    this.isCheckingCode = true;
    this.domainError = '';
    this.domainNotice = '';

    this.tenant.confirmDomainVerification(this.domainCode.trim()).subscribe({
      next: (state) => {
        this.isCheckingCode = false;
        this.domain = state;
        this.domainNotice = state?.message || '';

        if (state?.domainVerified && this.context) {
          // The chip in the topbar reads from the context, so it is corrected
          // here rather than waiting for the next page load to catch up.
          this.context = { ...this.context, domainVerified: true };
        }
      },
      error: (error) => {
        this.isCheckingCode = false;
        this.domainError = error?.message || 'That code could not be checked.';
      }
    });
  }

  /** Back to the address step, to send to a different mailbox. */
  useAnotherEmail(): void {
    if (this.domain) {
      this.domain = { ...this.domain, awaitingCode: false };
    }

    this.domainCode = '';
    this.domainError = '';
    this.domainNotice = '';
  }

  private loadContext(): void {
    // Seat reconciliation is an administrator's business - it is about what the
    // agency is paying for - and the endpoint is behind Tenant.Admin. It used
    // to run for whoever opened the console, so every approver's first act on
    // arriving was a 403 against admin-api. It was swallowed and the console
    // still loaded, which only made it harder to see.
    if (!this.isTenantAdmin) {
      this.readContext();
      return;
    }

    // Reconciled first, so a seat paid for on the way in is already granting
    // its role by the time anything renders.
    this.tenant.syncSeats().subscribe(() => this.readContext());
  }

  private readContext(): void {
    this.tenant.getContext().subscribe({
      next: (context) => this.context = context,
      error: () => this.context = null
    });
  }
}
