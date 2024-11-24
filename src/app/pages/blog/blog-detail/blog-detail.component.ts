import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { SidebarComponent } from '../../../components/sidebar/sidebar.component';
import { TopbarComponent } from '../../../components/topbar/topbar.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { RouterLink, ActivatedRoute } from '@angular/router';
import BlogData from '../../../data/blog.json'

@Component({
  selector: 'app-blog-detail',
  standalone: true,
  imports: [CommonModule,SidebarComponent,TopbarComponent,FooterComponent,RouterLink],
  templateUrl: './blog-detail.component.html',
  styleUrl: './blog-detail.component.scss'
})
export class BlogDetailComponent {
  recentPost = [
    {
      image:'assets/images/property/6.jpg',
      title:'10 Things You About Real Estate',
      date:'13th March 2023'
    },
    {
      image:'assets/images/property/7.jpg',
      title:'Why We Love Real Estate',
      date:'5th May 2023'
    },
    {
      image:'assets/images/property/8.jpg',
      title:'110 Quick Tips About Real Estate',
      date:'19th June 2023'
    },
  ]
  socialData = [
    'facebook','instagram','twitter','linkedin','github','youtube','gitlab'
  ]

  constructor(private route:ActivatedRoute){}

  blogData = BlogData
  blogId:any;
  data:any

  ngOnInit(): void {
    this.blogId = this.route.snapshot.params['id'];
    this.data = this.blogData.find((item:any)=>item.id === parseInt(this.blogId))
  }
}
