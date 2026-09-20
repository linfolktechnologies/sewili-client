import { Component, HostListener, OnDestroy } from '@angular/core';
import { AppNotification, NotificationService } from '../../shared/services/notification.service';
import { MessageService } from '../../shared/services/message.service';
import { RouterLink, Router } from '@angular/router';
import * as feather from 'feather-icons';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AuthLoginService } from '../../features/auth/auth.service';
import { Inject, PLATFORM_ID } from '@angular/core';
import { LanguageSwitcherComponent } from '../../shared/i18n/language-switcher/language-switcher.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { POLICY, PermissionsService } from '../../shared/services/permissions.service';

@Component({
  selector: 'app-navbar-full',
  standalone: true,
  imports: [
    RouterLink, 
    CommonModule,
    TranslatePipe,
    LanguageSwitcherComponent
  ],
  templateUrl: './navbar-full.component.html',
  styleUrl: './navbar-full.component.scss'
})
export class NavbarFullComponent implements OnDestroy {
  isLoggedIn : boolean = false;
  isAdmin: boolean = false;
  /**
   * Whether the Properties item is drawn.
   *
   * The server's answer, not a role name read off the token. Who satisfies
   * Properties.Browse is a row an administrator edits in the console, and a
   * copy of that list in here would go stale the first time they edit it.
   *
   * Hiding the item is tidiness. What actually stops a basic account is the
   * route guard and, behind that, the endpoints refusing them.
   */
  canBrowseProperties(): boolean {
    return this.permissions.has(POLICY.propertiesBrowse);
  }

  userDisplayName = 'User';
  userAvatar = '/assets/images/client/01.jpg';
  userEmail = '';
  /** Live, from the notification stream rather than a hardcoded list. */
  get notifications() {
    return this.notificationService.items();
  }

  get unreadNotificationsCount(): number {
    return this.notificationService.unreadCount();
  }

  /**
   * What the badge on the bell shows.
   *
   * Arrivals nobody has looked at, not arrivals nobody has clicked. The old
   * count was the second of those, so everything ever received but not acted on
   * stayed in it - one new notification appeared as fifteen.
   */
  get unviewedNotificationsCount(): number {
    return this.notificationService.unviewedCount();
  }

  /**
   * How many were new when the pane was opened.
   *
   * Held separately because opening the pane is what clears the count: reading
   * the live one here would print "0 new" over the very arrivals it is
   * describing.
   */
  newOnOpen = 0;

  /** Conversations waiting. Kept live by the same stream the bell reads. */
  get unreadMessagesCount(): number {
    return this.messageService.unreadCount();
  }

  /**
   * Navigates rather than relying on routerLink, so the click can mark the
   * notification read, carry query params and close the pane in one step.
   */
  openNotification(item: AppNotification): void {
    this.notificationService.markReadLocally(item);

    const target = this.notificationService.routeFor(item);
    this.notificationsOpen = false;

    this.router.navigate(target.path, { queryParams: target.queryParams });
  }

  /** The pane is click-toggled so it also works on touch, not hover only. */
  notificationsOpen = false;

  toggleNotifications(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.notificationsOpen = !this.notificationsOpen;

    // Opening it is the moment they stop being news, so the badge clears here
    // rather than waiting for each one to be clicked - which is what nobody
    // did, and why the count only ever grew.
    if (this.notificationsOpen) {
      this.newOnOpen = this.notificationService.unviewedCount();
      this.notificationService.markViewed();
    }
  }

  closeNotifications(): void {
    this.notificationsOpen = false;
  }

  /**
   * The avatar menu. It used to open on hover alone, so on a phone it could not
   * be opened at all - which is why the dashboard and sign-out links were also
   * repeated in the collapsed menu. Toggling on click works for a mouse and a
   * finger alike, and the duplicates are gone.
   */
  profileOpen = false;

  toggleProfile(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.profileOpen = !this.profileOpen;
    if (this.profileOpen) this.notificationsOpen = false;
  }

  closeProfile(): void {
    this.profileOpen = false;
  }

