export const BRAND_NAME = 'JD Web Studios';
export interface HealthResponse { status: 'ok'; service: string; time: string }
export const SERVICE_OPTIONS = [
  'Business website', 'Landing page', 'E-commerce website', 'Website redesign',
  'Website maintenance', 'AI chatbot or automation', 'SEO and marketing', 'Custom web application', 'Other',
] as const;
export type ServiceOption = (typeof SERVICE_OPTIONS)[number];
