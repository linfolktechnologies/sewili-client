import { Routes } from '@angular/router';
import { emailVerifiedGuard } from './shared/guards/email-verified.guard';
import { accountActiveGuard } from './shared/guards/account-active.guard';
import { BuyComponent } from './pages/buy/buy.component';
import { SellComponent } from './pages/sell/sell.component';
import { GridComponent } from './pages/listing/grid-view/grid/grid.component';
import { GridSidebarComponent } from './pages/listing/grid-view/grid-sidebar/grid-sidebar.component';
import { GridMapComponent } from './pages/listing/grid-view/grid-map/grid-map.component';
import { ListComponent } from './pages/listing/list-view/list/list.component';
import { ListSidebarComponent } from './pages/listing/list-view/list-sidebar/list-sidebar.component';
import { ListMapComponent } from './pages/listing/list-view/list-map/list-map.component';
import { PropertyDetailComponent } from './pages/listing/property-detail/property-detail/property-detail.component';
import { AboutusComponent } from './pages/aboutus/aboutus.component';
import { FeaturesComponent } from './pages/features/features.component';
import { FaqsComponent } from './pages/faqs/faqs.component';
import { AuthLoginComponent } from './pages/auth/auth-login/auth-login.component';
import { AuthSignupComponent } from './pages/auth/auth-signup/auth-signup.component';
import { AuthRePasswordComponent } from './pages/auth/auth-re-password/auth-re-password.component';
import { AuthEnterResetcodeComponent } from './pages/auth/auth-enter-resetcode/auth-enter-resetcode.component';
import { AuthPasswordRecoveryComponent } from './pages/auth/auth-password-recovery/auth-password-recovery.component';
import { AuthSocialSetPasswordComponent } from './pages/auth/auth-social-set-password/auth-social-set-password.component';
import { TermsComponent } from './pages/utility/terms/terms.component';
import { PrivacyComponent } from './pages/utility/privacy/privacy.component';
import { BlogsComponent } from './pages/blog/blogs/blogs.component';
import { BlogSidebarComponent } from './pages/blog/blog-sidebar/blog-sidebar.component';
import { BlogDetailComponent } from './pages/blog/blog-detail/blog-detail.component';
import { ComingsoonComponent } from './pages/special/comingsoon/comingsoon.component';
import { MaintenceComponent } from './pages/special/maintence/maintence.component';
import { ErrorComponent } from './pages/special/error/error.component';
import { ServerErrorComponent } from './pages/special/server-error/server-error.component';
import { UnauthorizedComponent } from './pages/special/unauthorized/unauthorized.component';
import { ContactComponent } from './pages/contact/contact.component';
import { IndexEightComponent } from './pages/index/index-eight/index-eight.component';
import { PropertyDetailTwoComponent } from './pages/listing/property-detail/property-detail-two/property-detail-two.component';
import { AgentProfileComponent } from './pages/agents/agent-profile/agent-profile.component';
import { AgenciesComponent } from './pages/agencies/agencies/agencies.component';
import { AgencyProfileComponent } from './pages/agencies/agency-profile/agency-profile.component';
import { socialAgentOnboardingCanDeactivate } from './shared/guards/social-agent-onboarding.guard';
import { TenantOnboardingGuard } from './shared/guards/tenant-onboarding.guard';

