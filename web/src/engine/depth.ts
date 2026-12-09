export const OWNERS_DEPTH = 4;

export const REGIME_DEPTH = { OFAC: 6, UK: 6, EU: 6 };

export const INCOMPLETE_DEPTH = 6;

const regimeBounds = Object.entries(REGIME_DEPTH);
const distinctBounds = new Set(Object.values(REGIME_DEPTH));
const [sharedBound] = distinctBounds.size === 1 ? distinctBounds : [null];

export const regimeHopsPhrase =
  sharedBound != null
    ? `the OFAC, UK and EU tests follow chains of up to ${sharedBound} hops`
    : `the ${regimeBounds.map(([regime, hops]) => `${regime} test follows chains of up to ${hops} hops`).join(', the ')}`;

export const ofacHopsPhrase = `ownership chains of up to ${REGIME_DEPTH.OFAC} hops`;
