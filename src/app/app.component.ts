import { Component, OnInit, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { SwitcherComponent } from './components/switcher/switcher.component';
import { DialogComponent } from './shared/widgets/dialog/dialog.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule, 
    RouterOutlet, 
    SwitcherComponent,
    DialogComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})

export class AppComponent implements
  OnInit {


  constructor() { }

  ngOnInit(): void {
  }

}
