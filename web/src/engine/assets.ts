export const assetUrl = (path: string): string => new URL(path, `${location.origin}${import.meta.env.BASE_URL}`).href;
