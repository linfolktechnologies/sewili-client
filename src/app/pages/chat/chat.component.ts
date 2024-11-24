import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';
import { NgClickOutsideDirective } from 'ng-click-outside2';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule,RouterLink,SidebarComponent,TopbarComponent,FooterComponent,NgClickOutsideDirective],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss'
})
export class ChatComponent {
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }

  chatData = [
    {
      image:'assets/images/client/09.jpg',
      name:'Christopher',
      time:'10 Min',
      msg:'Hello',
      bg:true,
      badge:false,
      badgeText:'',
      status:'online'
    },
    {
      image:'assets/images/client/01.jpg',
      name:'Dr. Cristino',
      time:'20 Min',
      msg:'Hi, How are you?',
      bg:false,
      badge:true,
      badgeText:'2',
      status:'offline'
    },
    {
      image:'assets/images/client/03.jpg',
      name:'Faye',
      time:'30 Min',
      msg:'Heyy',
      bg:false,
      badge:false,
      badgeText:'',
      status:'offline'
    },
    {
      image:'assets/images/client/04.jpg',
      name:'Ronald',
      time:'2 Hours',
      msg:'Hey, How are you sir?',
      bg:false,
      badge:false,
      badgeText:'',
      status:'offline'
    },
    {
      image:'assets/images/client/11.jpg',
      name:'Melissa',
      time:'3 Hours',
      msg:'Good Afternoon',
      bg:false,
      badge:false,
      badgeText:'',
      status:'online'
    },
    {
      image:'assets/images/client/12.jpg',
      name:'Elsie',
      time:'10 Hours',
      msg:'Good Morning sir, how can i help you?',
      bg:false,
      badge:false,
      badgeText:'',
      status:'online'
    },
    {
      image:'assets/images/client/07.jpg',
      name:'Jerry',
      time:'16 Hours',
      msg:'Please give me appointment',
      bg:false,
      badge:false,
      badgeText:'',
      status:'online'
    },
    {
      image:'assets/images/client/13.jpg',
      name:'Louis',
      time:'1 Days',
      msg:'Hii',
      bg:false,
      badge:false,
      badgeText:'',
      status:'offline'
    },
    {
      image:'assets/images/client/06.jpg',
      name:'Randall',
      time:'2 Days',
      msg:'Hello Sir',
      bg:false,
      badge:false,
      badgeText:'',
      status:'offline'
    },
    {
      image:'assets/images/client/10.jpg',
      name:'Mary',
      time:'3 Days',
      msg:'How are you sir?',
      bg:false,
      badge:false,
      badgeText:'',
      status:'offline'
    },
    {
      image:'assets/images/client/08.jpg',
      name:'Lester',
      time:'4 Days',
      msg:'Hello please give me answer.',
      bg:false,
      badge:false,
      badgeText:'',
      status:'online'
    },
  ]
  show:boolean = false

  chatDropdown(){
    this.show = !this.show
  }
  closeOutsideClick(){
    this.show = false
  }
}
