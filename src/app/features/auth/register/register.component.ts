import { CommonModule } from '@angular/common';
import { Component, Inject, PLATFORM_ID } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BackToHomeComponent } from '../../../shared/widgets/back-to-home/back-to-home.component';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../auth.service';
import { SocialAuthService } from '@abacritt/angularx-social-login';
import { UserService } from '../../user-profile/user.service';
import { GlobalService } from '../../../shared/common/global.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, BackToHomeComponent, RouterLink],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  date: any;
  registerForm!: FormGroup;
  constructor(
      private authService: AuthLoginService,
      private toastr: ToastrService,
      private fb: FormBuilder,
      private router: Router,
      private socialAuthService: SocialAuthService,
      private userService: UserService,
      //private signalRService: SignalRService,
      //private recaptchaV3Service: ReCaptchaV3Service,
      private globalService: GlobalService,
      @Inject(PLATFORM_ID) private platformId: Object
    ) {}
  ngOnInit(): void {
    //Called after the constructor, initializing input properties, and the first call to ngOnChanges.
    //Add 'implements OnInit' to the class.
    this.date = new Date().getFullYear();
    this.registerForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required],
    });
  }
  

}
