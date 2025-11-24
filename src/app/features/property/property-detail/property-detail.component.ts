import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { tns } from 'tiny-slider/src/tiny-slider';
import { NavbarComponent } from '../../../shared/widgets/navbar/navbar.component';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { PropertyService } from '../property.service';

@Component({
  selector: 'app-property-detail',
  standalone: true,
  imports: [...SHARED_IMPORTS, NavbarFullComponent, CommonModule, RouterLink],
  templateUrl: './property-detail.component.html',
  styleUrl: './property-detail.component.scss',
})
export class PropertyDetailComponent {
  slider: any;
  property: any;

  constructor(
    private route: ActivatedRoute,
    private propertyService: PropertyService
  ) { }

  ngOnInit() {
    this.route.params.subscribe((params) => {
      this.property = null; // Clear previous data
      const id = params['id'];
      if (id) {
        this.getProperty(id);
      }
    });
  }

  getProperty(id: string) {
    this.propertyService.getPropertyById(id).subscribe({
      next: (data) => {
        this.property = data.responseBody.content;
        setTimeout(() => {
          this.initSlider();
        }, 0);
      },
      error: (err) => {
        console.error('Error fetching property:', err);
      },
    });
  }

  initSlider() {
    const sliderContainer = document.querySelector('.tiny-one-item');
    if (sliderContainer && sliderContainer.children.length > 0) {
      if (this.slider) {
        this.slider.destroy();
      }
      this.slider = tns({
        container: '.tiny-one-item',
        items: 1,
        controls: true,
        mouseDrag: true,
        loop: true,
        rewind: true,
        autoplay: true,
        autoplayButtonOutput: false,
        autoplayTimeout: 3000,
        navPosition: 'bottom',
        controlsText: [
          '<i class="mdi mdi-chevron-left "></i>',
          '<i class="mdi mdi-chevron-right"></i>',
        ],
        nav: false,
        speed: 400,
        gutter: 0,
      });
    }
  }

  ngAfterViewInit() {
    // Slider initialization moved to getProperty to ensure data is loaded
  }
  images = [
    '../../../../assets/images/property/single/1.jpg',
    '../../../../assets/images/property/single/2.jpg',
    '../../../../assets/images/property/single/3.jpg',
    '../../../../assets/images/property/single/4.jpg',
    '../../../../assets/images/property/single/5.jpg',
  ];
}
