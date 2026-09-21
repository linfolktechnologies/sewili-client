import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavbarComponent } from '../../components/navbar/navbar.component';

import { PropertiesComponent } from '../../components/properties/properties.component';
import { CountUpModule } from 'ngx-countup';
import { ClientsComponent } from '../../components/clients/clients.component';
import { TeamComponent } from '../../components/team/team.component';
import { GetInTouchComponent } from '../../components/get-in-tuch/get-in-touch.component';
import { FooterComponent } from '../../components/footer/footer.component';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';

@Component({
  selector: 'app-index-eight',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule,
    NavbarFullComponent,

    PropertiesComponent,
    CountUpModule,
    ClientsComponent,
    TeamComponent,
    GetInTouchComponent,
    FooterComponent
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss'
})
export class HomeComponent {
  categoriesData = [
    {
      image: 'assets/images/property/residential.webp',
      name: 'Residential',
      title: '46 Listings'
    },
    {
      image: 'assets/images/property/land.webp',
      name: 'Land',
      title: '124 Listings'
    },
    {
      image: 'assets/images/property/commercial.webp',
      name: 'Commercial',
      title: '265 Listings'
    },
    {
      image: 'assets/images/property/industrial.webp',
      name: 'Industrial',
      title: '452 Listings'
    },
    {
      image: 'assets/images/property/investment.webp',
      name: 'Investment',
      title: '12 Listings'
    },
  ]
  about = [
    {
      image: 'assets/images/rent.png',
      title: 'Rent a House',
      desc: "If the distribution of letters and 'words' is random, the reader will not be distracted from making.",
      link: '/advert/explore'
    },
    {
      image: 'assets/images/buy.png',
      title: 'Buy a House',
      desc: "If the distribution of letters and 'words' is random, the reader will not be distracted from making.",
      link: '/advert/explore'
    },
    {
      image: 'assets/images/sell.png',
      title: 'Sell a House',
      desc: "If the distribution of letters and 'words' is random, the reader will not be distracted from making.",
      link: '/sell'
    },
  ]
  counterData = [
    {
      target: 1548,
      name: 'Properties Sell'
    },
    {
      target: 25,
      name: 'Award Gained'
    },
    {
      target: 9,
      name: 'Years Experience'
    },
  ]
  logoImage = [
    '/assets/images/client/amazon.svg',
    '/assets/images/client/google.svg',
    '/assets/images/client/lenovo.svg',
    '/assets/images/client/paypal.svg',
    '/assets/images/client/shopify.svg',
    '/assets/images/client/spotify.svg',
  ]
}
