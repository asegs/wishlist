function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  baseUrl: required('BASE_URL').replace(/\/$/, ''),
  databasePath: process.env.DATABASE_PATH ?? './data/wishlist.db',
  auth0: {
    secret: required('AUTH0_SECRET'),
    clientId: required('AUTH0_CLIENT_ID'),
    clientSecret: required('AUTH0_CLIENT_SECRET'),
    issuerBaseUrl: required('AUTH0_ISSUER_BASE_URL'),
  },
  lookup: {
    zenrowsApiKey: process.env.ZENROWS_API_KEY || undefined,
    zenrowsProxyCountry: process.env.ZENROWS_PROXY_COUNTRY || undefined, // e.g. "us": prices as seen there
    zyteApiKey: process.env.ZYTE_API_KEY || undefined,
  },
  /** Skimlinks publisher ID (e.g. 123456X1234567): shop links on family views earn a commission. */
  skimlinksId: process.env.SKIMLINKS_ID || undefined,
  email: {
    resendApiKey: process.env.RESEND_API_KEY || undefined,
    from: process.env.EMAIL_FROM ?? 'Wishlist <wishlist@example.com>',
  },
};
