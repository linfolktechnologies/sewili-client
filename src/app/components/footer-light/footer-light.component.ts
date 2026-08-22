import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-footer-light',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink, TranslatePipe],
  templateUrl: './footer-light.component.html',
  styleUrl: './footer-light.component.scss'
})
export class FooterLightComponent {
  date:number = new Date().getFullYear()
}
