import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FooterComponent } from '../../components/footer/footer.component';

import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [
    CommonModule,
    NavbarFullComponent,
    FooterComponent, TranslatePipe],
  templateUrl: './contact.component.html',
  styleUrl: './contact.component.scss'
})
export class ContactComponent {

}
