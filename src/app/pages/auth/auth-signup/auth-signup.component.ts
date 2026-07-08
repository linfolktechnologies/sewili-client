import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import * as feather from 'feather-icons';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthLoginService } from '../../../features/auth/auth.service';
import { ToastrService } from 'ngx-toastr';
import { Router } from '@angular/router';

@Component({
  selector: 'app-auth-signup',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule
  ],
  templateUrl: './auth-signup.component.html',
  styleUrl: './auth-signup.component.scss'
})

export class AuthSignupComponent implements
  OnInit, AfterViewInit {
  signupForm!: FormGroup;
  currentStep = 1;
  isSubmitting = false;
  returnUrl = '';

  constructor(
    private fb: FormBuilder,
    private authService: AuthLoginService,
    private toastr: ToastrService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();

    this.signupForm = this.fb.group({
      userType: ['', Validators.required],
      agentAuthCode: [''],
      noAuthCode: [false],
      username: ['', Validators.required],
      password: ['', [Validators.required, Validators.minLength(8)]],
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      agentTitle: [''],
      agentName: [''],
      agentDomainName: [''],
      agentDescription: [''],
    });

    this.signupForm.get('userType')?.valueChanges.subscribe(() => {
      this.applyRoleRules();
      this.currentStep = 1;
    });

    this.signupForm.get('noAuthCode')?.valueChanges.subscribe((checked) => {
      if (checked) {
        this.signupForm.patchValue({ agentAuthCode: '' }, { emitEvent: false });
      }
    });

    this.applyRoleRules();
  }

  ngAfterViewInit() {
    feather.replace();
  }

  get isAgent(): boolean {
    return this.signupForm?.get('userType')?.value === 'agent';
  }

  get totalSteps(): number {
    if (!this.isAgent) {
      return 2;
    }

    if (this.signupForm?.get('noAuthCode')?.value) {
      return 3;
    }

    return this.isAgent ? 4 : 2;
  }

  get isNoCodeAgentFlow(): boolean {
    return this.isAgent && !!this.signupForm?.get('noAuthCode')?.value;
  }

  get areUserFieldsComplete(): boolean {
    return this.areControlsValid(['username', 'password', 'firstName', 'lastName', 'email']);
  }

  get canSubmitFromUi(): boolean {
    return this.currentStep === this.totalSteps && this.isFinalStepValid(false) && !this.isSubmitting;
  }

  nextStep(): void {
    if (!this.canMoveNext()) {
      return;
    }

    if (this.currentStep < this.totalSteps) {
      this.currentStep += 1;
    }
  }

  prevStep(): void {
    if (this.currentStep > 1) {
      this.currentStep -= 1;
    }
  }

  submit(): void {
    if (this.currentStep !== this.totalSteps) {
      return;
    }

    if (!this.isFinalStepValid(true)) {
      return;
    }

    const formValue = this.signupForm.value;
    const payload = {
      username: (formValue.username || '').trim(),
      password: formValue.password,
      firstName: (formValue.firstName || '').trim(),
      lastName: (formValue.lastName || '').trim(),
      email: (formValue.email || '').trim(),
      tenantId: null,
      isStandalone: !this.isAgent,
      agent: this.isAgent
        ? {
            title: (formValue.agentTitle || '').trim(),
            name: (formValue.agentName || '').trim(),
            domainName: (formValue.agentDomainName || '').trim(),
            domainVerified: false,
            description: (formValue.agentDescription || '').trim(),
          }
        : null,
    };

    this.isSubmitting = true;
    this.authService.register(payload).subscribe({
      next: () => {
        this.toastr.success('Registration completed successfully.');
        this.router.navigate(['/auth/login'], {
          queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : undefined
        });
      },
      error: () => {
        this.toastr.error('Unable to register. Please try again.');
        this.isSubmitting = false;
      },
      complete: () => {
        this.isSubmitting = false;
      },
    });
  }

  private canMoveNext(): boolean {
    if (this.currentStep === 1) {
      const control = this.signupForm.get('userType');
      control?.markAsTouched();
      return !!control?.valid;
    }

    if (!this.isAgent && this.currentStep === 2) {
      this.touchControls(['username', 'password', 'firstName', 'lastName', 'email']);
      return this.areControlsValid(['username', 'password', 'firstName', 'lastName', 'email']);
    }

    if (this.isAgent && this.currentStep === 2) {
      const authCode = (this.signupForm.get('agentAuthCode')?.value || '').trim();
      const noAuthCode = !!this.signupForm.get('noAuthCode')?.value;
      return authCode.length > 0 || noAuthCode;
    }

    if (this.isAgent && this.currentStep === 3) {
      this.touchControls(['username', 'password', 'firstName', 'lastName', 'email']);
      return this.areControlsValid(['username', 'password', 'firstName', 'lastName', 'email']);
    }

    return true;
  }

  private isFinalStepValid(markTouched: boolean): boolean {
    const userControls = ['username', 'password', 'firstName', 'lastName', 'email'];
    const agentControls = ['agentTitle', 'agentName', 'agentDomainName', 'agentDescription'];

    if (!this.isAgent) {
      if (markTouched) {
        this.touchControls(userControls);
      }
      return this.areControlsValid(userControls);
    }

    if (this.isNoCodeAgentFlow) {
      if (markTouched) {
        this.touchControls([...userControls, ...agentControls]);
      }
      return this.areControlsValid([...userControls, ...agentControls]);
    }

    if (markTouched) {
      this.touchControls(agentControls);
    }
    return this.areControlsValid(agentControls);
  }

  private applyRoleRules(): void {
    const agentControls = ['agentTitle', 'agentName', 'agentDomainName', 'agentDescription'];

    agentControls.forEach((controlName) => {
      const control = this.signupForm.get(controlName);
      if (!control) {
        return;
      }

      if (this.isAgent) {
        control.setValidators([Validators.required]);
      } else {
        control.clearValidators();
      }
      control.updateValueAndValidity({ emitEvent: false });
    });

    if (!this.isAgent) {
      this.signupForm.patchValue(
        {
          agentAuthCode: '',
          noAuthCode: false,
          agentTitle: '',
          agentName: '',
          agentDomainName: '',
          agentDescription: '',
        },
        { emitEvent: false }
      );
    }
  }

  private touchControls(controlNames: string[]): void {
    controlNames.forEach((controlName) => this.signupForm.get(controlName)?.markAsTouched());
  }

  private areControlsValid(controlNames: string[]): boolean {
    return controlNames.every((controlName) => !!this.signupForm.get(controlName)?.valid);
  }

}
