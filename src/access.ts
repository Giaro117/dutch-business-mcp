import { type Provider, providers } from './contracts.js';

export interface Access {
  readonly enabled: ReadonlySet<Provider>;
  readonly kvkKey?: string;
}

export function permissions(args: readonly string[], getKey: () => string | undefined): Access {
  if (args.length === 0) return { enabled: new Set() };
  const [option] = args;
  if (args.length !== 1 || !option?.startsWith('--providers=')) throw new Error('Unknown option');
  const enabled = new Set<Provider>();
  for (const part of option.slice('--providers='.length).split(',')) {
    const value = providers.find((provider) => provider === part);
    if (!value || enabled.has(value)) throw new Error('Invalid provider list');
    enabled.add(value);
  }
  if (!enabled.has('kvk')) return { enabled };
  const kvkKey = getKey();
  if (!kvkKey || !/^[\x21-\x7e]{8,200}$/.test(kvkKey)) throw new Error('Missing KVK configuration');
  return { enabled, kvkKey };
}
