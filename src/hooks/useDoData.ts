import { useContext } from 'react';
import { DoDataContext } from '../context/DoDataContext';
import type { DoDataContextValue } from '../context/DoDataContext';

export function useDoData(): DoDataContextValue {
  const context = useContext(DoDataContext);
  if (!context) {
    throw new Error('useDoData must be used inside a DoDataProvider.');
  }
  return context;
}
