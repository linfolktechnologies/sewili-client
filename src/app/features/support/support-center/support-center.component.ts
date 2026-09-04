import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { AuthLoginService } from '../../auth/auth.service';
import { AdvertService } from '../../advert/advert.service';
import { SupportChatSummary, SupportService } from '../support.service';

interface FaqItem {
  question: string;
  answer: string;
  topics: string[];
}

interface WizardAdvert {
  id: number;
  title: string;
  coverImage: string;
}

/**
 * Everything a customer does when they are stuck, on one page.
 *
 * Three ways out, in the order they cost: read the answer, ask somebody now, or
 * leave it with us. Putting them on separate pages makes somebody who cannot
 * find the answer navigate again to ask a question - at the exact moment they
 * are least inclined to.
 *
 * The FAQ is filtered rather than paged. Search on a help page is the first
 * thing anybody reaches for, and a list that shrinks as you type answers the
 * question "is this covered at all?" faster than any amount of categorisation.
 */
@Component({
  selector: 'app-support-center',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './support-center.component.html',
  styleUrl: './support-center.component.scss'
})
export class SupportCenterComponent implements OnInit {
  // ---------- FAQ ----------

  readonly faqs: FaqItem[] = [
    {
      question: 'How do I list a property?',
      answer: 'Sign in, open Add Listing, and pick whether you are renting or selling. '
        + 'The form asks only for what that kind of listing needs. A listing goes to a '
        + 'moderator before it appears publicly, which usually takes a few hours.',
      topics: ['listing', 'advert', 'post', 'sell', 'rent']
    },
    {
      question: 'Why is my listing not showing yet?',
      answer: 'New listings are reviewed before they go live. If a moderator asks for '
        + 'changes you will get an email explaining what to change, and the listing goes '
        + 'straight back into the queue once you update it.',
      topics: ['listing', 'moderation', 'approval', 'pending']
    },
    {
      question: 'How do inspections work?',
      answer: 'An owner schedules inspection times on their listing. You register for a '
        + 'time that suits you, and the owner is told you are coming. On the day they mark '
        + 'who attended.',
      topics: ['inspection', 'viewing', 'open house']
    },
    {
      question: 'The Apply button is disabled on a rental. Why?',
      answer: 'Some landlords take applications only from people who have attended an '
        + 'inspection. Register for an inspection, and once the owner has marked you as '
        + 'having attended, Apply opens for you.',
      topics: ['apply', 'application', 'inspection', 'rental', 'disabled']
    },
    {
      question: 'How do I apply to rent a property?',
      answer: 'Open the listing and choose Apply. You will be asked for your renter '
        + 'profile, who is moving in, and when. You can track every application you have '
        + 'made from your profile.',
      topics: ['apply', 'application', 'rent', 'tenant']
    },
    {
      question: 'I was charged but nothing happened.',
      answer: 'Payments occasionally take a few minutes to settle. If an hour has passed, '
        + 'raise a ticket below with the date and amount and support will trace it.',
      topics: ['payment', 'charge', 'billing', 'refund', 'money']
    },
    {
      question: 'How do I add people to my agency?',
      answer: 'Agency administrators can invite colleagues from the agency console. If '
        + 'they already have an account they are added straight away; otherwise they get '
        + 'an invitation to create one.',
      topics: ['agency', 'agent', 'employee', 'team', 'invite']
    },
    {
      question: 'Somebody left my agency. What happens to their listings?',
      answer: 'When an employee is removed, their open listings move to the agency '
        + 'administrator, who then receives every application and enquiry on them.',
      topics: ['agency', 'employee', 'listing', 'transfer']
    },
    {
      question: 'I cannot sign in.',
      answer: 'Use Forgot Password on the sign-in page first. If the reset email never '
        + 'arrives, or the account is locked, raise a ticket and support can unlock it.',
      topics: ['login', 'sign in', 'password', 'locked', 'account']
    },
    {
      question: 'How do I delete my account?',
      answer: 'Raise a ticket below and choose Account. Deletion is permanent, so it is '
        + 'done by a person rather than a button, and you will be asked to confirm.',
      topics: ['account', 'delete', 'close', 'privacy']
    }
  ];

  search = '';
  openFaq: number | null = null;

  // ---------- talking to somebody ----------

  isSignedIn = false;
  myChats: SupportChatSummary[] = [];
  isStartingChat = false;
  chatError = '';
  chatSubject = '';

  // ---------- the ticket wizard ----------

  /**
   * Four steps, and the first three each ask one thing.
   *
   * A support form that shows every field at once is answered badly: people
   * describe the problem in the subject, pick a category that does not match,
   * and leave the listing blank. Asking one question at a time costs a few
   * clicks and buys a ticket somebody can actually action.
   */
  wizardOpen = false;
  step = 1;
  readonly lastStep = 4;

  readonly topics = [
    { value: 1, label: 'Signing in', hint: 'Passwords, locked accounts, two-factor', icon: 'mdi-lock-outline' },
    { value: 8, label: 'A listing', hint: 'Moderation, edits, something looks wrong', icon: 'mdi-home-city-outline' },
    { value: 4, label: 'Payments', hint: 'Charges, invoices, refunds', icon: 'mdi-credit-card-outline' },
    { value: 3, label: 'My agency', hint: 'Verification, colleagues, plans', icon: 'mdi-office-building-outline' },
    { value: 0, label: 'Something else', hint: 'Anything not on this list', icon: 'mdi-help-circle-outline' }
  ];

  selectedTopic: number | null = null;
  selectedAdvertId: number | null = null;
  description = '';

  myAdverts: WizardAdvert[] = [];
  isLoadingAdverts = false;
  isSubmitting = false;
  submitError = '';
  submittedReference = '';

