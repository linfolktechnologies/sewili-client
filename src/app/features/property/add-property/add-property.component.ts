import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { SidebarComponent } from '../../../shared/widgets/sidebar/sidebar.component';
import { TopbarComponent } from '../../../shared/widgets/topbar/topbar.component';
import { NavbarComponent } from '../../../shared/widgets/navbar/navbar.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule, NavbarComponent, NgSelectModule, FooterComponent],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss',
})
export class AddPropertyComponent {
  activeSidebar: boolean = true;

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }
  setFile: any;
  handleChange(e: any) {
    this.setFile = URL.createObjectURL(e.target.files[0]);
  }
}
