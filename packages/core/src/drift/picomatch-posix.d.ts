declare module 'picomatch/posix.js' {
  type Matcher = (input: string) => boolean;
  function picomatchPosix(
    glob: string | readonly string[],
    options?: {
      readonly dot?: boolean;
      readonly posix?: boolean;
    },
  ): Matcher;
  export default picomatchPosix;
}
