import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { AuthLoginService } from '../auth/auth.service';
import { AgencyPlanService, AgentSubscription } from './agency-plan.service';

/**
 * The last step of buying an agency: describing it.
 *
 * Reached from Stripe, so it settles the payment first - the webhook cannot
 * reach a machine that is not on the internet, and in production it can be
 * late. Until that is settled there is nothing to attach an agency to.
 */
@Component({
  selector: 'app-agency-setup',
  standalone: true,
  imports: [CommonModule, FormsModule, NavbarFullComponent, TranslatePipe],
  templateUrl: './agency-setup.component.html',
  styleUrl: './pricing.component.scss'
})
export class AgencySetupComponent implements OnInit {
  private readonly plans = inject(AgencyPlanService);
  private readonly authService = inject(AuthLoginService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  subscription: AgentSubscription | null = null;

  isChecking = true;
  isSaving = false;
  loadError = '';

  name = '';
  title = '';
  domainName = '';
  description = '';

  /** Set once the agency exists, because the session will not carry the role yet. */
  createdAgency: { name: string } | null = null;

  ngOnInit(): void {
    const planId = Number(this.route.snapshot.queryParamMap.get('agentPlan') || 0);
    const sessionId = this.route.snapshot.queryParamMap.get('session_id');

    if (planId > 0) {
      // Straight off the back of Stripe. Settle before anything is drawn, so
      // the page never asks for agency details against an unpaid plan.
      this.plans.confirm(planId, sessionId).subscribe({
        next: (result) => this.settle(result),
        error: (error) => {
          this.isChecking = false;
          this.loadError = error?.message || 'That payment could not be confirmed.';
        }
      });

      // The parameters have done their job; a refresh should not re-run them.
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
      return;
    }

    this.plans.getMine().subscribe((mine) => this.settle(mine));
  }

  private settle(subscription: AgentSubscription | null): void {
    this.isChecking = false;
    this.subscription = subscription;

    if (!subscription?.isActive) {
      // Nothing paid for, so there is nothing to set up.
      this.router.navigate(['/pricing']);
      return;
    }

    if (!subscription.awaitingAgencyDetails) {
      // Already described. Nothing to do here.
      this.toastr.info(`${subscription.agentName} is already set up.`);
      this.router.navigate(['/agent']);
    }
  }

  save(): void {
    const name = this.name.trim();

    if (name.length < 2) {
      this.loadError = 'Your agency needs a name.';
      return;
    }

    this.isSaving = true;
    this.loadError = '';

    this.authService
      .createAgency({
        Name: name,
        Title: this.title.trim() || name,
        DomainName: this.domainName.trim(),
        Description: this.description.trim()
      })
      .subscribe({
        next: (result: any) => {
          this.isSaving = false;
          this.createdAgency = { name: result?.agency?.name || name };
        },
        error: (error) => {
          this.isSaving = false;
          this.loadError = error?.message || 'Your agency could not be created.';
        }
      });
  }

  /**
   * Signing out is the last step, not an inconvenience.
   *
   * Roles travel in the session and this one was granted after it began, so the
   * console would refuse until they sign in again. Better to say so and send
   * them there than to open a dashboard that returns nothing but refusals.
   */
  finish(): void {
    this.authService.clearClientAuthState();
    this.authService.logout().subscribe({ next: () => {}, error: () => {} });
    this.router.navigate(['/auth/login'], { queryParams: { returnUrl: '/agent' } });
  }
}
