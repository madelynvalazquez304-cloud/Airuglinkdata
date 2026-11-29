import React, { useCallback, useRef, useState } from 'react';
import { readCache, writeCache } from '../utils/sessionCache';

/**
 * useState that writes through to the browser cache synchronously.
 * Synchronous writes mean a refresh (including inside mobile in-app browsers)
 * never loses the last typed digit or a pending validation request.
 */
export function usePersistentState<T>(
  key: string,
  initialValue: T
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readCache<T>(key) ?? initialValue);
  const valueRef = useRef(value);

  const setValueAndCache = useCallback<React.Dispatch<React.SetStateAction<T>>>(
    (update) => {
      const next =
        typeof update === 'function'
          ? (update as (previous: T) => T)(valueRef.current)
          : update;
      valueRef.current = next;
      writeCache(key, next);
      setValue(next);
    },
    [key]
  );

  return [value, setValueAndCache];
}
