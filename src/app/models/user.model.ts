export interface User {
  id: number;
  firstName: string;
  lastName: string;
  documentId: string;
  modifiedDate: string;
  job: string;
  profileImage: any;
  email: string;
  image: string;
  coverImage: string;
  Articles?: Adverts[];
  isActivated: boolean;
  joinedDate: Date;
  userRoles: any;
  token: any;
  userName: string;
}

export interface Adverts {
  id: number;
  title: string;
}
