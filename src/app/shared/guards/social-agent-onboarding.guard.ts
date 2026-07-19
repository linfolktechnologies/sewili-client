import { CanDeactivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import { AuthSignupComponent } from '../../pages/auth/auth-signup/auth-signup.component';

export const socialAgentOnboardingCanDeactivate: CanDeactivateFn<AuthSignupComponent> = (
  component
) => {
  if (component.canDeactivate()) {
    return true;
  }

  inject(ToastrService).warning('Please complete the agent details form to continue.');
  return false;
};
