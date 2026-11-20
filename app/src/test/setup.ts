import { afterEach } from "vitest";

// Component tests opt into jsdom per file (`// @vitest-environment jsdom`);
// jsdom lacks these browser APIs, so stub them there.
if (typeof window !== "undefined") {
  const { cleanup, configure } = await import("@testing-library/react");
  afterEach(cleanup);
  // Pages are lazy chunks that cold-compile on first use; on a busy machine that
  // can exceed findBy*'s default 1 s
  configure({ asyncUtilTimeout: 5000 });

  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;

  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.scrollTo = () => {};

  // React Router builds a fetch Request per navigation. Under jsdom the
  // AbortSignal is jsdom's but Request is Node's, which rejects it; tests
  // never abort, so drop the signal.
  globalThis.Request = class extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(input, init && { ...init, signal: undefined });
    }
  };
}
