import { AdvertComponent } from './explore-advert.component';

describe('AdvertComponent area range slider', () => {
  let component: AdvertComponent;

  beforeEach(() => {
    component = new AdvertComponent({} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  });

  it('clamps area values within the 0-50 km range and updates the filter', () => {
    component.onAreaRangeInput(75);
    expect(component.areaRangeValue).toBe(50);
    expect(component.filters.WithinArea).toBeUndefined();

    component.onAreaRangeInput(-4);
    expect(component.areaRangeValue).toBe(0);
    expect(component.filters.WithinArea).toBeUndefined();

    component.onAreaRangeInput(12);
    expect(component.areaRangeValue).toBe(12);
    expect(component.filters.WithinArea).toBe(12);
  });

  it('formats the selected area range label', () => {
    component.areaRangeValue = 0;
    expect(component.getAreaRangeDisplay()).toBe('0 KM');

    component.areaRangeValue = 50;
    expect(component.getAreaRangeDisplay()).toBe('50 KM');
  });

  it('shows the common utility and amenity filters by default, with property-type-specific rules', () => {
    expect(component.showAmenitiesFilter()).toBeTrue();
    expect(component.showResidentialAmenitiesFilter()).toBeTrue();
    expect(component.showUtilityFieldsFilter()).toBeTrue();
    expect(component.showHasGarageFilter()).toBeTrue();
    expect(component.showHasStorageCageFilter()).toBeTrue();

    component.filters.PropertyType = 6;

    expect(component.showAmenitiesFilter()).toBeFalse();
    expect(component.showResidentialAmenitiesFilter()).toBeFalse();
    expect(component.showUtilityFieldsFilter()).toBeTrue();
    expect(component.showHasGarageFilter()).toBeFalse();
    expect(component.showHasStorageCageFilter()).toBeTrue();
  });
});
