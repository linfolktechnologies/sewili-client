import { RentalApplicationFormComponent } from './rental-application-form.component';

/**
 * The renter profile requirement, on both paths.
 *
 * The rule was only ever applied to the invited tenant, so whoever applied
 * first could submit with a ten per cent profile while the person they invited
 * was stopped at forty-nine. These pin the two together.
 *
 * Deliberately not a TestBed: the component's constructor reaches for the
 * router, the API and local storage, and none of that is what is under test.
 * The gate is a pure function of four fields, so the fields are set directly on
 * a bare instance and the method is called.
 */
describe('RentalApplicationFormComponent renter profile gate', () => {
  function gateWith(state: Partial<RentalApplicationFormComponent>): boolean {
    const component = Object.create(RentalApplicationFormComponent.prototype) as any;

    component.isSubmitting = false;
    component.isAttachMode = false;
    component.advertId = 185;
    component.form = { invalid: false };
    component.renterProfileMeetsRequirement = true;

    Object.assign(component, state);

    return component.isSaveApplicationDisabled();
  }

  it('blocks the first applicant when the renter profile is short', () => {
    expect(gateWith({ renterProfileMeetsRequirement: false } as any)).toBe(true);
  });

  it('blocks the invited tenant when the renter profile is short', () => {
    expect(gateWith({ isAttachMode: true, renterProfileMeetsRequirement: false } as any)).toBe(true);
  });

  it('allows the first applicant once the profile meets the requirement', () => {
    expect(gateWith({} as any)).toBe(false);
  });

  it('allows the invited tenant once the profile meets the requirement', () => {
    expect(gateWith({ isAttachMode: true } as any)).toBe(false);
  });

  it('treats both paths identically for the same profile', () => {
    for (const meets of [true, false]) {
      const first = gateWith({ renterProfileMeetsRequirement: meets } as any);
      const invited = gateWith({ isAttachMode: true, renterProfileMeetsRequirement: meets } as any);

      expect(first).toBe(invited);
    }
  });

  it('still blocks on the ordinary form reasons', () => {
    expect(gateWith({ isSubmitting: true } as any)).toBe(true);
    expect(gateWith({ advertId: 0 } as any)).toBe(true);
    expect(gateWith({ form: { invalid: true } } as any)).toBe(true);
  });
});
