/// <reference types="vite/client" />

declare module 'picomatch/posix.js' {
  const picomatchPosix: (glob: string, options?: Record<string, unknown>) => (input: string) => boolean;
  export default picomatchPosix;
}
