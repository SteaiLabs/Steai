export const routes = {
  home: "/",
  features: "/#features",
  signIn: "/sign-in",
  dashboard: {
    me: "/dashboard/me",
    users: "/dashboard/users",
    wallet: "/dashboard/wallet",
    services: "/dashboard/services"
  }
} as const;
