import { Component, OnInit } from "@angular/core";
import { AuthLoginService } from "../auth.service";
import { Router } from "@angular/router";

@Component({
  standalone: true,
  selector: 'app-logout-handler',
  template: '', // no template needed
  imports: [],
})
export class LogoutHandlerComponent implements OnInit {
  constructor(private authService: AuthLoginService, private router: Router) {}

  ngOnInit(): void {
    this.authService.logout().subscribe(() => {
      this.router.navigate(['/login']); // or wherever you want to go
    });
  }
}