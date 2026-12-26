import { useContext } from 'react';
import { AgentDataContext } from '../context/AgentDataContext';
import type { AgentDataContextValue } from '../context/AgentDataContext';

export function useAgentData(): AgentDataContextValue {
  const context = useContext(AgentDataContext);
  if (!context) {
    throw new Error('useAgentData must be used inside an AgentDataProvider.');
  }
  return context;
}
