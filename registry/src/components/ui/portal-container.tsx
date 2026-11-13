'use client';

import * as React from 'react';

const ContainerContext = React.createContext<HTMLElement | null>(null);

/**
 * Where the floating parts inside it (menus, popovers, tooltips, the
 * select's list, dialogs) are put in the document. They go to the end of
 * the body unless told otherwise; an editor whose theme or direction is set
 * on its own root, rather than on the page, passes that root here, so what
 * floats out of it keeps both.
 */
function PortalContainer({
  container,
  children,
}: {
  container: HTMLElement | null;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <ContainerContext.Provider value={container}>
      {children}
    </ContainerContext.Provider>
  );
}

/** The element floating parts are put in, if one was given. */
function usePortalContainer(): HTMLElement | undefined {
  return React.useContext(ContainerContext) ?? undefined;
}

export { PortalContainer, usePortalContainer };