  /** A click anywhere else puts both panes away. */
  @HostListener('document:click')
  onDocumentClick(): void {
    this.profileOpen = false;
    this.notificationsOpen = false;
  }

  /** An approval and a rejection share one topic; the link is what separates them. */
  private isRejection(item: AppNotification): boolean {
    return !!item.type?.includes('advert-moderated')
      && !item.link?.startsWith('/advert/details/');
  }

  notificationIcon(item: AppNotification): string {
    if (this.isRejection(item)) return 'mdi-close-octagon-outline';
    if (item.type?.includes('advert-moderated')) return 'mdi-check-circle-outline';
    if (item.type?.includes('application-submitted')) return 'mdi-file-document-outline';
    if (item.type?.includes('advert-submitted')) return 'mdi-clipboard-check-outline';
    if (item.type?.includes('order-paid')) return 'mdi-camera-outline';
    return 'mdi-bell-outline';
  }

  /** Rejections read as a problem; everything else, an approval included, is neutral. */
  notificationTone(item: AppNotification): string {
    return this.isRejection(item) ? 'rejection' : 'message';
  }

  timeAgo(value: string): string {
    const then = new Date(value).getTime();

    if (!Number.isFinite(then)) {
      return '';
    }

    const minutes = Math.max(0, Math.floor((Date.now() - then) / 60000));

    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    return `${Math.floor(hours / 24)}d ago`;
  }


  constructor(
    private router : Router,
    private loginService: AuthLoginService,
    private notificationService: NotificationService,
    private messageService: MessageService,
    private permissions: PermissionsService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) { }

  ngOnInit(): void {
      console.log(this.router.url);
      window.scrollTo(0, 0);
      this.refreshAuthState();
      this.setAdminState();
      this.hydrateUserInfo();
      this.registerAuthStateListeners();

      // Only a signed in user has notifications, and the stream authenticates
      // with their session cookie.
      if (this.isLoggedIn) {
        this.notificationService.start();

        // The stream keeps it current after this; this is the count on arrival.
        this.messageService.refreshUnreadCount().subscribe();
      }
  }
  ngAfterViewInit() {
    feather.replace();
    this.activateMenu();
    this.setAdminState();
  }

  status: boolean = false;
  toggleMenu(){
      this.status = !this.status;       
  }
  manu:boolean = true
  manuOpen:string=''
  subManu(item:any){
    this.manu = !this.manu;  
    this.manuOpen = item
    console.log(this.manuOpen);
    
    
  }

  windowScroll() {
    const navbar = document.getElementById('topnav') as HTMLInputElement;
    if (document.body.scrollTop >= 50 || document.documentElement.scrollTop > 50) {
      navbar.classList.add('nav-sticky');
    } else {
      navbar.classList.remove('nav-sticky');
    }

    var mybutton = document.getElementById("back-to-top");
    if (mybutton != null) {
      if (document.body.scrollTop > 500 || document.documentElement.scrollTop > 500) {
        mybutton.classList.add("block");
        mybutton.classList.remove("hidden");
      } else {
        mybutton.classList.add("hidden");
        mybutton.classList.remove("block");
      }
    }

  }

  activateMenu() {
    var menuItems = document.getElementsByClassName("sub-menu-item") as any;
    if (menuItems) {

      var matchingMenuItem = null;
      for (var idx = 0; idx < menuItems.length; idx++) {
        if (menuItems[idx].href === window.location.href) {
          matchingMenuItem = menuItems[idx];
        }
      }

      if (matchingMenuItem) {
        matchingMenuItem.classList.add('active');
        var immediateParent = this.getClosest(matchingMenuItem, 'li');

        if (immediateParent) {
          immediateParent.classList.add('active');
        }

        var parent = this.getClosest(immediateParent, '.child-menu-item');
        if (parent) {
          parent.classList.add('active');
        }
        console.log('Netlink =>', parent);
        var parent = this.getClosest(parent || immediateParent, '.parent-menu-item');

        if (parent) {
          parent.classList.add('active');

          var parentMenuitem = parent.querySelector('.menu-item');
          if (parentMenuitem) {
            parentMenuitem.classList.add('active');
          }

          var parentOfParent = this.getClosest(parent, '.parent-parent-menu-item');
          if (parentOfParent) {
            parentOfParent.classList.add('active');
          }
        } else {
          var parentOfParent = this.getClosest(matchingMenuItem, '.parent-parent-menu-item');
          if (parentOfParent) {
            parentOfParent.classList.add('active');
          }
        }
      }
    }
  }
  getClosest(elem: any, selector: any) {
    for (; elem && elem !== document; elem = elem.parentNode) {
      if (elem.matches(selector)) return elem;
    }
    return null;

  };

