import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';

import PropertyData from '../../data/property.json'
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-explore-property',
  standalone: true,
  imports: [CommonModule,SidebarComponent,TopbarComponent,FooterComponent,RouterLink],
  templateUrl: './explore-property.component.html',
  styleUrl: './explore-property.component.scss'
})
export class ExplorePropertyComponent {
  propertyData = PropertyData;
  
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }
}
