import { Component, OnInit } from "@angular/core";
import { AuthLoginService } from "../auth.service";
import { Router } from "@angular/router";
import { finalize } from 'rxjs';

@Component({
  standalone: true,
  selector: 'app-logout-handler',
  template: '', // no template needed
  imports: [],
})
export class LogoutHandlerComponent implements OnInit {
  constructor(private authService: AuthLoginService, private router: Router) {}

  ngOnInit(): void {
    this.authService
      .logout()
      .pipe(
        finalize(() => {
          this.authService.clearClientAuthState();
          this.router.navigate(['/auth/login'], { replaceUrl: true });
        })
      )
      .subscribe({
        next: () => {},
        error: () => {}
      });
  }
}