  ngOnDestroy(): void {
    if (typeof window === 'undefined') {
      return;
    }

    window.removeEventListener('auth-state-changed', this.onAuthStateChanged as EventListener);
    window.removeEventListener('storage', this.onStorageChanged);
  }

  private hydrateUserInfo(): void {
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

    this.userDisplayName = this.firstNonEmptyString(
      localStorage.getItem('fullName'),
      [firstName, lastName].filter(Boolean).join(' '),
      localStorage.getItem('userName'),
      authUser?.userName,
      authUser?.username,
      'User'
    );

    this.userAvatar = this.firstNonEmptyString(
      localStorage.getItem('userImage'),
      authUser?.profileImage,
      authUser?.image,
      authUser?.picture,
      '/assets/images/client/01.jpg'
    );

    this.userEmail = this.firstNonEmptyString(
      localStorage.getItem('email'),
      authUser?.email,
      authUser?.emailAddress
    );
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

  /**
   * Reads what this account may do, once the session is known.
   *
   * Forgotten and re-read rather than cached across a sign-in: the answer
   * belongs to whoever is signed in now, and a menu item left over from the
   * previous account is a door drawn for somebody who cannot open it.
   */
  private refreshPermissions(): void {
    if (!this.isLoggedIn) {
      this.permissions.forget();

      return;
    }

    this.permissions.load(true).subscribe();
  }

  private setAdminState(): void {
    const roles = this.loginService.getRoles();
    this.isAdmin = roles.some(role => String(role).toLowerCase().includes('admin'));
  }

  private refreshAuthState(forceServerCheck: boolean = true): void {
    this.isLoggedIn = this.loginService.loggedIn();

    if (!this.isLoggedIn) {
      this.isAdmin = false;
      this.userDisplayName = 'User';
      this.userEmail = '';
      this.userAvatar = '/assets/images/client/01.jpg';
      this.refreshPermissions();
      return;
    }

    if (!forceServerCheck) {
      this.setAdminState();
      this.hydrateUserInfo();
      this.refreshPermissions();
      return;
    }

    this.loginService.serverLoggedIn()
      .then(isLoggedIn => {
        this.isLoggedIn = Boolean(isLoggedIn);
        if (this.isLoggedIn) {
          this.setAdminState();
          this.hydrateUserInfo();
        } else {
          this.isAdmin = false;
          this.userDisplayName = 'User';
          this.userEmail = '';
          this.userAvatar = '/assets/images/client/01.jpg';
        }

        this.refreshPermissions();
      })
      .catch(() => {
        this.isLoggedIn = this.loginService.loggedIn();
        if (!this.isLoggedIn) {
          this.isAdmin = false;
          this.userDisplayName = 'User';
          this.userEmail = '';
          this.userAvatar = '/assets/images/client/01.jpg';
        }

        this.refreshPermissions();
      });
  }

  private registerAuthStateListeners(): void {
    if (typeof window === 'undefined') {
      return;
    }

    window.addEventListener('auth-state-changed', this.onAuthStateChanged as EventListener);
    window.addEventListener('storage', this.onStorageChanged);
  }

  private readonly onAuthStateChanged = () => {
    this.refreshAuthState(false);
  };

  private readonly onStorageChanged = (event: StorageEvent) => {
    if (!event.key || ['isLoggedIn', 'auth_state_changed_at', 'auth_forced_logged_out', 'authUser', 'userImage', 'fullName', 'email', 'Availability'].includes(event.key)) {
      this.refreshAuthState(false);
    }
  };
}
