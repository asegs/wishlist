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
  email: {
    resendApiKey: process.env.RESEND_API_KEY || undefined,
    from: process.env.EMAIL_FROM ?? 'Wishlist <wishlist@example.com>',
  },
};
