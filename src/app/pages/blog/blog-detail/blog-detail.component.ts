import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-blog-detail',
  standalone: true,
  imports: [
    CommonModule,
    NavbarFullComponent,
    FooterComponent,
    RouterLink, TranslatePipe],
  templateUrl: './blog-detail.component.html',
  styleUrl: './blog-detail.component.scss'
})
export class BlogDetailComponent {

}
