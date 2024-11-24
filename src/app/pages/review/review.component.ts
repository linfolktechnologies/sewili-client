import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../components/topbar/topbar.component';
import { FooterComponent } from '../../components/footer/footer.component';

@Component({
  selector: 'app-review',
  standalone: true,
  imports: [CommonModule,RouterLink,SidebarComponent,TopbarComponent,FooterComponent],
  templateUrl: './review.component.html',
  styleUrl: './review.component.scss'
})
export class ReviewComponent {
  activeSidebar:boolean = true

  toggleClass() {
    this.activeSidebar = !this.activeSidebar;
  }

  reviewData = [
    {
      image:'assets/images/client/01.jpg',
      name:'Thomas Israel',
      position:'Student',
      desc:"I didn't know a thing about icon design until I read this book. Now I can create any icon I need in no time. Great resource!"
    },
    {
      image:'assets/images/client/05.jpg',
      name:'Barbara McIntosh',
      position:'Student',
      desc:"There are so many things I had to do with my old software that I just don't do at all with Hously. Suspicious but I can't say I don't love it."
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
    {
      image:'assets/images/client/04.jpg',
      name:'Jill Webb',
      position:'Student',
      desc:"I'm trying to get a hold of someone in support, I'm in a lot of trouble right now and they are saying it has something to do with my books. Please get back to me right away."
    },
    {
      image:'assets/images/client/03.jpg',
      name:'Barbara McIntosh',
      position:'Student',
      desc:"I used to have to remit tax to the EU and with Hously I somehow don't have to do that anymore. Nervous to travel there now though."
    },
    {
      image:'assets/images/client/06.jpg',
      name:'Janisha Doll',
      position:'Student',
      desc:"This is the fourth email I've sent to your support team. I am literally being held in jail for tax fraud. Please answer your damn emails, this is important."
    },
    {
      image:'assets/images/client/01.jpg',
      name:'Thomas Israel',
      position:'Student',
      desc:"I didn't know a thing about icon design until I read this book. Now I can create any icon I need in no time. Great resource!"
    },
    {
      image:'assets/images/client/05.jpg',
      name:'Barbara McIntosh',
      position:'Student',
      desc:"There are so many things I had to do with my old software that I just don't do at all with Hously. Suspicious but I can't say I don't love it."
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
    {
      image:'assets/images/client/04.jpg',
      name:'Jill Webb',
      position:'Student',
      desc:"I'm trying to get a hold of someone in support, I'm in a lot of trouble right now and they are saying it has something to do with my books. Please get back to me right away."
    },
    {
      image:'assets/images/client/03.jpg',
      name:'Barbara McIntosh',
      position:'Student',
      desc:"I used to have to remit tax to the EU and with Hously I somehow don't have to do that anymore. Nervous to travel there now though."
    },
    {
      image:'assets/images/client/06.jpg',
      name:'Janisha Doll',
      position:'Student',
      desc:"This is the fourth email I've sent to your support team. I am literally being held in jail for tax fraud. Please answer your damn emails, this is important."
    },
    {
      image:'assets/images/client/01.jpg',
      name:'Thomas Israel',
      position:'Student',
      desc:"I didn't know a thing about icon design until I read this book. Now I can create any icon I need in no time. Great resource!"
    },
    {
      image:'assets/images/client/05.jpg',
      name:'Barbara McIntosh',
      position:'Student',
      desc:"There are so many things I had to do with my old software that I just don't do at all with Hously. Suspicious but I can't say I don't love it."
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
    {
      image:'assets/images/client/01.jpg',
      name:'Thomas Israel',
      position:'Student',
      desc:"I didn't know a thing about icon design until I read this book. Now I can create any icon I need in no time. Great resource!"
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
    {
      image:'assets/images/client/02.jpg',
      name:'Carl Oliver',
      position:'Student',
      desc:"The best part about Hously is every time I pay my employees, my bank balance doesn't go down like it used to. Looking forward to spending this extra cash when I figure out why my card is being declined."
    },
  ]
}
