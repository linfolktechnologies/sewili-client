import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getStoredRenterProfileData, isSectionCompleted, RENTER_PROFILE_SECTIONS, RenterProfileSection } from './renter-profile-sections';

@Component({
  selector: 'app-user-renter-profile',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-renter-profile.component.html',
  styleUrl: './user-renter-profile.component.scss'
})
export class UserRenterProfileComponent {
  sections: RenterProfileSection[] = RENTER_PROFILE_SECTIONS;
  completedKeys = new Set<string>();

  ngOnInit(): void {
    this.loadCompletionState();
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

  isComplete(sectionKey: string): boolean {
    return this.completedKeys.has(sectionKey);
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
