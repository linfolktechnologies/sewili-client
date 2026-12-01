import { Component, inject } from '@angular/core';
import { PermissionsService } from '../../../shared/services/permissions.service';
import { AuthLoginService } from '../../auth/auth.service';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { AgentAccessService } from '../agent-dashboard/agent-access.service';
import { AgencyBrandingService } from '../../../shared/services/agency-branding.service';
import { AgencyPlanService } from '../../agency-plan/agency-plan.service';
import { ProfileImageService } from './profile-image.service';
import { AdvertDraftService } from '../../../shared/services/advert-draft.service';

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, NavbarFullComponent, FooterComponent, TranslatePipe],
  templateUrl: './user-profile.component.html',
  styleUrl: './user-profile.component.scss'
})
export class UserProfileComponent {
  private readonly agentAccess = inject(AgentAccessService);
  private readonly agencyBranding = inject(AgencyBrandingService);
  private readonly agencyPlan = inject(AgencyPlanService);
  private readonly profileImages = inject(ProfileImageService);
  private readonly drafts = inject(AdvertDraftService);
  private readonly sitePermissions = inject(PermissionsService);
  private readonly authLogin = inject(AuthLoginService);

  /**
   * Media bookings in the menu: the videographer role saved from the sign-in
   * token, or the server's answer that this person may attach tours. The
   * saved roles can be missing or stale; the permissions are read fresh.
   */
  get canDoMediaWork(): boolean {
    return this.authLogin.getRoles().some((role) => String(role).toUpperCase() === 'VIDEOGRAPHER')
      || this.sitePermissions.has('Admin.AttachVirtualTour');
  }

  /** The badge beside "Unfinished ads". Follows the drafts as they are saved or discarded. */
  get unfinishedDraftCount(): number {
    return this.drafts.unfinished().length;
  }

  /**
   * Whether to offer the agency console at all. Asked once here so the menu
   * does not show a door that leads nowhere; the page and the API each decide
   * again on their own.
   */
  get canEnterAgency(): boolean {
    return this.agentAccess.canEnter();
  }

  isSidebarOpen = false;

  /**
   * Whether to offer running an agency.
   *
   * A getter rather than a stored answer, because half of it comes from the
   * access check, which resolves on its own schedule - as a field it settled
   * before that arrived and stayed wrong for the rest of the session.
   *
   * Two people are offered this. A private seller, who has no agency and can
   * buy one. And the founder of an agency that has never been paid for: they
   * described it at registration and it exists, unpaid, which is precisely the
   * person the price list is for. They were offered nothing at all, so the only
   * route to paying for a new agency was a page they had no link to.
   *
   * Staff of somebody else are still offered nothing. Their access is a seat
   * their administrator pays for, and selling them a plan would sell something
   * they cannot use.
   */
  get canUpgradeToAgency(): boolean {
    if (this.hasPaidAgency) {
      return false;
    }

    return this.isPrivateSeller || this.agentAccess.requiresPlan();
  }

  /**
   * True where the agency exists and simply has not been paid for, as against
   * a private seller who has no agency at all. The ask is different: one is
   * activating what they already built, the other is starting one.
   */
  get isActivatingOwnAgency(): boolean {
    return !this.isPrivateSeller && this.agentAccess.requiresPlan();
  }

  /** No agency of their own, or one with nothing set. */
  private isPrivateSeller = true;

  /** A plan that is paid for and attached to an agency. Nothing left to sell. */
  private hasPaidAgency = false;

  /** They paid but never described the agency, so the ask is to finish. */
  hasUnfinishedAgencyPlan = false;

  /**
   * The verified agency this person works for, shown beside their own name.
   *
   * Empty for a private seller, and for an employee whose agency has not
   * verified its domain - the profile keeps the stock banner rather than
   * asserting an employer nobody has checked.
   */
  employerName = '';

  /** They work for more than one agency, so the profile should not imply otherwise. */
  get worksElsewhereToo(): boolean {
    return this.agentAccess.worksElsewhereToo();
  }

  /**
   * Their console exists and their role opens it, but the agency has no plan.
   *
   * The entry stays on the menu and points at the price list instead of the
   * console. Hiding it would leave somebody entitled to administer an agency
   * with no way to find out what is missing.
   */
  get agencyNeedsPlan(): boolean {
    return this.agentAccess.requiresPlan();
  }

  // ---------- profile picture ----------

  isPictureOpen = false;
  pictureError = '';
  isSavingPicture = false;

  /**
   * What the chosen file looks like, before it is uploaded.
   *
   * Read locally rather than uploaded on selection: somebody who picks the
   * wrong photograph should be able to see that and change their mind without
   * having already replaced the one on their profile.
   */
  picturePreview: string | null = null;
  private pictureFile: File | null = null;

  openPicture(): void {
    this.isPictureOpen = true;
    this.pictureError = '';
    this.picturePreview = null;
    this.pictureFile = null;
  }

  closePicture(): void {
    this.isPictureOpen = false;
  }

  pickPicture(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.pictureError = '';
    this.picturePreview = null;
    this.pictureFile = null;

    if (!file) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      this.pictureError = 'Choose an image file.';
      return;
    }

    // Refused here as well as at the server. Reading a 40MB photograph into a
    // data URL to be told no afterwards wastes the upload and the wait.
    if (file.size > 5 * 1024 * 1024) {
      this.pictureError = 'That image is larger than 5MB. Choose a smaller one.';
      return;
    }

    this.pictureFile = file;

