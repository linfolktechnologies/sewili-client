import { CommonModule } from '@angular/common';
import { Component, ViewChild } from '@angular/core';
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
import { FilePickerComponent, FilePickerModule, ValidationError } from 'ngx-awesome-uploader';
import { CustomFilePickerAdapter } from '../../../shared/common/adapters/custom.filepicker.adapter';
import { UploadService } from '../../../shared/common/services/upload.service';
import { FileUpload } from '../../../shared/models/file.upload';
@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule, NavbarComponent, NgSelectModule, FooterComponent,CommonModule, ReactiveFormsModule,FilePickerModule],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss',
})
export class AddPropertyComponent {
  propertyForm!: FormGroup;
  propertyFormControls: any;
  submitted!: boolean;
  setFile: any;
  response: any;
  uploadRequest = {} as FileUpload;
   @ViewChild('uploader', { static: false }) uploader: FilePickerComponent | undefined;
   
  public adapter!: CustomFilePickerAdapter;
  constructor(private fb: FormBuilder, private propertyService : PropertyService, private toastr : ToastrService,private http: HttpClient,private uploadService:UploadService) {
    this.adapter = new CustomFilePickerAdapter(this.http)
  }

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
    this.propertyFormControls = this.propertyForm.controls;
  }
   public uploadSuccess(event:any): void {
    console.log(event);
  }
  
  public onValidationError(error: ValidationError): void {
    alert(`Validation Error ${error.error} in ${error.file?.name}`);
  }
onFileAdded(event:any){

}
  finishCrop(){
       this.uploadService.uploadFile(this.uploadRequest).subscribe(
      (response: any) => {
        this.response = response.responseBody.content;
        console.log(this.response);
      },
      (error) => {
        this.toastr.info(error);
      }
    );
  }

  onSubmit(): void {
    this.submitted = true;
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
