import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { SidebarComponent } from '../../../shared/widgets/sidebar/sidebar.component';
import { TopbarComponent } from '../../../shared/widgets/topbar/topbar.component';
import { NavbarComponent } from '../../../shared/widgets/navbar/navbar.component';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PropertyService } from '../property.service';
import { ToastrService } from 'ngx-toastr';
@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule, NavbarComponent, NgSelectModule, FooterComponent,CommonModule, ReactiveFormsModule],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss',
})
export class AddPropertyComponent {
  propertyForm!: FormGroup;
  setFile: any;
  constructor(private fb: FormBuilder, private propertyService : PropertyService, private toastr : ToastrService) {}

  ngOnInit(): void {
    this.propertyForm = this.fb.group({
      title: ['', Validators.required],
      description: ['', Validators.required],
      unitNo: ['', Validators.required],
      street: ['', Validators.required],
      city: ['', Validators.required],
      stateOrProvince: ['', Validators.required],
      postalCode: ['', Validators.required],
      lat: ['51.3896', Validators.required], // Dummy Lat value
      long: ['0.4527', Validators.required], // Dummy Long value
      maximumValue: ['', [Validators.required, Validators.min(0)]],
      minimumValue: ['', [Validators.required, Validators.min(0)]],
      propertyType: [1, Validators.required],
    });
  }

  onSubmit(): void {
    if (this.propertyForm.invalid) {
      alert('Please fill all required fields correctly.');
      return;
    }

    const formData = this.propertyForm.value;
    this.propertyService.addAdvert(formData).subscribe({
      next: (response: any) => {
        console.log('Property added successfully', response);
        this.toastr.success('Property added successfully!');
      },
      error: (error: any) => {
        console.error('Error adding property', error);
        this.toastr.error('Failed to add property.');
      },
    });
  }
  handleChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
  }
}
