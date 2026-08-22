import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getStoredRenterProfileData, isSectionCompleted, RENTER_PROFILE_SECTIONS, RenterProfileSection, saveProgress, syncRenterProfileSummaryToStorage } from './renter-profile-sections';
import { UserService } from '../user.service';
import { AuthLoginService } from '../../auth/auth.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-user-renter-profile',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './user-renter-profile.component.html',
  styleUrl: './user-renter-profile.component.scss'
})
export class UserRenterProfileComponent {
  readonly personalDetailsKey = 'personal-details';
  sections: RenterProfileSection[] = RENTER_PROFILE_SECTIONS;
  completedKeys = new Set<string>();

  constructor(
    private userService: UserService,
    private authService: AuthLoginService
  ) {}

  ngOnInit(): void {
    this.loadCompletionState();
    this.syncProgressFromApi();
  }

  private syncProgressFromApi(): void {
    if (!this.authService.loggedIn()) {
      return;
    }

    this.userService.getRenterProfile().subscribe({
      next: (dto) => {
        saveProgress([
          { titleName: 'Personal details', IsDbSaved: dto.isBasicInforAdded },
          { titleName: 'Address history', IsDbSaved: dto.isAddressHistoryAdded },
          { titleName: 'Employment', IsDbSaved: dto.isEmploymentAdded },
          { titleName: 'Finances', IsDbSaved: dto.isFinancesAdded },
          { titleName: 'Identity documents', IsDbSaved: dto.isIdentityDocsAdded },
          { titleName: 'Emergency contact', IsDbSaved: dto.isEmergencyContactAdded },
          { titleName: 'People', IsDbSaved: dto.isPeopleAdded },
          { titleName: 'Pets', IsDbSaved: dto.isPetsAdded }
        ]);
        syncRenterProfileSummaryToStorage(dto);
        this.loadCompletionState();
      },
      error: () => { /* profile not yet created — progress stays as-is */ }
    });
  }

  get personalSections(): RenterProfileSection[] {
    return this.sections.filter(section => section.group === 'personal');
  }

  get householdSections(): RenterProfileSection[] {
    return this.sections.filter(section => section.group === 'household');
  }

  get completedCount(): number {
    return this.completedKeys.size;
  }

  get completionPercent(): number {
    return Math.round((this.completedCount / this.sections.length) * 100);
  }

  get isPersonalDetailsComplete(): boolean {
    return this.isComplete(this.personalDetailsKey);
  }

  isComplete(sectionKey: string): boolean {
    return this.completedKeys.has(sectionKey);
  }

  isSectionLocked(section: RenterProfileSection): boolean {
    return section.key !== this.personalDetailsKey && !this.isPersonalDetailsComplete;
  }

  onSectionClick(event: Event, section: RenterProfileSection): void {
    if (!this.isSectionLocked(section)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
  }

  private loadCompletionState(): void {
    const stored = getStoredRenterProfileData();
    this.completedKeys = new Set(
      this.sections
        .filter(section => isSectionCompleted(section, stored[section.key]))
        .map(section => section.key)
    );
  }
}
