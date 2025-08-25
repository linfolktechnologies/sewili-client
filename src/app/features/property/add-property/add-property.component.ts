import { CommonModule } from '@angular/common';
import { Component, ViewChild, ElementRef, HostListener, Pipe, PipeTransform } from '@angular/core';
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
import { Subject, of } from 'rxjs';
import { debounceTime, switchMap, tap, catchError } from 'rxjs/operators';

@Pipe({
  name: 'fileSize',
  standalone: true
})
export class FileSizePipe implements PipeTransform {
  transform(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

@Component({
  selector: 'app-add-property',
  standalone: true,
  imports: [CommonModule, NavbarComponent, NgSelectModule, FooterComponent, CommonModule, ReactiveFormsModule, FileSizePipe],
  templateUrl: './add-property.component.html',
  styleUrl: './add-property.component.scss',
})
export class AddPropertyComponent {
  propertyForm!: FormGroup;
  propertyFormControls: any;
  submitted!: boolean;
  @ViewChild('fileInput', { static: false }) fileInput!: ElementRef<HTMLInputElement>;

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
  imagesBase64: Array<{ file: string, id: number, description?: string, title?: string, preview?: string, originalFile?: File }> = [];
  addAddressManually: boolean = false;
  selectedAddress: any = null;
  isDragOver = false;
  private imageIdCounter: number = 1; // Start with positive numbers
  private resourceIdCounter: number = 1; // Counter for ResourceId strings

  constructor(
    private fb: FormBuilder,
    private propertyService: PropertyService,
    private toastr: ToastrService,
    private http: HttpClient
  ) {}

  ngOnInit(): void {
    this.propertyForm = this.fb.group({
      title: ['', Validators.required],
      description: ['', Validators.required],
      unitNo: [''],
      street: [''],
      city: [''],
      stateOrProvince: [''],
      postalCode: [''],
      lat: ['51.3896'],
      long: ['0.4527'],
      maximumValue: ['', [Validators.required, Validators.min(0)]],
      minimumValue: ['', [Validators.required, Validators.min(0)]],
      propertyType: [1, Validators.required],
      district: [''],
      addAddressManually: [false],
      searchAddress: [''],
      phone: ['', Validators.required],
      
      // Amenities
      bathRooms: [''],
      ac: [false],
      heater: [false],
      solar: [false],
      heatedWater: [false],
      dishwasher: [false],
      acType: [''],
      acInstallationType: [''],
      petsAllowed: [false],
      flooringType: ['']
    });
    this.propertyFormControls = this.propertyForm.controls;

    // Watch for addAddressManually changes
    this.propertyForm.get('addAddressManually')?.valueChanges.subscribe(value => {
      this.addAddressManually = value;
      if (value) {
        // Clear search address when switching to manual
        this.propertyForm.get('searchAddress')?.setValue('');
        this.selectedAddress = null;
        // Add validators for manual address fields
        this.propertyForm.get('unitNo')?.setValidators([Validators.required]);
        this.propertyForm.get('street')?.setValidators([Validators.required]);
        this.propertyForm.get('city')?.setValidators([Validators.required]);
        this.propertyForm.get('stateOrProvince')?.setValidators([Validators.required]);
        this.propertyForm.get('postalCode')?.setValidators([Validators.required]);
      } else {
        // Clear manual address fields when switching to search
        this.propertyForm.get('unitNo')?.setValue('');
        this.propertyForm.get('street')?.setValue('');
        this.propertyForm.get('city')?.setValue('');
        this.propertyForm.get('stateOrProvince')?.setValue('');
        this.propertyForm.get('postalCode')?.setValue('');
        this.propertyForm.get('lat')?.setValue('51.3896');
        this.propertyForm.get('long')?.setValue('0.4527');
        // Remove validators for manual address fields
        this.propertyForm.get('unitNo')?.clearValidators();
        this.propertyForm.get('street')?.clearValidators();
        this.propertyForm.get('city')?.clearValidators();
        this.propertyForm.get('stateOrProvince')?.clearValidators();
        this.propertyForm.get('postalCode')?.clearValidators();
      }
      // Update validity
      this.propertyForm.get('unitNo')?.updateValueAndValidity();
      this.propertyForm.get('street')?.updateValueAndValidity();
      this.propertyForm.get('city')?.updateValueAndValidity();
      this.propertyForm.get('stateOrProvince')?.updateValueAndValidity();
      this.propertyForm.get('postalCode')?.updateValueAndValidity();
    });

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
      this.addressResults = results.map((addr: any) => ({
        ...addr,
        fullAddress: `${addr.unit} ${addr.street}, ${addr.city}, ${addr.stateOrProvince} ${addr.postalCode}`
      }));
    });
  }

  // Drag and Drop Event Handlers
  @HostListener('dragover', ['$event'])
  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
    
