import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-user-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './user-settings.component.html',
  styleUrl: './user-settings.component.scss'
})
export class UserSettingsComponent {
  isSaving = false;

  settings = {
    language: 'en',
    dimension: 'sqft',
    theme: 'light',
    contactVisibility: 'show',
  };

  languageOptions = [
    { value: 'si', label: 'Sinhala' },
    { value: 'en', label: 'English' },
    { value: 'ta', label: 'Tamil' },
  ];

  dimensionOptions = [
    { value: 'sqft', label: 'Square Ft' },
    { value: 'sqm', label: 'Sqr M' },
    { value: 'm', label: 'Meter (M)' },
    { value: 'ft', label: 'Feet (Ft)' },
  ];

  themeOptions = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  contactVisibilityOptions = [
    { value: 'show', label: 'Contact number shown initially' },
    { value: 'hide', label: 'Contact number hidden initially' },
  ];

  ngOnInit(): void {
    const raw = localStorage.getItem('userProfileSettings');
    if (!raw) {
      this.applyTheme(this.settings.theme);
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      this.settings = {
        ...this.settings,
        ...parsed,
      };
    } catch {
      // Keep defaults when storage data is invalid.
    }

    this.applyTheme(this.settings.theme);
  }

  saveSettings(): void {
    this.isSaving = true;
    localStorage.setItem('userProfileSettings', JSON.stringify(this.settings));
    this.applyTheme(this.settings.theme);

    setTimeout(() => {
      this.isSaving = false;
    }, 350);
  }

  previewTheme(theme: string): void {
    this.settings.theme = theme;
    this.applyTheme(theme);
  }

  private applyTheme(theme: string): void {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      return;
    }
    root.classList.remove('dark');
  }

}
