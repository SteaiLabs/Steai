export const providerKeys = {
  services: ["provider", "services", "list"] as const,
  service: (id: string) => ["provider", "services", "detail", id] as const,
  domains: ["provider", "domains"] as const,
  gatewayInfo: ["gateway", "info"] as const
};
