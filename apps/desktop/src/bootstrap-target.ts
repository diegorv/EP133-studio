// Type-only module. `bootstrap.ts` must name no page globals (a repo check greps it), so the
// structural subset of the page it reads lives here.

export interface PageNavigator {
  userAgent: string;
  locks?: unknown;
  requestMIDIAccess?: unknown;
}

/** The structural subset of `Window` `bootstrap` reads; tests pass plain objects. */
export interface BootstrapTarget {
  top: unknown;
  isSecureContext: boolean;
  navigator: PageNavigator;
}
