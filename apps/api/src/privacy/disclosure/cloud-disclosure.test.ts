import { describe, expect, it } from 'vitest';

import { aiConfigSchema, type AiConfig } from '@/ai/provider/config.schema';
import { loadConfig, type AppConfig } from '@/config';
import { PARENT_DISCLOSURE } from '@/privacy/disclosure/categories';
import { buildCloudDisclosure } from '@/privacy/disclosure/cloud-disclosure';

/** X-02: the disclosure lists this deployment's actual vendors, and its version follows them. */
function endpoint(baseUrl: string) {
  return {
    api: 'openai' as const,
    'base-url': baseUrl,
    model: 'm',
    'max-tokens': 100,
    'timeout-seconds': 10,
    'cost-per-mtok-in': 1,
    'cost-per-mtok-out': 1,
  };
}

function ai(fallback = 'anthropic'): AiConfig {
  return aiConfigSchema.parse({
    app: {
      ai: {
        routing: {
          TEACH: { endpoint: 'groq', fallback },
          FAST: { endpoint: 'groq-fast', fallback: 'groq' },
        },
        endpoints: {
          groq: endpoint('https://api.groq.com/openai/v1'),
          'groq-fast': endpoint('https://api.groq.com/openai/v1'),
          anthropic: { ...endpoint('https://api.anthropic.com'), api: 'anthropic' },
          openai: endpoint('https://api.openai.com/v1'),
          unused: endpoint('https://api.unused.test'),
        },
      },
    },
  });
}

function app(extra: Readonly<Record<string, string>> = {}): AppConfig {
  return loadConfig(
    {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://aria:aria@localhost:5432/aria_test',
      SUPABASE_URL: 'https://project.supabase.co',
      CHILD_SESSION_SECRET: 'c'.repeat(32),
      ...extra,
    },
    'test',
  );
}

const VOICE = {
  LIVEKIT_URL: 'wss://voice.example.test',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 's'.repeat(16),
  VOICE_WORKER_TOKEN: 'w'.repeat(32),
  STATUS_OPERATOR_TOKEN: 'o'.repeat(32),
};

const STRIPE = {
  STRIPE_SECRET_KEY: 'sk_test_abcdefghij',
  STRIPE_WEBHOOK_SECRET: 'whsec_abcdefghij',
  STRIPE_PRICE_MONTHLY: 'price_month',
  STRIPE_PRICE_YEARLY: 'price_yearly',
  BILLING_RETURN_URL: 'https://parents.aria.test/billing',
};

describe('the cloud disclosure (X-02)', () => {
  it('names each routed AI vendor once, and none that is configured but never routed', () => {
    const names = buildCloudDisclosure({ ai: ai(), app: app() }).vendors.map((v) => v.name);

    expect(names).toEqual(['Groq', 'Anthropic', 'Supabase']);
  });

  it('adds the voice processors when voice is on, and Stripe when payment is', () => {
    const disclosure = buildCloudDisclosure({ ai: ai(), app: app({ ...VOICE, ...STRIPE }) });

    expect(disclosure.vendors.map((vendor) => vendor.name)).toEqual([
      'Groq',
      'Anthropic',
      'LiveKit',
      'AssemblyAI',
      'ElevenLabs',
      'Supabase',
      'Stripe',
    ]);
    // The grown-up's vendors say so, and say they hear nothing about the child.
    const stripe = disclosure.vendors.find((vendor) => vendor.name === 'Stripe');
    expect(stripe).toMatchObject({
      about: 'parent',
      receives: expect.stringContaining('Nothing about your child'),
    });
  });

  it('lists every category of learning detail that reaches an AI vendor', () => {
    const disclosure = buildCloudDisclosure({ ai: ai(), app: app() });

    expect(disclosure.childData).toHaveLength(Object.keys(PARENT_DISCLOSURE).length);
  });

  it('keeps its version for the same deployment, and changes it when a vendor changes', () => {
    const first = buildCloudDisclosure({ ai: ai(), app: app() }).version;

    expect(buildCloudDisclosure({ ai: ai(), app: app() }).version).toBe(first);
    expect(first).toMatch(/^cd-[0-9a-f]{12}$/u);
    expect(buildCloudDisclosure({ ai: ai('openai'), app: app() }).version).not.toBe(first);
    expect(buildCloudDisclosure({ ai: ai(), app: app(STRIPE) }).version).not.toBe(first);
  });
});
