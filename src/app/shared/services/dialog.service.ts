import { Injectable, signal } from '@angular/core';

export type DialogType = 'error' | 'info' | 'warning' | 'success' | 'confirm';

export interface DialogOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
}

export interface DialogState {
  type: DialogType;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  showCancel: boolean;
}

const DEFAULT_TITLES: Record<DialogType, string> = {
  error: 'Something went wrong',
  info: 'Information',
  warning: 'Please note',
  success: 'Success',
  confirm: 'Please confirm'
};

/**
 * Central dialog service that replaces the native alert()/confirm() dialogs.
 * Use for blocking messages that require acknowledgement (error/info/warning/
 * success) or a decision (confirm). For non-blocking feedback use ToastrService.
 */
@Injectable({ providedIn: 'root' })
export class DialogService {
  private readonly _state = signal<DialogState | null>(null);
  readonly state = this._state.asReadonly();

  private resolver: ((result: boolean) => void) | null = null;

  error(message: string, options: Omit<DialogOptions, 'message'> = {}): Promise<boolean> {
    return this.open('error', { ...options, message });
  }

  info(message: string, options: Omit<DialogOptions, 'message'> = {}): Promise<boolean> {
    return this.open('info', { ...options, message });
  }

  warning(message: string, options: Omit<DialogOptions, 'message'> = {}): Promise<boolean> {
    return this.open('warning', { ...options, message });
  }

  success(message: string, options: Omit<DialogOptions, 'message'> = {}): Promise<boolean> {
    return this.open('success', { ...options, message });
  }

  /** Resolves true when confirmed, false when cancelled/dismissed. */
  confirm(message: string, options: Omit<DialogOptions, 'message'> = {}): Promise<boolean> {
    return this.open('confirm', { ...options, message });
  }

  /** Called by the dialog component when the user acts on the dialog. */
  respond(result: boolean): void {
    this._state.set(null);
    const resolve = this.resolver;
    this.resolver = null;
    resolve?.(result);
  }

  private open(type: DialogType, options: DialogOptions): Promise<boolean> {
    // Ensure a pending confirmation is not left unresolved.
    if (this.resolver) {
      const pending = this.resolver;
      this.resolver = null;
      pending(false);
    }

    return new Promise<boolean>((resolve) => {
      this.resolver = resolve;
      this._state.set({
        type,
        title: options.title?.trim() || DEFAULT_TITLES[type],
        message: options.message,
        confirmText: options.confirmText?.trim() || (type === 'confirm' ? 'Confirm' : 'OK'),
        cancelText: options.cancelText?.trim() || 'Cancel',
        showCancel: type === 'confirm'
      });
    });
  }
}
