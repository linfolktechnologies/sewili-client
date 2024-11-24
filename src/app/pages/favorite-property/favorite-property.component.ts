import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';
import PropertyData from '../../data/property.json'

@Component({
  selector: 'app-favorite-property',
  standalone: true,
  imports: [CommonModule, RouterLink, SidebarComponent,TopbarComponent,FooterComponent],
  templateUrl: './favorite-property.component.html',
  styleUrl: './favorite-property.component.scss'
})
export class FavoritePropertyComponent {
  property = PropertyData
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }
}
