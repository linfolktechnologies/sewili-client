import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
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

  // Agent profile (multi-tenant: each agent belongs to a real estate company)
  agent = {
    name: 'Tharaka Silva',
    role: 'Senior Real Estate Agent',
    avatar: 'assets/images/client/01.jpg',
    coverImage: 'assets/images/bg/01.jpg',
    company: {
      name: 'Lanka Premier Realty',
      logo: 'assets/images/logo-icon-64.png'
    },
    activeListings: 3,
    propertiesSold: 27,
    totalViews: 1540
  };

  toggleSidebar() {
    this.isSidebarOpen = !this.isSidebarOpen;
  }
}
