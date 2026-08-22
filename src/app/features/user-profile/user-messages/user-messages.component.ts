import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-user-messages',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './user-messages.component.html',
  styleUrl: './user-messages.component.scss'
})
export class UserMessagesComponent {
  conversations = [
    {
      id: 1,
      sender: 'Nuwan Perera',
      topic: 'Inquiry: Luxury Villa in Colombo 7',
      lastMessage: 'Can we schedule a viewing this Saturday around 3 PM?',
      time: '10:24 AM',
      unread: 2,
      online: true,
      avatar: 'assets/images/client/02.jpg'
    },
    {
      id: 2,
      sender: 'Moderator Team',
      topic: 'Listing Review Update',
      lastMessage: 'Please update category to Business Property before resubmission.',
      time: 'Yesterday',
      unread: 1,
      online: false,
      avatar: 'assets/images/client/03.jpg'
    },
    {
      id: 3,
      sender: 'Amali Fernando',
      topic: 'Apartment in Nawala',
      lastMessage: 'Is the price negotiable and are utilities included?',
      time: 'Mon',
      unread: 0,
      online: false,
      avatar: 'assets/images/client/04.jpg'
    }
  ];

  activeConversationId = 1;

  get activeConversation() {
    return this.conversations.find(item => item.id === this.activeConversationId) || this.conversations[0];
  }

  selectConversation(id: number): void {
    this.activeConversationId = id;
  }
}
