export type ConsoleAsk = { kind: 'statement'; id: string; mode: 'explain' | 'profile' } | { kind: 'profile-all' };

export type ConsoleRequest = ConsoleAsk & { key: number };