const appRoutes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  {
    path: 'renterProfile/verifyRenterProfilePeople/:token',
    loadComponent: () =>
      import('./features/user-profile/verify-renter-profile-people/verify-renter-profile-people.component').then(
        (m) => m.VerifyRenterProfilePeopleComponent
      ),
  },
  {
    path: 'rentalApplication/new',
    loadComponent: () =>
      import('./features/rental-application/rental-application-form/rental-application-form.component').then(
        (m) => m.RentalApplicationFormComponent
      ),
  },
  {
    path: 'rentalApplication/verifyInvitation/:invitationCode',
    loadComponent: () =>
      import('./features/rental-application/verify-rental-invitation/verify-rental-invitation.component').then(
        (m) => m.VerifyRentalInvitationComponent
      ),
  },
  { path: 'home', component: IndexEightComponent, canActivate: [TenantOnboardingGuard] },
  { path: 'index-eight', redirectTo: 'home', pathMatch: 'full' },
    {'path':'buy', component:BuyComponent},
    {'path':'sell', component:SellComponent},
    {'path':'grid', component:GridComponent},
    {'path':'grid-sidebar', component:GridSidebarComponent},
    {'path':'grid-map', component:GridMapComponent},
    {'path':'list', component:ListComponent},
    {'path':'list-sidebar', component:ListSidebarComponent},
    {'path':'list-map', component:ListMapComponent},
    {'path':'property-detail', component:PropertyDetailComponent},
    {'path':'property-detail-two', component:PropertyDetailTwoComponent},
    {'path':'aboutus', component:AboutusComponent},
    {'path':'features', component:FeaturesComponent},
    {'path':'faqs', component:FaqsComponent},

    // Customer support: answers, a person to talk to, and a ticket wizard on
    // one page - and the conversation itself on its own, which is what the
    // emailed staff link points at.
    {
        path: 'support',
        loadComponent: () => import('./features/support/support-center/support-center.component')
            .then((m) => m.SupportCenterComponent)
    },
    {
        path: 'support/chat/:code',
        loadComponent: () => import('./features/support/support-chat/support-chat.component')
            .then((m) => m.SupportChatComponent)
    },
    // Forwarded to the one sign in page.
    //
    // There were two, and only /auth/login was maintained: it is where every
    // guard, every "please sign in" redirect and the navbar send people. This
    // one was still reachable from the footers and from Access Denied, so a
    // visitor who followed those links landed on a different, older form than
    // the rest of the site had just been sending them to.
    {'path':'auth-login', redirectTo:'/auth/login', pathMatch:'full'},
    {'path':'auth-signup', component:AuthSignupComponent, canDeactivate: [socialAgentOnboardingCanDeactivate]},
    {'path':'auth-re-password', component:AuthRePasswordComponent},
    {'path':'auth-enter-resetcode', component:AuthEnterResetcodeComponent},
    {'path':'auth-password-recovery', component:AuthPasswordRecoveryComponent},
    {'path':'auth-social-set-password', component:AuthSocialSetPasswordComponent},
    {'path':'terms', component:TermsComponent},
    {'path':'privacy', component:PrivacyComponent},
    {'path': 'blogs', component:BlogsComponent},
    {'path':'blog-sidebar', component:BlogSidebarComponent},
    {'path':'blog-detail', component:BlogDetailComponent},
    {'path':'comingsoon', component:ComingsoonComponent},
    {'path':'maintenance', component:MaintenceComponent},
    {'path':'unauthorized', component:UnauthorizedComponent},
    {'path':'404', component:ErrorComponent},
    {'path':'500', component:ServerErrorComponent},
    {'path':'contact', component:ContactComponent},
    // Buying an agency, and describing the one you bought. Public rather than
    // guarded: the pricing page is a sales page, and the setup page redirects
    // anybody without a paid plan back to it.
    //
    // This was declared twice. The theme's own pricing page - three invented
    // tiers at $19, $39 and $99, with Get Started buttons wired to
    // [routerLink]="[]", which navigates to the page you are already on - was
    // registered first and won every match, so /pricing showed prices Sewili
    // does not charge and buttons that could not do anything. The real one was
    // unreachable. That route and its import are gone; the component file is
    // still there, unused.
    {
      path: 'pricing',
      loadComponent: () =>
        import('./features/agency-plan/pricing.component').then((m) => m.PricingComponent)
    },
    {
      path: 'agency/setup',
      loadComponent: () =>
        import('./features/agency-plan/agency-setup.component').then((m) => m.AgencySetupComponent)
    },
    // The agency directory, and everything that hangs off it: an agency's
    // page, and writing a review of a firm or of one of its agents.
    //
    // Takes over /agents from the theme's static sample page, which listed
    // invented agents with invented ratings - a demo screen sitting on the
    // address the real thing belongs at.
    {
      path: 'agents',
      loadChildren: () =>
        import('./features/agents/agents.routes').then((m) => m.AGENTS_ROUTES)
    },
    // Trades: masons, electricians, plumbers, tilers, painters.
    //
    // /trades is a door rather than a page - it decides whether this visitor
    // is a tradesperson, a customer, or signed out, and forwards accordingly.
    // See trades.routes.ts; the directory itself lives at /trades/search and
    // is public, so a link or a search engine result still opens it.
    {
      path: 'trades',
      loadChildren: () =>
        import('./features/trades/trades.routes').then((m) => m.TRADES_ROUTES)
    },
    {'path':'agent-profile', component:AgentProfileComponent},
    {'path':'agencies', component:AgenciesComponent},
    {'path':'agency-profile', component:AgencyProfileComponent},
    {
        path: 'auth', // Example for an authenticated route
        loadChildren: () =>
          import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
      },
      {
        path: 'property',
        loadChildren: () =>
          import('./features/property/property.routes').then(
            (m) => m.PROPERTY_ROUTES
          ),
      },
      // Conversations, one per listing. Not under the profile: these are
      // about properties, not about managing an account.
      {
        path: 'messages',
        loadComponent: () =>
          import('./features/advert/advert-inbox/advert-inbox.component')
            .then((m) => m.AdvertInboxComponent)
      },
      {
        path: 'advert',
        loadChildren: () =>
          import('./features/advert/advert.routes').then(
            (m) => m.PROPERTY_ROUTES
          ),
      },
      // The crew, publicly. Somebody deciding whether to pay for a shoot wants
      // to see who would turn up and what people said about them, so this is
      // readable signed out. Writing a review is what needs an account, and a
      // completed booking behind it.
      {
        path: 'videographers',
        loadChildren: () =>
          import('./features/videographer/videographer.routes').then(
            (m) => m.VIDEOGRAPHER_ROUTES
          ),
      },
      // What a private person can buy for their own account.
      //
      // Deliberately separate from /pricing, which sells the right to run an
      // agency. Two different products for two different buyers, and one page
      // holding both would ask somebody who wants to send a message whether
      // they would like to become an estate agency.
      {
        path: 'plans/complete',
        loadComponent: () =>
          import('./features/user-plan/plan-complete.component').then(
            (m) => m.PlanCompleteComponent
          ),
      },
      {
        path: 'plans',
        loadComponent: () =>
          import('./features/user-plan/plans.component').then((m) => m.PlansComponent),
      },

      // Where a deactivated account, or one waiting to be deleted, is held
      // after signing in: the way back, the data download and sign out, and
      // nothing else. accountActiveGuard sends people here and exempts it.
      {
        path: 'account/deactivated',
        loadComponent: () =>
          import('./features/account/account-deactivated/account-deactivated.component').then(
            (m) => m.AccountDeactivatedComponent
          ),
      },

      // Somebody's public page, reached from the card on any of their
      // listings. Anonymous on purpose, and deliberately not /user-profile:
      // that one is the signed-in owner's own dashboard - saved searches,
      // applications, renter profile, orders - and stays behind AuthGuard
      // showing nobody but its owner. This is the outward-facing half, and
      // carries only what a person published by listing a property.
      {
        path: 'profile/:username',
        loadComponent: () =>
          import('./features/public-profile/public-profile.component').then(
            (m) => m.PublicProfileComponent
          ),
      },
      {
        path: 'user-profile',
        loadChildren: () =>
          import('./features/user-profile/user-profile.routes').then(
            (m) => m.USER_PROFILE_ROUTES
          ),
      },
      // Its own tab, its own shell. Not nested under user-profile: the console
      // replaces the page rather than sitting inside the profile layout.
      {
        path: 'agent',
        loadChildren: () =>
          import('./features/agent-console/agent-console.routes').then(
            (m) => m.AGENT_CONSOLE_ROUTES
          ),
      },
      {
        path: 'inspection',
        loadChildren: () =>
          import('./features/inspection/inspection.routes').then(
            (m) => m.INSPECTION_ROUTES
          ),
      },
      // The address every "somebody registered for your inspection" notification
      // and email has been sending hosts to, which was never a route here - so
      // the host clicked through to "page not found". The notifications already
      // stored keep that address, and the emails are in people's inboxes, so this
      // forwards rather than only correcting the sender.
      {
        path: 'inspections/:id',
        redirectTo: 'inspection/details/:id',
        pathMatch: 'full',
      },
      {
        path: 'advert-media',
        loadChildren: () =>
          import('./features/advert-media/advert-media.routes').then(
            (m) => m.ADVERT_MEDIA_ROUTES
          ),
      },
      // Where Stripe sends somebody back after buying extra photo slots, from
      // the web and from the app alike. No sign-in guard, on purpose: a buyer
      // from the app arrives in the phone's browser with no session, and this
      // page's only job for them is to hand straight back to the app.
      {
        path: 'payments/photo-slots',
        loadComponent: () =>
          import('./features/payments/photo-slots-result/photo-slots-result.component').then(
            (m) => m.PhotoSlotsResultComponent
          ),
      },

  // Anything else. There was no wildcard at all, so a mistyped or retired
  // address matched nothing: Angular logged an error and left the person on
  // whatever page they were already looking at, with the URL changed under
  // them. The 404 page existed and only the error interceptor ever reached it.
  //
  // Last, because a wildcard placed anywhere earlier swallows every route
  // declared after it.
  { path: '**', component: ErrorComponent },
];

/**
 * Every route, with the verification and account checks attached to each one.
 *
 * Applied here rather than written onto each route by hand. There are around
 * fifty top level routes and more arriving; a guard that has to be remembered
 * on each new one is a guard with holes in it, and the holes are invisible -
 * the route works, it just does not check.
 *
 * Only the top level needs it. A lazy child cannot be reached without matching
 * its parent first, so the parent's guard has already run by then.
 *
 * Each guard exempts the pages its account still needs, so a blanket
 * application is safe; see email-verified.guard.ts and account-active.guard.ts
 * for which and why.
 */
export const routes: Routes = appRoutes.map((route) =>
  // Skipped for pure redirects, which Angular resolves without running guards,
  // and for the wildcard, whose 404 has nothing to protect.
  route.redirectTo || route.path === '**'
    ? route
    // Verification first: an account that has not proven its address has
    // nothing to reactivate yet, and Angular honours the first guard's
    // redirect when both ask for one.
    : { ...route, canActivate: [...(route.canActivate ?? []), emailVerifiedGuard, accountActiveGuard] }
);
