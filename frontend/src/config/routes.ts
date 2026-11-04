export const routes = {
  home: "/",
  howItWorks: "/#how-it-works",
  signIn: "/sign-in",
  dashboard: {
    me: "/dashboard/me",
    wallet: "/dashboard/wallet",
    services: "/dashboard/services",
    earnings: "/dashboard/earnings",
    newService: "/dashboard/services/new",
    service: (id: string) => `/dashboard/services/${encodeURIComponent(id)}`
  }
} as const;
