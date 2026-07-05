import { Component, OnDestroy } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import * as feather from 'feather-icons';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AuthLoginService } from '../../features/auth/auth.service';
import { Inject, PLATFORM_ID } from '@angular/core';

@Component({
  selector: 'app-navbar-full',
  standalone: true,
  imports: [
    RouterLink, 
    CommonModule
  ],
  templateUrl: './navbar-full.component.html',
  styleUrl: './navbar-full.component.scss'
})
export class NavbarFullComponent implements OnDestroy {
  isLoggedIn : boolean = false;
  isAdmin: boolean = false;
  userDisplayName = 'User';
  userAvatar = '/assets/images/client/01.jpg';
  userEmail = '';
  notifications = [
    {
      id: 1,
      type: 'rejection',
      title: 'Listing Rejected by Moderator',
      message: 'Modern Apartment in Nawala was rejected. Tap to review reasons.',
      time: '2h ago',
      read: false,
      route: ['/user-profile', 'listings', 'rejection', 2],
      icon: 'mdi-close-octagon-outline'
    },
    {
      id: 2,
      type: 'message',
      title: 'Someone messaged you',
      message: 'New inquiry about Luxury Villa in Colombo 7.',
      time: '10m ago',
      read: false,
      route: ['/user-profile', 'messages'],
      icon: 'mdi-message-text-outline'
    }
  ];
  constructor(
    private router : Router,
    private loginService: AuthLoginService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) { }

  ngOnInit(): void {
      console.log(this.router.url);
      window.scrollTo(0, 0);
      this.refreshAuthState();
      this.setAdminState();
      this.hydrateUserInfo();
      this.registerAuthStateListeners();
  }
  ngAfterViewInit() {
    feather.replace();
    this.activateMenu();
    this.setAdminState();
  }

  get unreadNotificationsCount(): number {
    return this.notifications.filter(item => !item.read).length;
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
      return;
    }

    if (!forceServerCheck) {
      this.setAdminState();
      this.hydrateUserInfo();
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
      })
      .catch(() => {
        this.isLoggedIn = this.loginService.loggedIn();
        if (!this.isLoggedIn) {
          this.isAdmin = false;
          this.userDisplayName = 'User';
          this.userEmail = '';
          this.userAvatar = '/assets/images/client/01.jpg';
        }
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
