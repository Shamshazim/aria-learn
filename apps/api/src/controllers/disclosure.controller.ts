import { requireParent } from '@/auth';
import type { CloudDisclosureService } from '@/privacy/disclosure/cloud-disclosure.service';
import { acceptDisclosureSchema } from '@/schemas/disclosure.schema';

import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** X-02: the parent reads the cloud disclosure, and says yes to this version of it. */
export type DisclosureControllers = Readonly<{
  status: RequestHandler;
  accept: RequestHandler;
  /** Before "add a child": the disclosure comes first, and nothing is written without it. */
  gate: RequestHandler;
}>;

export function createDisclosureControllers(deps: {
  disclosures: CloudDisclosureService;
}): DisclosureControllers {
  return {
    status: async (request: Request, response: Response) => {
      const { disclosure, accepted } = await deps.disclosures.statusFor(requireParent(request).id);
      response.status(200).json({ data: { ...disclosure, accepted } });
    },
    accept: async (request: Request, response: Response) => {
      const body = acceptDisclosureSchema.parse(request.validated?.body);
      await deps.disclosures.accept(requireParent(request).id, body.version);
      response.status(200).json({ data: { accepted: true, version: body.version } });
    },
    gate: (request: Request, _response: Response, next: NextFunction) => {
      void deps.disclosures.requireAccepted(requireParent(request).id).then(() => {
        next();
      }, next);
    },
  };
}
