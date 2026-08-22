import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { AboutComponent } from '../../components/about/about.component';
import { FeaturesComponent } from '../../components/features/features.component';
import { CountUpModule } from 'ngx-countup';
import { TeamComponent } from '../../components/team/team.component';
import { ClientTwoComponent } from '../../components/client-two/client-two.component';
import { GetInTouchComponent } from '../../components/get-in-tuch/get-in-touch.component';
import { FooterComponent } from '../../components/footer/footer.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-aboutus',
  standalone: true,
  imports: [
    CommonModule,
    NavbarFullComponent,
    AboutComponent,
    FeaturesComponent,
    CountUpModule,
    TeamComponent,
    ClientTwoComponent,
    GetInTouchComponent,
    FooterComponent, TranslatePipe],
  templateUrl: './aboutus.component.html',
  styleUrl: './aboutus.component.scss'
})
export class AboutusComponent {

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

}
