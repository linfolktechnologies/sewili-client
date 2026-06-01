import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { tns } from 'tiny-slider/src/tiny-slider';

@Component({
  selector: 'app-client-two',
  standalone: true,
  imports: [
    CommonModule
  ],
  templateUrl: './client-two.component.html',
  styleUrl: './client-two.component.scss'
})
export class ClientTwoComponent {
  slider: any;

  ngAfterViewInit() {
    const sliderContainer = document.querySelector('.tiny-three-item');
    if (sliderContainer) {
      this.slider = tns({
        container: '.tiny-three-item',
        controls: false,
        mouseDrag: true,
        loop: true,
        rewind: true,
        autoplay: true,
        autoplayButtonOutput: false,
        autoplayTimeout: 3000,
        navPosition: "bottom",
        speed: 400,
        gutter: 12,
        responsive: {
            992: {
                items: 3
            },

            767: {
                items: 2
            },

            320: {
                items: 1
            },
        },
      });
    }
  }
    clientData = [
      {
        image:'assets/images/client/01.jpg',
        name:'Christa Smith',
        title:'Manager',
        desc:'"Exceptional service and seamless process. Increased visibility and saved significant costs."'
      },
      {
        image:'assets/images/client/02.jpg',
        name:'Christa Smith',
        title:'Manager',
        desc:'"Outstanding platform for independent sellers. My property sold in record time at asking price."'
      },
      {
        image:'assets/images/client/03.jpg',
        name:'Christa Smith',
        title:'Manager',
        desc:'" My favorite part about selling my home myself was that we got to meet and get to know the people personally. This made it so much more enjoyable!  "'
      },
      {
        image:'assets/images/client/04.jpg',
        name:'Christa Smith',
        title:'Manager',
        desc:'" Great experience all around! Easy to use and efficient. "'
      },
      {
        image:'assets/images/client/05.jpg',
        name:'Christa Smith',
        title:'Manager',
        desc:'"Transparent pricing and responsive support. Made selling stress-free and straightforward."'
      },
      {
        image:'assets/images/client/06.jpg',
        name:'Christa Smith',
        title:'Manager',
        desc:'"Fair pricing, quick to respond, and user-friendly interface. Highly recommended!"'
      },
    ]

}