    const files = event.dataTransfer?.files;
    if (files) {
      this.processFiles(Array.from(files));
    }
  }

  onFileInputChange(event: any): void {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    
    this.processFiles(Array.from(files));
    
    // Clear the input
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }

  private processFiles(files: File[]): void {
    // Check if we're already at the limit
    if (this.imagesBase64.length + files.length > 5) {
      this.toastr.error('You can only upload up to 5 images.');
      return;
    }

    // Process each file
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Check file size (200MB = 200 * 1024 * 1024 bytes)
      if (file.size > 200 * 1024 * 1024) {
        this.toastr.error(`File ${file.name} is too large. Maximum size is 200MB.`);
        continue;
      }

      // Check if it's an image
      if (!file.type.startsWith('image/')) {
        this.toastr.error(`File ${file.name} is not an image.`);
        continue;
      }

      this.convertFileToBase64(file);
    }
  }

  private convertFileToBase64(file: File): void {
    const reader = new FileReader();
    reader.onload = (e: any) => {
      const result = e.target.result as string;
      // Remove the data URL prefix (e.g., "data:image/jpeg;base64,")
      const base64String = result.split(',')[1];
      
      // Create preview URL for the image
      const previewUrl = URL.createObjectURL(file);
      
      this.imagesBase64.push({
        id: this.imageIdCounter++, // Use positive numbers for IDs
        file: base64String,
        description: '',
        title: '',
        preview: previewUrl,
        originalFile: file
      });
      
      this.resourceIdCounter++; // Increment ResourceId counter
      
      console.log('File converted to base64 and added:', file.name);
      console.log('Current imagesBase64 array length:', this.imagesBase64.length);
    };
    reader.onerror = (error) => {
      console.error('Error converting file to base64:', error);
      this.toastr.error(`Error processing file ${file.name}.`);
    };
    reader.readAsDataURL(file);
  }

  removeImage(index: number): void {
    // Revoke the object URL to free memory
    if (this.imagesBase64[index].preview) {
      URL.revokeObjectURL(this.imagesBase64[index].preview!);
    }
    this.imagesBase64.splice(index, 1);
    console.log('Image removed. Current count:', this.imagesBase64.length);
  }

  onImageError(event: Event): void {
    const target = event.target as HTMLImageElement;
    if (target) {
      target.style.display = 'none';
    }
  }

  onSubmit(): void {
    this.submitted = true;
    
    // Check if form is valid
    if (this.propertyForm.invalid) {
      this.toastr.error('Please fill all required fields correctly.');
      return;
    }

    // Check if address is provided (either manual or search)
    if (!this.addAddressManually && !this.selectedAddress) {
      this.toastr.error('Please select an address from the search results.');
      return;
    }

    // Check if images are uploaded
    if (this.imagesBase64.length === 0) {
      this.toastr.error('Please upload at least one image.');
      return;
    }

    const formData = this.propertyForm.value;
    let requestData: any = {
      title: formData.title,
      description: formData.description,
      lat: formData.lat,
      long: formData.long,
      unitNo: formData.unitNo,
      street: formData.street,
      city: formData.city,
      phone: formData.phone,
      stateOrProvince: formData.stateOrProvince,
      postalCode: formData.postalCode,
      maximumValue: Number(formData.maximumValue),
      minimumValue: Number(formData.minimumValue),
      propertyType: Number(formData.propertyType),
      // Amenities data with proper data types
      bathRooms: Number(formData.bathRooms),
      ac: Boolean(formData.ac),
      heater: Boolean(formData.heater),
      solar: Boolean(formData.solar),
      heatedWater: Boolean(formData.heatedWater),
      dishwasher: Boolean(formData.dishwasher),
      acType: Number(formData.acType),
      acInstallationType: Number(formData.acInstallationType),
      petsAllowed: Boolean(formData.petsAllowed),
      flooringType: Number(formData.flooringType),
      images: this.imagesBase64.map((img, index) => ({
        id: img.id,
        description: img.description || `Image ${index + 1}`,
        title: img.title || `Image ${index + 1}`,
        file: img.file,
        publicId: '',
        relativeUrl: '',
        FileResourceType: 'ADVERT',
        ResourceId: this.resourceIdCounter.toString() // Use the counter for ResourceId
      }))
    };

    // If using search address, override with selected address data
    if (!this.addAddressManually && this.selectedAddress) {
      requestData.lat = this.selectedAddress.lat;
      requestData.long = this.selectedAddress.long;
      requestData.unitNo = this.selectedAddress.unit;
      requestData.street = this.selectedAddress.street;
      requestData.city = this.selectedAddress.city;
      requestData.stateOrProvince = this.selectedAddress.stateOrProvince;
      requestData.postalCode = this.selectedAddress.postalCode;
      requestData.phone = this.selectedAddress.phone;
    }

    console.log('Request Data:', requestData);

    this.propertyService.addAdvert(requestData).subscribe({
      next: (response: any) => {
        console.log('Property added successfully', response);
        this.toastr.success('Property added successfully!');
        // Clean up preview URLs before resetting
        this.imagesBase64.forEach(img => {
          if (img.preview) {
            URL.revokeObjectURL(img.preview);
          }
        });
        // Reset form after successful submission
        this.propertyForm.reset();
        this.imagesBase64 = [];
        this.selectedAddress = null;
        this.submitted = false;
        this.imageIdCounter = 1; // Reset the image ID counter
        this.resourceIdCounter = 1; // Reset the ResourceId counter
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
    this.provinceInput$.next('');
  }

  onProvinceSearch(event: any) {
    const term = event.term || '';
    this.provinceInput$.next(term);
  }

  fetchProvinces(term: string) {
    return this.http.get<any>('http://localhost:7002/api/MasterLocation/GetProvinces').pipe(
      switchMap(res => {
        const entities = res?.responseBody?.content?.entities || [];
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
    this.selectedAddress = selectedAddress;
    console.log('Selected address:', selectedAddress);
  }

  fetchDistricts(provinceName: string, term: string) {
    if (!provinceName) return of([]);
    return this.http
      .get<any>(`http://localhost:7002/api/MasterLocation/SearchDistricts?provinceName=${encodeURIComponent(provinceName)}`)
      .pipe(
        switchMap(res => {
          let entities = res?.responseBody?.content?.entities || [];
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
