import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FavoritePropertyComponent } from './favorite-property.component';

describe('FavoritePropertyComponent', () => {
  let component: FavoritePropertyComponent;
  let fixture: ComponentFixture<FavoritePropertyComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FavoritePropertyComponent]
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(FavoritePropertyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
