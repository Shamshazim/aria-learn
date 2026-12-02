import { createHash } from 'node:crypto';

import type { AiConfig } from '@/ai/provider';
import type { AppConfig } from '@/config';
import { PARENT_DISCLOSURE, type ParentDisclosureEntry } from '@/privacy/disclosure/categories';

/**
 * The cloud disclosure a parent accepts before any child exists (X-02, `master-plan.md` §12.1).
 *
 * Built from this deployment's actual configuration — the AI endpoints it routes to, the voice
 * processors, sign-in and payment — not from a list someone has to remember to update. Its
 * version is a fingerprint of the result, so a new vendor or a changed sentence is a new
 * version and every parent is asked again; nobody has to remember to bump it either.
 */
export type DisclosedVendor = Readonly<{
  name: string;
  /** What the vendor does for Aria, in a parent's words. */
  role: string;
  /** What it receives, in a parent's words. */
  receives: string;
  /** Whose information: the child's learning, or only the grown-up's. */
  about: 'child' | 'parent';
}>;

export type CloudDisclosure = Readonly<{
  version: string;
  vendors: readonly DisclosedVendor[];
  /** What reaches the AI vendors about a child, category by category (P0-23). */
  childData: readonly ParentDisclosureEntry[];
}>;

const AI_VENDORS: Readonly<Record<string, string>> = {
  'api.anthropic.com': 'Anthropic',
  'api.openai.com': 'OpenAI',
  'api.groq.com': 'Groq',
};

const VOICE_VENDORS: Readonly<Record<string, string>> = {
  assemblyai: 'AssemblyAI',
  deepgram: 'Deepgram',
  elevenlabs: 'ElevenLabs',
  cartesia: 'Cartesia',
  fishaudio: 'Fish Audio',
};

export function buildCloudDisclosure(
  input: Readonly<{ ai: AiConfig; app: AppConfig }>,
): CloudDisclosure {
  const vendors = [
    ...aiVendors(input.ai),
    ...voiceVendors(input.app),
    ...accountVendors(input.app),
  ];
  const childData = Object.values(PARENT_DISCLOSURE);
  return { version: fingerprint({ vendors, childData }), vendors, childData };
}

function aiVendors(ai: AiConfig): readonly DisclosedVendor[] {
  const routed = Object.values(ai.app.ai.routing).flatMap((route) =>
    route.fallback === undefined ? [route.endpoint] : [route.endpoint, route.fallback],
  );
  const names = unique(
    routed.map((name) => {
      const host = new URL(ai.app.ai.endpoints[name]?.['base-url'] ?? 'https://unknown').hostname;
      return AI_VENDORS[host] ?? host;
    }),
  );
  return names.map((name) => ({
    name,
    role: 'Writes what Aria says and checks your child’s answers.',
    receives:
      'The learning details listed below. Never your child’s surname, address, school or contact details.',
    about: 'child',
  }));
}

function voiceVendors(app: AppConfig): readonly DisclosedVendor[] {
  const voice = app.voice;
  if (voice === undefined) return [];
  return [
    {
      name: 'LiveKit',
      role: 'Carries the voice conversation between this device and Aria.',
      receives: 'Your child’s voice while they talk to Aria, only when you have turned voice on.',
      about: 'child',
    },
    {
      name: vendorOf(voice.sttModel),
      role: 'Turns what your child says into text, so Aria can follow it.',
      receives: 'Your child’s voice while they talk to Aria, only when you have turned voice on.',
      about: 'child',
    },
    {
      name: vendorOf(voice.ttsModel),
      role: 'Turns Aria’s words into speech.',
      receives: 'Only what Aria says. Nothing your child says or writes.',
      about: 'child',
    },
  ];
}

function accountVendors(app: AppConfig): readonly DisclosedVendor[] {
  return [
    ...(app.auth === undefined
      ? []
      : [
          {
            name: 'Supabase',
            role: 'Signs you in.',
            receives: 'Your email address. Nothing about your child.',
            about: 'parent' as const,
          },
        ]),
    ...(app.billing.stripe === undefined
      ? []
      : [
          {
            name: 'Stripe',
            role: 'Takes payment for your plan.',
            receives:
              'Your payment details and email, entered on Stripe’s own page. Nothing about your child.',
            about: 'parent' as const,
          },
        ]),
  ];
}

/** `assemblyai/universal-3-5-pro` → AssemblyAI. */
function vendorOf(model: string): string {
  const prefix = model.split('/')[0] ?? model;
  return VOICE_VENDORS[prefix] ?? prefix;
}

function unique(values: readonly string[]): readonly string[] {
  return [...new Set(values)];
}

function fingerprint(content: unknown): string {
  return `cd-${createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 12)}`;
}
