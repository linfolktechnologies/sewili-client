import { Component, OnInit, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { DialogComponent } from './shared/widgets/dialog/dialog.component';
import { UpgradePromptComponent } from './shared/widgets/upgrade-prompt/upgrade-prompt.component';
import { MfaReminderComponent } from './shared/widgets/mfa-reminder/mfa-reminder.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule, 
    RouterOutlet, 
    DialogComponent,
    UpgradePromptComponent,
    MfaReminderComponent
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
