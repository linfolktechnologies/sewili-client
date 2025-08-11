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
import { Subject, of } from 'rxjs';
import { debounceTime, switchMap, tap, catchError } from 'rxjs/operators';
@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule, NavbarComponent, NgSelectModule, FooterComponent, CommonModule, ReactiveFormsModule, FilePickerModule],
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
  provinceList: any[] = [];
  provinceLoading = false;
  provinceInput$ = new Subject<string>();
  districtList: any[] = [];
  districtLoading = false;
  districtInput$ = new Subject<string>();
  cityList: any[] = [];
  cityLoading = false;
  cityInput$ = new Subject<string>();
  addressResults: any[] = [];
  addressLoading = false;
  searchAddressInput$ = new Subject<string>();

  addAddressManually: boolean = false;

  constructor(
    private fb: FormBuilder,
    private propertyService: PropertyService,
    private toastr: ToastrService,
    private http: HttpClient,
    private uploadService: UploadService
  ) {
    this.adapter = new CustomFilePickerAdapter(this.http);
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
      district: ['', Validators.required],
      addAddressManually: [false],
      searchAddress: ['', Validators.required],
    });
    this.propertyFormControls = this.propertyForm.controls;

    this.provinceInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.provinceLoading = true)),
        switchMap((term: string) => this.fetchProvinces(term)),
        tap(() => (this.provinceLoading = false)),
        catchError(() => {
          this.provinceLoading = false;
          return of([]);
        })
      )
      .subscribe((provinces: any[]) => (this.provinceList = provinces));

    // Watch for province changes to load districts
    this.propertyForm.get('stateOrProvince')?.valueChanges.subscribe(provinceName => {
      if (provinceName) {
        this.loadDistricts(provinceName);
      } else {
        this.districtList = [];
        this.propertyForm.get('district')?.setValue('');
      }
    });

    // District search (optional, for typeahead)
    this.districtInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.districtLoading = true)),
        switchMap((term: string) => this.fetchDistricts(this.propertyForm.get('stateOrProvince')?.value, term)),
        tap(() => (this.districtLoading = false)),
        catchError(() => {
          this.districtLoading = false;
          return of([]);
        })
      )
      .subscribe((districts: any[]) => (this.districtList = districts));

    // City search (optional, for typeahead)
    this.cityInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.cityLoading = true)),
        switchMap((term: string) =>
          this.fetchCities(
            this.propertyForm.get('stateOrProvince')?.value,
            this.propertyForm.get('district')?.value,
            term
          )
        ),
        tap(() => (this.cityLoading = false)),
        catchError(() => {
          this.cityLoading = false;
          return of([]);
        })
      )
      .subscribe((cities: any[]) => (this.cityList = cities));

   this.searchAddressInput$
    .pipe(
      debounceTime(300),
      tap(() => this.addressLoading = true),
      switchMap(term => this.fetchAddressResults(term)),
      tap(() => this.addressLoading = false),
      catchError(() => {
        this.addressLoading = false;
        return of([]);
      })
    )
    .subscribe(results => {
      this.addressResults = results.map((addr: { unit: any; street: any; city: any; stateOrProvince: any; postalCode: any; }) => ({
        ...addr,
        fullAddress: `${addr.unit} ${addr.street}, ${addr.city}, ${addr.stateOrProvince} ${addr.postalCode}`
      }));
    });
  }

  public uploadSuccess(event: any): void {
    console.log(event);
  }

  public onValidationError(error: ValidationError): void {
    // Log for debugging: see what error.error is
    console.log('ValidationError:', error);

    // Check for all possible error codes for max file count
    if (
      error.error === 'maxFileCount' ||
      error.error === 'maxFileCountExceeded' ||
      error.error?.toLowerCase().includes('max')
    ) {
      this.toastr.error('You can only upload up to 5 images.');
    } else {
      this.toastr.error(`Validation Error: ${error.error} in ${error.file?.name}`);
    }
  }
  onFileAdded(event: any) {

  }
  finishCrop() {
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

  onProvinceFocus() {
    // Load all provinces when input is focused
    this.provinceInput$.next('');
  }

  onProvinceSearch(event: any) {
    const term = event.term || '';
    this.provinceInput$.next(term);
  }

  fetchProvinces(term: string) {
    return this.http.get<any>('http://localhost:7002/api/MasterLocation/GetProvinces').pipe(
      // Extract the entities array from the API response
      switchMap(res => {
        const entities = res?.responseBody?.content?.entities || [];
        // If there's a search term, filter by name (case-insensitive)
        const filtered = term
          ? entities.filter((p: any) => p.name.toLowerCase().includes(term.toLowerCase()))
          : entities;
        return of(filtered);
      })
    );
  }
  loadDistricts(provinceName: string) {
    this.districtLoading = true;
    this.fetchDistricts(provinceName, '').subscribe(districts => {
      this.districtList = districts;
      this.districtLoading = false;
      this.propertyForm.get('district')?.setValue('');
    });
  }



onSearchAddress(event: { term: string; items: any[] }) {
  this.searchAddressInput$.next(event.term);
}

fetchAddressResults(address: string) {
  if (!address) return of([]);
  const body = { Address: address };
  return this.http.post<any>('http://localhost:7002/api/AddressSearch/SearchAddress', body).pipe(
    switchMap(res => {
      const content = res?.responseBody?.content || [];
      return of(content.filter((item: null) => item != null));
    })
  );
}

  onSelectAddress(selectedAddress: any) {
    // Handler for selection change - add your code here if needed
  }

  fetchDistricts(provinceName: string, term: string) {
    if (!provinceName) return of([]);
    return this.http
      .get<any>(`http://localhost:7002/api/MasterLocation/SearchDistricts?provinceName=${encodeURIComponent(provinceName)}`)
      .pipe(
        switchMap(res => {
          let entities = res?.responseBody?.content?.entities || [];
          // Remove nulls and filter by name if searching
          entities = entities.filter((d: any) => d && d.name);
          if (term) {
            entities = entities.filter((d: any) => d.name.toLowerCase().includes(term.toLowerCase()));
          }
          return of(entities);
        })
      );
  }

 
  fetchCities(provinceName: string, districtName: string, term: string) {
    if (!provinceName || !districtName) return of([]);
    const body = {
      Filters: {
        Province: provinceName,
        District: districtName
      },
      Paging: {
        PageNo: 1,
        PageSize: 50
      },
      Sorting: [
        {
          ColumnName: "Name",
          SortOrder: "asc"
        }
      ]
    };
    return this.http.post<any>('http://localhost:7002/api/MasterLocation/SearchCity', body).pipe(
      switchMap(res => {
        let entities = res?.responseBody?.content?.entities || [];
        // Remove nulls and filter by name if searching
        entities = entities.filter((c: any) => c && c.name);
        if (term) {
          entities = entities.filter((c: any) => c.name.toLowerCase().includes(term.toLowerCase()));
        }
        return of(entities);
      })
    );
  }



  onDistrictSearch(event: any) {
    const term = event.term || '';
    this.districtInput$.next(term);
  }
  onCitySearch(event: any) {
    const term = event.term || '';
    this.cityInput$.next(term);
  }

  // Load cities for city dropdown when focused, using selected province and district
  onCityFocus() {
    const province = this.propertyForm.get('stateOrProvince')?.value;
    const district = this.propertyForm.get('district')?.value;
    if (province && district) {
      this.cityLoading = true;
      this.fetchCities(province, district, '').subscribe(cities => {
        this.cityList = cities;
        this.cityLoading = false;
      });
    }
  }
}
