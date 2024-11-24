import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';
import { FaqComponent } from '../../components/faq/faq.component';

@Component({
  selector: 'app-faqs',
  standalone: true,
  imports: [CommonModule, RouterLink, SidebarComponent, TopbarComponent, FooterComponent,FaqComponent],
  templateUrl: './faqs.component.html',
  styleUrl: './faqs.component.scss'
})
export class FaqsComponent {
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }

  show:boolean = false;

  toggleModal(e:any){
    e.preventDefault();
    this.show = !this.show
  }

}
