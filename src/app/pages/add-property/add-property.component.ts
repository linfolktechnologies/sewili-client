import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';

@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule,RouterLink,SidebarComponent,TopbarComponent,FooterComponent],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss'
})
export class AddPropertyComponent {
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }
  setFile:any;
  handleChange(e:any){
    this.setFile = URL.createObjectURL(e.target.files[0])
  }

  
}
