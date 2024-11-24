import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ExplorePropertyComponent } from './explore-property.component';

describe('ExplorePropertyComponent', () => {
  let component: ExplorePropertyComponent;
  let fixture: ComponentFixture<ExplorePropertyComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExplorePropertyComponent]
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(ExplorePropertyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
