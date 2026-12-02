/// <reference types="vite/client" />

declare module '*.cypher?raw' {
  const text: string;
  export default text;
}
