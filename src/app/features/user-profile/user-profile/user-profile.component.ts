import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, NavbarFullComponent, FooterComponent],
  templateUrl: './user-profile.component.html',
  styleUrl: './user-profile.component.scss'
})
export class UserProfileComponent {
  isSidebarOpen = false;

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
    this.hydrateUserProfileFromStorage();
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
