import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { say } from "./shell/toast";

/**
 * A component whose code is fetched when it is first shown.
 *
 * React's own `lazy` keeps what it fetched back for up to 300 ms, so that placeholders do
 * not flicker. For a page that is already on the device, that wait was most of the start.
 */
export function later<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  placeholder: ReactNode = null,
): ComponentType<Props> {
  let Loaded: ComponentType<Props> | undefined;
  let loading: Promise<unknown> | undefined;

  return function Later(props: Props) {
    const [, setIsLoaded] = useState(Loaded !== undefined);
    useEffect(() => {
      if (Loaded) return;
      let isGone = false;
      loading ??= load().then(
        (component) => (Loaded = component),
        (error: unknown) => {
          console.error("A part of the app could not be fetched", error);
          loading = undefined;
          say("This part could not be loaded. Check your connection and try again.");
        },
      );
      void loading.then(() => !isGone && setIsLoaded(true));
      return () => {
        isGone = true;
      };
    }, []);
    return Loaded ? <Loaded {...props} /> : placeholder;
  };
}
