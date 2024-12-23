import { CommonModule } from '@angular/common';
import { HttpClientModule } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ToastrModule } from 'ngx-toastr';
import { SidebarComponent } from '../widgets/sidebar/sidebar.component';
import { TopbarComponent } from '../widgets/topbar/topbar.component';
import { FooterComponent } from '../widgets/footer/footer.component';
import { NavbarComponent } from '../widgets/navbar/navbar.component';

export const SHARED_IMPORTS = [
  CommonModule,
  FormsModule,
  ReactiveFormsModule,
  RouterModule,
  FooterComponent,
];
