import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';

@Component({
  selector: 'app-pricing',
  standalone: true,
  imports: [CommonModule, RouterLink,SidebarComponent, TopbarComponent, FooterComponent],
  templateUrl: './pricing.component.html',
  styleUrl: './pricing.component.scss'
})
export class PricingComponent {
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }

  pricingData = [
    {
      icon:'mdi mdi-tree-outline',
      title:'Basic',
      price:'19',
      feature:['Full Access', 'Source Files', 'Free Appointments', 'Enhanced Security']
    },
    {
      icon:'mdi mdi-shield-star-outline',
      title:'Premium',
      price:'39',
      feature:['Full Access', 'Source Files', 'Free Appointments', 'Enhanced Security']
    },
    {
      icon:'mdi mdi-rocket-launch-outline',
      title:'Business',
      price:'99',
      feature:['Full Access', 'Source Files', 'Free Appointments', 'Enhanced Security']
    },
  ]
}