    const reader = new FileReader();
    reader.onload = () => (this.picturePreview = String(reader.result ?? ''));
    reader.onerror = () => (this.pictureError = 'That file could not be read.');
    reader.readAsDataURL(file);
  }

  savePicture(): void {
    if (!this.pictureFile || this.isSavingPicture) {
      return;
    }

    this.isSavingPicture = true;
    this.pictureError = '';

    this.profileImages.change(this.pictureFile).subscribe({
      next: (url) => {
        this.isSavingPicture = false;
        this.isPictureOpen = false;

        // Shown straight away, and written back to the copy the rest of the
        // site reads from storage - otherwise the old picture returns on the
        // next page that hydrates from it.
        this.agent = { ...this.agent, avatar: url };
        this.rememberAvatar(url);
      },
      error: (error) => {
        this.isSavingPicture = false;
        this.pictureError = error?.message || 'That picture could not be saved.';
      }
    });
  }

  private rememberAvatar(url: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    try {
      localStorage.setItem('userImage', url);

      const raw = localStorage.getItem('authUser');

      if (raw) {
        const parsed = JSON.parse(raw);
        parsed.profileImage = url;
        localStorage.setItem('authUser', JSON.stringify(parsed));
      }
    } catch {
      // A browser refusing storage is not a reason to fail the save; the
      // picture is already on the account, which is what matters.
    }
  }

  agent = {
    name: 'User',
    role: 'Member',
    avatar: 'assets/images/default-avatar.png',
    email: '',
    phone: '',
    coverImage: 'assets/images/bg/01.jpg',
    company: {
      name: 'Sewili Realestate',
      logo: 'assets/images/logo-icon-64.png'
    },
    activeListings: 3,
    propertiesSold: 27,
    totalViews: 1540
  };

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {}

  ngOnInit(): void {
    this.sitePermissions.load().subscribe();
    this.agentAccess.refresh().subscribe();
    this.hydrateUserProfileFromStorage();
    this.applyAgencyBranding();
    this.checkAgencyOffer();
    void this.drafts.refresh();
  }

  /**
   * Asked once, on load. Two questions in one: is this a private seller, and
   * have they already started buying an agency.
   */
  private checkAgencyOffer(): void {
    this.agencyBranding.load().subscribe((branding) => {
      this.isPrivateSeller = !branding || branding.isStandalone;

      this.agencyPlan.getMine().subscribe((plan) => {
        this.hasUnfinishedAgencyPlan = plan?.awaitingAgencyDetails === true;
        this.hasPaidAgency = plan?.isActive === true && !!plan?.agentId;
      });
    });
  }

  /**
   * The agency's cover and logo, on the profile of everyone who works there.
   *
   * Applied over the defaults rather than instead of them: an agency that has
   * set nothing, and a private seller who has no agency at all, both keep the
   * stock banner rather than ending up with an empty one.
   */
  private applyAgencyBranding(): void {
    this.agencyBranding.load().subscribe((branding) => {
      if (!branding || branding.isStandalone) {
        return;
      }

      // Verified only. An employee wears their agency's colours because the
      // agency is who it says it is; without that check any agency could put
      // its name and logo on the profile of anyone it managed to invite, which
      // is a claim about them that nobody has checked. Somebody working for
      // several agencies wears the verified one's, and the server orders them
      // that way so this and the console agree on which that is.
      if (!branding.domainVerified) {
        return;
      }

      this.employerName = branding.agentName || '';

      this.agent = {
        ...this.agent,
        coverImage: branding.coverImage || this.agent.coverImage,
        company: {
          name: branding.agentName || this.agent.company.name,
          logo: branding.logoImage || branding.profileImage || this.agent.company.logo
        }
      };
    });
  }

  toggleSidebar() {
    this.isSidebarOpen = !this.isSidebarOpen;
  }

  private hydrateUserProfileFromStorage(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const rawAuthUser = localStorage.getItem('authUser');
    let authUser: any = null;
    try {
      authUser = rawAuthUser ? JSON.parse(rawAuthUser) : null;
    } catch {
      authUser = null;
    }

    const firstName = this.firstNonEmptyString(
      localStorage.getItem('firstName'),
      authUser?.firstName,
      authUser?.given_name
    );
    const lastName = this.firstNonEmptyString(
      localStorage.getItem('lastName'),
      authUser?.lastName,
      authUser?.family_name
    );
    const fullName = this.firstNonEmptyString(
      localStorage.getItem('fullName'),
      [firstName, lastName].filter(Boolean).join(' '),
      localStorage.getItem('userName'),
      authUser?.userName,
      authUser?.username
    );

    const job = this.firstNonEmptyString(
      authUser?.job,
      authUser?.role,
      authUser?.userRole,
      'Member'
    );
    const avatar = this.firstNonEmptyString(
      localStorage.getItem('userImage'),
      authUser?.profileImage,
      authUser?.image,
      authUser?.picture,
      'assets/images/default-avatar.png'
    );
    const email = this.firstNonEmptyString(
      localStorage.getItem('email'),
      authUser?.email,
      authUser?.emailAddress
    );
    const phone = this.firstNonEmptyString(
      localStorage.getItem('phone'),
      authUser?.phoneNumber,
      authUser?.phone
    );

    this.agent = {
      ...this.agent,
      name: fullName,
      role: job,
      avatar,
      email,
      phone
    };
  }

  private firstNonEmptyString(...values: unknown[]): string {
    for (const value of values) {
      const normalized = String(value ?? '').trim();
      if (normalized !== '') {
        return normalized;
      }
    }

    return '';
  }
}
