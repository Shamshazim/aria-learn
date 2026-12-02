import { z } from 'zod';

/** X-02: the version the parent was shown and accepted. A different one is a 409. */
export const acceptDisclosureSchema = z.strictObject({
  version: z.string().trim().min(1).max(40),
});
