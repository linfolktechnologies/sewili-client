import { Component, OnInit, OnDestroy, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';
import { Subject, takeUntil, of } from 'rxjs';
import { debounceTime, switchMap, tap, catchError } from 'rxjs/operators';
import { MasterLocationService } from '../../../shared/services/master-location.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-add-advert',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule, TranslatePipe],
  templateUrl: './add-advert.component.html',
  styleUrl: './add-advert.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AddAdvertComponent implements OnInit, OnDestroy {
  // Location states
  provinceList: any[] = [];
  provinceLoading = false;
  provinceInput$ = new Subject<string>();

  districtList: any[] = [];
  districtLoading = false;
  districtInput$ = new Subject<string>();

  cityList: any[] = [];
  cityLoading = false;
  cityInput$ = new Subject<string>();

  selectedProvince?: string;
  selectedDistrict?: string;
  selectedCity?: string;

  private destroy$ = new Subject<void>();

  constructor(
    private masterLocationService: MasterLocationService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.initLocationStreams();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  initLocationStreams(): void {
    this.provinceInput$
      .pipe(
        takeUntil(this.destroy$),
        debounceTime(300),
        tap(() => { this.provinceLoading = true; this.cdr.markForCheck(); }),
        switchMap((term: string) => this.masterLocationService.getProvinces(term)),
        tap(() => { this.provinceLoading = false; this.cdr.markForCheck(); }),
        catchError(() => {
          this.provinceLoading = false;
          this.cdr.markForCheck();
          return of([]);
        })
      )
      .subscribe((provinces: any[]) => {
        this.provinceList = provinces;
        this.cdr.markForCheck();
      });

    this.districtInput$
      .pipe(
        takeUntil(this.destroy$),
        debounceTime(300),
        tap(() => { this.districtLoading = true; this.cdr.markForCheck(); }),
        switchMap((term: string) => this.masterLocationService.searchDistricts(this.selectedProvince || '', term)),
        tap(() => { this.districtLoading = false; this.cdr.markForCheck(); }),
        catchError(() => {
          this.districtLoading = false;
          this.cdr.markForCheck();
          return of([]);
        })
      )
      .subscribe((districts: any[]) => {
        this.districtList = districts;
        this.cdr.markForCheck();
      });

    this.cityInput$
      .pipe(
        takeUntil(this.destroy$),
        debounceTime(300),
        tap(() => { this.cityLoading = true; this.cdr.markForCheck(); }),
        switchMap((term: string) =>
          this.masterLocationService.searchCities(this.selectedProvince || '', this.selectedDistrict || '', term)
        ),
        tap(() => { this.cityLoading = false; this.cdr.markForCheck(); }),
        catchError(() => {
          this.cityLoading = false;
          this.cdr.markForCheck();
          return of([]);
        })
      )
      .subscribe((cities: any[]) => {
        this.cityList = cities;
        this.cdr.markForCheck();
      });
  }

  // Location Handlers
  onProvinceChange(): void {
    this.selectedDistrict = undefined;
    this.selectedCity = undefined;
    this.districtList = [];
    this.cityList = [];
    if (this.selectedProvince) {
      this.loadDistricts(this.selectedProvince);
    }
  }

  onDistrictChange(): void {
    this.selectedCity = undefined;
    this.cityList = [];
  }

  loadDistricts(provinceName: string): void {
    this.districtLoading = true;
    this.masterLocationService.searchDistricts(provinceName, '').subscribe(districts => {
      this.districtList = districts;
      this.districtLoading = false;
      this.cdr.markForCheck();
    });
  }

  onProvinceSearch(event: any): void {
    const term = event.term || '';
    this.provinceInput$.next(term);
  }

  onProvinceFocus(): void {
    this.provinceInput$.next('');
  }

  onDistrictSearch(event: any): void {
    const term = event.term || '';
    this.districtInput$.next(term);
  }

  onCitySearch(event: any): void {
    const term = event.term || '';
    this.cityInput$.next(term);
  }

  onCityFocus(): void {
    if (this.selectedProvince && this.selectedDistrict) {
      this.cityLoading = true;
      this.masterLocationService.searchCities(this.selectedProvince, this.selectedDistrict, '').subscribe(cities => {
        this.cityList = cities;
        this.cityLoading = false;
        this.cdr.markForCheck();
      });
    }
  }
}
