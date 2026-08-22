import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import blog from '../../../data/blog.json'
import { FooterComponent } from '../../../components/footer/footer.component';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

interface Blog {
  id: number
  image: string
  title: string
  date: string
  tag: string
}

@Component({
  selector: 'app-blog-sidebar',
  standalone: true,
  imports: [
    CommonModule,
    NavbarFullComponent,
    FooterComponent,
    RouterLink, TranslatePipe],
  templateUrl: './blog-sidebar.component.html',
  styleUrl: './blog-sidebar.component.scss'
})
export class BlogSidebarComponent {
  blogData: Blog[] = blog;
}
