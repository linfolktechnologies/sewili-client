import { CommonModule } from '@angular/common';
import { Component, HostListener, computed } from '@angular/core';
import { DialogService, DialogType } from '../../services/dialog.service';

@Component({
  selector: 'app-dialog',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.scss'
})
export class DialogComponent {
  readonly state;

  private readonly iconMap: Record<DialogType, string> = {
    error: 'mdi-close-circle-outline',
    info: 'mdi-information-outline',
    warning: 'mdi-alert-outline',
    success: 'mdi-check-circle-outline',
    confirm: 'mdi-help-circle-outline'
  };

  readonly icon = computed(() => {
    const current = this.state();
    return current ? this.iconMap[current.type] : '';
  });

  constructor(private dialogService: DialogService) {
    this.state = this.dialogService.state;
  }

  onConfirm(): void {
    this.dialogService.respond(true);
  }

  onCancel(): void {
    this.dialogService.respond(false);
  }

  onOverlayClick(): void {
    // Dismissing via the backdrop counts as a cancel / acknowledge-negative.
    this.dialogService.respond(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.state()) {
      this.dialogService.respond(false);
    }
  }
}
