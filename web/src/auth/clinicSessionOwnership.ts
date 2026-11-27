import { createContext, useCallback, useLayoutEffect, useRef } from "react";

export const ClinicSessionOwnership = createContext<() => boolean>(() => true);

export function useMountedOwnership(): () => boolean {
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useCallback(() => mounted.current, []);
}
