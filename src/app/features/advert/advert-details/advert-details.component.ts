import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AdvertService } from '../advert.service';
import { tns } from 'tiny-slider/src/tiny-slider';

@Component({
  selector: 'app-advert-details',
  standalone: true,
  imports: [...SHARED_IMPORTS, NavbarFullComponent, CommonModule, RouterLink],
  templateUrl: './advert-details.component.html',
  styleUrl: './advert-details.component.scss'
})
export class AdvertDetailsComponent {
  slider: any;
  advert: any;

  constructor(
    private route: ActivatedRoute,
    private advertService: AdvertService
  ) { }

  ngOnInit() {
    this.route.params.subscribe((params) => {
      this.advert = null; // Clear previous data
      const id = params['id'];
      if (id) {
        this.getAdvert(id);
      }
    });
  }

  getAdvert(id: string) {
    this.advertService.getAdvertById(id).subscribe({
      next: (data) => {
        this.advert = data.responseBody.content;
        console.log('Advert data:', this.advert);
        setTimeout(() => {
          this.initSlider();
        }, 0);
      },
      error: (err) => {
        console.error('Error fetching advert:', err);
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
    // Slider initialization moved to getAdvert to ensure data is loaded
  }
}
