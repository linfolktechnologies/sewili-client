import { CommonModule } from '@angular/common';
import { Component, OnInit, VERSION } from '@angular/core';
import { NavbarComponent } from '../../../../components/navbar/navbar.component';
import { FooterComponent } from '../../../../components/footer/footer.component';

import { LightgalleryModule } from 'lightgallery/angular';
import { BeforeSlideDetail } from 'lightgallery/lg-events';
import { RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../../components/navbar-full/navbar-full.component';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';


@Component({
  selector: 'app-property-detail',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule, 
    NavbarFullComponent, 
    FooterComponent, 
    LightgalleryModule, TranslatePipe],
  templateUrl: './property-detail.component.html',
})
export class PropertyDetailComponent implements OnInit{
  ngOnInit() {
  }
  name = "Angular " + VERSION.major;
  settings = {
    counter: false,
  };
  onBeforeSlide = (detail: BeforeSlideDetail): void => {
    const { index, prevIndex } = detail;
    console.log(index, prevIndex);
  };
  
}
