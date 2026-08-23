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

  // The regression this guards: an unticked box used to go out as
  // "isAirConditioned: false", which the API reads as "must not have air
  // conditioning" - so every air conditioned property vanished from every
  // search, including one searched for by its own title.
  it('sends an amenity filter only when it is actually being asked for', () => {
    const apply = () => (component as any).applyListingModeToFilters();

    apply();
    expect(component.filters.IsAirConditioned).toBeUndefined();
    expect((component.filters as any).isAirConditioned).toBeUndefined();
    expect(component.filters.IsGarage).toBeUndefined();
    expect((component.filters as any).isGarage).toBeUndefined();

    component.filters.IsAirConditioned = true;
    apply();
    expect(component.filters.IsAirConditioned).toBeTrue();
    expect((component.filters as any).isAirConditioned).toBeTrue();

    component.filters.IsAirConditioned = false;
    apply();
    expect(component.filters.IsAirConditioned).toBeUndefined();
    expect((component.filters as any).isAirConditioned).toBeUndefined();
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
