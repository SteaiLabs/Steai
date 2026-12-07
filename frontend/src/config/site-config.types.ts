export interface SocialLinks {
  twitter?: string;
  github?: string;
  linkedin?: string;
}

export interface SiteConfig {
  name: string;
  tagline: string;
  description: string;
  url: string;
  author: string;
  locale: string;
  keywords: string[];
  social?: SocialLinks;
  ogImage?: string;
}
