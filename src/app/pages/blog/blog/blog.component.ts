import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { SidebarComponent } from '../../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../../components/topbar/topbar.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import BlogData from '../../../data/blog.json'
import { RouterLink } from '@angular/router';
import { NgClickOutsideDirective } from 'ng-click-outside2';
@Component({
  selector: 'app-blog',
  standalone: true,
  imports: [CommonModule,SidebarComponent,TopbarComponent,FooterComponent, RouterLink ,NgClickOutsideDirective],
  templateUrl: './blog.component.html',
  styleUrl: './blog.component.scss'
})
export class BlogComponent {
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }

  blogData = BlogData

  setFile:any;
  handleChange(e:any){
    e.preventDefault();
    this.setFile = URL.createObjectURL(e.target.files[0])
  }

  show:boolean = false
  
  toggleModal(e:any){
    e.preventDefault();
    this.show = !this.show
  }
  
}
