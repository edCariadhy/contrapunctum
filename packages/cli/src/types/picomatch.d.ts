declare module 'picomatch/posix.js' {
  const picomatch: (glob: string, options?: Record<string, unknown>) => (input: string) => boolean;
  export default picomatch;
}
