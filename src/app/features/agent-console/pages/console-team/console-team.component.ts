import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AgentInvitation,
  TenantAgentService,
  TenantContext,
  TenantEmployee,
  TenantSeat,
  TenantSeatPlan
} from '../../../user-profile/agent-dashboard/tenant-agent.service';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';
import { FEATURE, PermissionsService, UNLIMITED } from '../../../../shared/services/permissions.service';

/**
 * The people in the agency, the invitations still outstanding, and the paid
 * seats behind the roles.
 *
 * Adding someone and inviting them are one action here, because they are one
 * intention: get this person into the agency. Which of the two happened depends
 * on whether they already have an account, which the administrator has no way
 * of knowing and should not have to guess at.
 */
@Component({
  selector: 'app-console-team',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe],
  templateUrl: './console-team.component.html'
})
export class ConsoleTeamComponent implements OnInit {
  private readonly tenant = inject(TenantAgentService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  employees: TenantEmployee[] = [];
  invitations: AgentInvitation[] = [];
  private readonly permissions = inject(PermissionsService);

  readonly FEATURE = FEATURE;

  seats: TenantSeat[] = [];
  plans: TenantSeatPlan[] = [];

  isLoading = true;
  loadError = '';
  notice = '';
  busyId = 0;

  /** The add form. */
  isAdding = false;
  newIdentifier = '';
  newCanApprove = false;

  /** A link to hand over when the invitation email has not arrived. */
  lastInviteUrl = '';
  copied = false;

  buyingForUserId = 0;

  /**
   * What Stripe sent the buyer back with, once it has been settled.
   * Shown as a dialog because they have just left the site and come back, and
   * a line of text at the top of a long page is easy to walk straight past.
   */
  purchase: TenantSeat | null = null;
  purchaseError = '';
  isConfirming = false;

  /** Sewili's own agency: the Videographer button is offered only there. */
  isPlatformAgency = false;

  /** The agency plan's size and how much of it is used. */
  context: TenantContext | null = null;

  ngOnInit(): void {
    this.load();

    // Per-person plans are no longer sold (2026-10-19): the agency plan,
    // Standard Agent or Agent Plus, covers everyone. Only a payment that was
    // already under way when that changed still comes back here.
    this.settleReturnFromStripe();
  }

  /** Re-read with the roster, since adding and removing people moves the count. */
  private loadContext(): void {
    this.tenant.getContext().subscribe({
      next: (context) => {
        this.context = context;
        this.isPlatformAgency = context?.isPlatformAgency === true;
      },
      error: () => {
        this.context = null;
        this.isPlatformAgency = false;
      }
    });
  }

  /** Null when the plan has no limit. */
  get teamLimit(): number | null {
    return this.context?.employeeLimit ?? null;
  }

  /** People already in, plus invitations still open: both hold a place. */
  get teamUsed(): number {
    return (this.context?.activeEmployeeCount ?? 0) + (this.context?.pendingInvitationCount ?? 0);
  }

  get teamFull(): boolean {
    return this.teamLimit !== null && this.teamUsed >= this.teamLimit;
  }

  /**
   * Stripe returns the buyer here with the seat and session on the URL. The
   * seat is settled from them before anything else, so the roster below is
   * already right by the time it renders - and the parameters are dropped from
   * the address bar so a refresh does not re-run any of it.
   */
  private settleReturnFromStripe(): void {
    const params = this.route.snapshot.queryParamMap;
    const seatId = Number(params.get('seatId') || 0);

    if (!seatId) {
      return;
    }

    const sessionId = params.get('session_id');
    this.isConfirming = true;

    this.tenant.confirmSeat(seatId, sessionId).subscribe({
      next: (seat) => {
        this.isConfirming = false;
        this.purchase = seat;

        if (seat && seat.status !== 'Active') {
          // Cancelled, or the payment has not landed yet. Said plainly rather
          // than shown as a success the roster then contradicts.
          this.purchaseError = sessionId
            ? 'That payment has not come through yet. It will appear here once it does.'
            : 'That purchase was cancelled. Nothing has been charged.';
        }

        // Roles follow seats, so the roster is reloaded rather than patched.
        this.load();
      },
      error: (error) => {
        this.isConfirming = false;
        this.purchaseError = error?.message || 'That purchase could not be confirmed.';
      }
    });

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true
    });
  }

  dismissPurchase(): void {
    this.purchase = null;
    this.purchaseError = '';
  }

  load(): void {
    this.isLoading = true;
    this.loadError = '';

    this.tenant.getEmployees().subscribe({
      next: (employees) => {
        this.isLoading = false;
        this.employees = employees;
      },
      error: (error) => {
        this.isLoading = false;
        this.employees = [];
        this.loadError = error?.message || 'The team could not be loaded.';
      }
    });

    this.tenant.getInvitations().subscribe({
      next: (invitations) => this.invitations = invitations.filter((i) => i.status === 'Pending'),
      error: () => this.invitations = []
    });

    this.loadContext();
  }

  // ---------- adding ----------

  openAdd(): void {
    this.isAdding = true;
    this.newIdentifier = '';
    this.newCanApprove = false;
    this.lastInviteUrl = '';
  }

  add(): void {
    const identifier = this.newIdentifier.trim();

    if (!identifier) {
      this.loadError = 'Enter the email address or username of the person to add.';
      return;
    }

    this.busyId = -1;
    this.notice = '';
    this.loadError = '';
    this.lastInviteUrl = '';

    this.tenant.addEmployee(identifier, this.newCanApprove).subscribe({
      next: (result) => {
        this.busyId = 0;
        this.isAdding = false;
        this.notice = result?.message || `${identifier} was added.`;

        // Kept where the administrator can copy it. Email delivery is the one
        // step of this flow nobody here controls.
        this.lastInviteUrl = result?.invitation?.inviteUrl || '';
        this.load();
      },
      error: (error) => {
        this.busyId = 0;
        this.loadError = error?.message || 'That did not work.';
      }
    });
  }

  copyInvite(url: string): void {
    navigator.clipboard?.writeText(url).then(
      () => {
        this.copied = true;
        setTimeout(() => this.copied = false, 2000);
      },
      () => this.copied = false
    );
  }

  revoke(invitation: AgentInvitation): void {
    this.busyId = -invitation.invitationId;
    this.tenant.revokeInvitation(invitation.invitationId).subscribe({
      next: () => {
        this.busyId = 0;
        this.load();
      },
      error: (error) => {
        this.busyId = 0;
        this.loadError = error?.message || 'The invitation could not be revoked.';
      }
    });
  }

  // ---------- people ----------

  toggleActive(employee: TenantEmployee): void {
    this.act(employee, this.tenant.setState(employee.userId, !employee.isActive));
  }

  toggleApproval(employee: TenantEmployee): void {
    this.act(employee, this.tenant.setApproval(employee.userId, !employee.canApproveAdverts));
  }

  /**
   * Gives or takes the VIDEOGRAPHER role. They see Media bookings at their
   * next sign in, because the website reads roles from the sign-in token.
   */
  toggleVideographer(employee: TenantEmployee): void {
    this.act(employee, this.tenant.setVideographer(employee.userId, !employee.isVideographer));
  }

  remove(employee: TenantEmployee): void {
    this.act(employee, this.tenant.removeEmployee(employee.userId));
  }

  private act(employee: TenantEmployee, call: any): void {
    this.busyId = employee.userId;
    this.notice = '';
    this.loadError = '';

    call.subscribe({
      next: () => {
        this.busyId = 0;
        this.load();
      },
      error: (error: any) => {
        this.busyId = 0;
        this.loadError = error?.message || 'That did not work.';
      }
    });
  }

  // ---------- paid seats ----------

  hasRole(employee: TenantEmployee, role: string): boolean {
    return employee.roles.some((r) => r.toUpperCase() === role.toUpperCase());
  }

  /**
   * The seat behind a plan for one person, whatever state it is in.
   *
   * The role alone is not enough to decide whether to offer a plan: a seat that
   * has been paid for but whose webhook has not landed grants no role yet, and
   * offering the plan again would take the money twice.
   */
  seatFor(employee: TenantEmployee, role: string): TenantSeat | undefined {
    return this.seats.find((s) =>
      s.userId === employee.userId
      && s.role.toUpperCase() === role.toUpperCase()
      && (s.status === 'Active' || s.status === 'PendingPayment'));
  }

  /** True once the plan is theirs - by role, or by a seat already paid for. */
  isOnPlan(employee: TenantEmployee, role: string): boolean {
    return this.hasRole(employee, role) || this.seatFor(employee, role)?.status === 'Active';
  }

  isAwaitingPayment(employee: TenantEmployee, role: string): boolean {
    return this.seatFor(employee, role)?.status === 'PendingPayment';
  }

  /** Nobody should be on two paid tiers at once, so the others are withdrawn. */
  isOnAnotherPlan(employee: TenantEmployee, role: string): boolean {
    return this.plans.some((p) => p.role !== role && this.isOnPlan(employee, p.role));
  }

  planStateFor(employee: TenantEmployee, role: string): 'active' | 'pending' | 'blocked' | 'offer' {
    if (this.isOnPlan(employee, role)) {
      return 'active';
    }

    if (this.isAwaitingPayment(employee, role)) {
      return 'pending';
    }

    return this.isOnAnotherPlan(employee, role) ? 'blocked' : 'offer';
  }

  /**
   * Sends the buyer to Stripe. The role is granted when the payment lands, not
   * here, so nothing is assumed about the outcome of leaving the page.
   */
  buySeat(employee: TenantEmployee, role: string): void {
    // Guarded here as well as in the API, so a stale page cannot start a second
    // checkout for a plan somebody already holds.
    if (this.planStateFor(employee, role) !== 'offer') {
      return;
    }

    this.buyingForUserId = employee.userId;
    this.loadError = '';

    this.tenant.buySeat(employee.userId, role).subscribe({
      next: (checkout) => {
        this.buyingForUserId = 0;

        if (checkout?.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }

        this.loadError = 'The payment page could not be opened.';
      },
      error: (error) => {
        this.buyingForUserId = 0;
        this.loadError = error?.message || 'The payment page could not be opened.';
      }
    });
  }

  releaseSeat(seat: TenantSeat): void {
    this.busyId = -seat.seatId;
    this.tenant.releaseSeat(seat.seatId).subscribe({
      next: () => {
        this.busyId = 0;
        this.load();
      },
      error: (error) => {
        this.busyId = 0;
        this.loadError = error?.message || 'The seat could not be released.';
      }
    });
  }

  get activeSeats(): TenantSeat[] {
    return this.seats.filter((s) => s.status === 'Active');
  }

  /**
   * How many seats the plan allows, or UNLIMITED.
   *
   * The Agent tier does not cap seats - they are bought one at a time, so what
   * an agency may have is what it has paid for. A cap appears only when
   * somebody has been given one deliberately, as an override, which is how a
   * deal for a fixed number gets recorded.
   */
  get seatAllowance(): number {
    return this.permissions.limit(FEATURE.seats);
  }

  get seatsAreCapped(): boolean {
    const allowance = this.seatAllowance;
    return allowance !== UNLIMITED && allowance > 0;
  }

  /** True once the agency is at its ceiling, so the buy button can say why. */
  get seatsExhausted(): boolean {
    return this.seatsAreCapped && this.activeSeats.length >= this.seatAllowance;
  }

  lockReason(employee: TenantEmployee): string {
    return employee.isPrimaryAdmin
      ? 'The founding administrator cannot be removed or disabled.'
      : '';
  }
}
