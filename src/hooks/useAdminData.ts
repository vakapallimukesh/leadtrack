import { useContext } from 'react';
import { AdminDataContext } from '../context/AdminDataContext';
import type { AdminDataContextValue } from '../context/AdminDataContext';

export function useAdminData(): AdminDataContextValue {
  const context = useContext(AdminDataContext);
  if (!context) {
    throw new Error('useAdminData must be used inside an AdminDataProvider.');
  }
  return context;
}
