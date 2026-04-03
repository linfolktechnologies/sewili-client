import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-user-notifications',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-notifications.component.html',
  styleUrl: './user-notifications.component.scss'
})
export class UserNotificationsComponent {
  notifications = [
    {
      id: 1,
      type: 'rejection',
      title: 'Listing Rejected by Moderator',
      message: 'Modern Apartment in Nawala was rejected. Category should be Business Property.',
      time: '2h ago',
      read: false,
      route: ['/user-profile', 'listings', 'rejection', 2],
      icon: 'mdi-close-octagon-outline'
    },
    {
      id: 2,
      type: 'message',
      title: 'Someone messaged you',
      message: 'New inquiry about Luxury Villa in Colombo 7.',
      time: '10m ago',
      read: false,
      route: ['/user-profile', 'messages'],
      icon: 'mdi-message-text-outline'
    },
    {
      id: 3,
      type: 'system',
      title: 'Ad Performance Weekly Summary',
      message: 'Your ad views increased by 18.6% this week compared with previous week.',
      time: '1d ago',
      read: true,
      route: ['/user-profile', 'report'],
      icon: 'mdi-chart-line'
    }
  ];

  get unreadCount(): number {
    return this.notifications.filter(item => !item.read).length;
  }
}
