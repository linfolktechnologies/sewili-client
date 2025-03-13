export interface PropertySearchRequest {
    city: string;
    withinArea: string;
    title: string;
    propertyType: PropertyType;
    noOfRooms?: number;
    roomsNoOrMore?: boolean;
    noOfStories?: number;
    storiesNoOrMore?: boolean;
    isAirConditioned?: boolean;
    isGarage?: boolean;
    carSpaces?: number;
  }
  

  enum PropertyType{
    House = 1,
    Apartment = 2,
    ApartmentUnit = 3,
    Commercial = 4,
    OfficeComplex = 5,
    Land = 6,
    CommercialLand = 7,
    Villa = 8,
    Bunglow = 9,
    Room =10,
    StudioApartment = 11,
  }