  constructor(
    private support: SupportService,
    private auth: AuthLoginService,
    private adverts: AdvertService,
    private router: Router
  ) { }

  ngOnInit(): void {
    this.isSignedIn = this.auth.loggedIn();

    if (this.isSignedIn) {
      this.support.myChats().subscribe({
        next: (chats) => { this.myChats = chats.slice(0, 3); },
        error: () => { this.myChats = []; }
      });
    }
  }

  // ---------- FAQ ----------

  get visibleFaqs(): FaqItem[] {
    const term = this.search.trim().toLowerCase();

    if (!term) {
      return this.faqs;
    }

    return this.faqs.filter((faq) =>
      faq.question.toLowerCase().includes(term)
      || faq.answer.toLowerCase().includes(term)
      || faq.topics.some((topic) => topic.includes(term)));
  }

  toggleFaq(index: number): void {
    this.openFaq = this.openFaq === index ? null : index;
  }

  // ---------- chat ----------

  startChat(): void {
    if (!this.requireSignIn() || this.isStartingChat) {
      return;
    }

    this.isStartingChat = true;
    this.chatError = '';

    this.support
      .startChat({ subject: this.chatSubject.trim() || undefined })
      .pipe(finalize(() => (this.isStartingChat = false)))
      .subscribe({
        next: (chat) => this.router.navigate(['/support/chat', chat.chatCode]),
        error: (error) => { this.chatError = error?.message || 'Support could not be reached just now.'; }
      });
  }

  // ---------- wizard ----------

  openWizard(): void {
    if (!this.requireSignIn()) {
      return;
    }

    this.wizardOpen = true;
    this.step = 1;
    this.submittedReference = '';
    this.submitError = '';
  }

  closeWizard(): void {
    this.wizardOpen = false;
  }

  chooseTopic(value: number): void {
    this.selectedTopic = value;

    // Only a listing question needs a listing, so the others skip that step
    // rather than showing it empty and asking people to press Next.
    if (this.needsAdvert) {
      this.loadMyAdverts();
    }

    this.step = 2;
  }

  get needsAdvert(): boolean {
    return this.selectedTopic === 8;
  }

  private loadMyAdverts(): void {
    if (this.myAdverts.length || this.isLoadingAdverts) {
      return;
    }

    const username = String(localStorage.getItem('userName') || sessionStorage.getItem('userName') || '').trim();

    if (!username) {
      return;
    }

    this.isLoadingAdverts = true;

    this.adverts
      .getAdvertsByCreatorUsername(username)
      .pipe(finalize(() => (this.isLoadingAdverts = false)))
      .subscribe({
        next: (response: any) => {
          const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? response;
          const entities = Array.isArray(content?.entities) ? content.entities
            : Array.isArray(content) ? content : [];

          this.myAdverts = entities
            .map((item: any) => ({
              id: Number(item?.id ?? item?.Id ?? 0),
              title: String(item?.title ?? item?.Title ?? '').trim() || 'Untitled listing',
              coverImage: String(item?.coverImage ?? item?.CoverImage ?? '').trim()
            }))
            .filter((item: WizardAdvert) => item.id > 0);
        },
        error: () => { this.myAdverts = []; }
      });
  }

  next(): void {
    if (this.step === 2 && this.needsAdvert && !this.selectedAdvertId) {
      return;
    }

    if (this.step === 3 && this.description.trim().length < 10) {
      return;
    }

    // A topic that is not about a listing has nothing to pick on step two.
    if (this.step === 1 && !this.needsAdvert) {
      this.step = 3;
      return;
    }

    if (this.step === 2 && !this.needsAdvert) {
      this.step = 3;
      return;
    }

    this.step = Math.min(this.lastStep, this.step + 1);
  }

  back(): void {
    if (this.step === 3 && !this.needsAdvert) {
      this.step = 1;
      return;
    }

    this.step = Math.max(1, this.step - 1);
  }

  get canContinue(): boolean {
    if (this.step === 1) return this.selectedTopic !== null;
    if (this.step === 2) return !this.needsAdvert || !!this.selectedAdvertId;
    if (this.step === 3) return this.description.trim().length >= 10;
    return true;
  }

  get selectedTopicLabel(): string {
    return this.topics.find((topic) => topic.value === this.selectedTopic)?.label ?? '';
  }

  get selectedAdvertTitle(): string {
    return this.myAdverts.find((advert) => advert.id === this.selectedAdvertId)?.title ?? '';
  }

  submit(): void {
    if (this.isSubmitting || this.selectedTopic === null) {
      return;
    }

    this.isSubmitting = true;
    this.submitError = '';

    this.support
      .raiseTicket({
        requestType: this.selectedTopic,
        description: this.description.trim(),
        relatedEntityType: this.selectedAdvertId ? 'Advert' : null,
        relatedEntityId: this.selectedAdvertId ? String(this.selectedAdvertId) : null
      })
      .pipe(finalize(() => (this.isSubmitting = false)))
      .subscribe({
        next: (ticket: any) => {
          this.submittedReference = String(ticket?.referenceCode ?? ticket?.ReferenceCode ?? '').trim() || 'raised';
          this.step = this.lastStep;
        },
        error: (error) => { this.submitError = error?.message || 'That could not be sent. Please try again.'; }
      });
  }

  resetWizard(): void {
    this.step = 1;
    this.selectedTopic = null;
    this.selectedAdvertId = null;
    this.description = '';
    this.submittedReference = '';
    this.submitError = '';
  }

  private requireSignIn(): boolean {
    if (this.auth.loggedIn()) {
      return true;
    }

    this.router.navigate(['/auth/login'], { queryParams: { returnUrl: '/support' } });
    return false;
  }
}
