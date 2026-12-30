// Identity derived only from a verified Keycloak access token.
export interface AuthenticatedUser {
  sub: string;
  username?: string;
  email?: string;
  roles: string[];
}
