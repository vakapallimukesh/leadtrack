import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type {
  AccountStatus,
  CreateDoAgentInput,
  DoAgent,
  DoDataService,
  DoMeetingRequest,
  DoMonthlyTarget,
  DoServiceResult,
  DoSnapshot,
  UpdateDoAgentInput,
  UpdateMeetingInput,
  UpsertTargetInput,
} from '../types/do';
import { doDataService } from '../services/doDataService';
import { getCurrentIstMonthKey } from '../utils/istDate';
import { useAuth } from '../hooks/useAuth';
import { useAdminData } from '../hooks/useAdminData';

export interface DoDataContextValue {
  readonly snapshot: DoSnapshot;
  readonly monthKey: string;
  readonly isLoading: boolean;
  readonly setMonthKey: (monthKey: string) => void;
  readonly refresh: () => Promise<void>;
  readonly createAgent: (input: CreateDoAgentInput) => Promise<DoServiceResult<DoAgent>>;
  readonly updateAgent: (
    agentId: string,
    input: UpdateDoAgentInput
  ) => Promise<DoServiceResult<DoAgent>>;
  readonly setAgentStatus: (
    agentId: string,
    status: AccountStatus
  ) => Promise<DoServiceResult<DoAgent>>;
  readonly resetAgentPassword: (
    agentId: string,
    temporaryPassword: string
  ) => Promise<DoServiceResult<{ ok: boolean; message?: string }>>;
  readonly upsertTarget: (
    input: UpsertTargetInput,
    existingTargetId?: string
  ) => Promise<DoServiceResult<DoMonthlyTarget>>;
  readonly updateMeeting: (
    meetingId: string,
    input: UpdateMeetingInput
  ) => Promise<DoServiceResult<DoMeetingRequest>>;
}

const EMPTY_SNAPSHOT: DoSnapshot = {
  monthKey: getCurrentIstMonthKey(),
  isConfigured: false,
  error: null,
  agents: [],
  leads: [],
  targets: [],
  meetings: [],
  metrics: {
    totalAgents: 0,
    activeAgents: 0,
    totalLeads: 0,
    policiesIssued: 0,
    monthlyPremium: 0,
    pendingMeetingRequests: 0,
    meetingsHeldThisMonth: 0,
    staleLeadsCount: 0,
  },
  performance: [],
  loadedAt: '',
};

export const DoDataContext = createContext<DoDataContextValue | null>(null);

interface DoDataProviderProps {
  readonly service?: DoDataService;
  readonly children: ReactNode;
}

export function DoDataProvider({
  service = doDataService,
  children,
}: DoDataProviderProps) {
  const { user } = useAuth();
  const { notify } = useAdminData();
  const [monthKey, setMonthKey] = useState<string>(getCurrentIstMonthKey);
  const [snapshot, setSnapshot] = useState<DoSnapshot>(EMPTY_SNAPSHOT);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const requestSeqRef = useRef(0);

  const isDoUser = user?.role === 'development_officer';
  const doId = isDoUser ? user.id : '';

  const refresh = useCallback(async () => {
    if (!doId) return;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setIsLoading(true);
    const data = await service.loadSnapshot(doId, monthKey);
    if (requestSeqRef.current !== seq) return;
    setSnapshot(data);
    setIsLoading(false);
  }, [doId, monthKey, service]);

  useEffect(() => {
    if (!doId) {
      setSnapshot(EMPTY_SNAPSHOT);
      return;
    }
    void refresh();
  }, [doId, refresh]);

  const notifyAndRefresh = useCallback(
    async <T,>(
      result: DoServiceResult<T>,
      successTitle: string
    ): Promise<DoServiceResult<T>> => {
      if (result.ok) {
        notify('success', successTitle, result.message);
        await refresh();
      } else {
        notify('error', 'Operation failed', result.error);
      }
      return result;
    },
    [notify, refresh]
  );

  const value = useMemo<DoDataContextValue>(
    () => ({
      snapshot,
      monthKey,
      isLoading,
      setMonthKey,
      refresh,
      createAgent: async (input) =>
        notifyAndRefresh(await service.createAgent(doId, input), 'Agent Created'),
      updateAgent: async (agentId, input) =>
        notifyAndRefresh(
          await service.updateAgent(doId, agentId, input),
          'Agent Updated'
        ),
      setAgentStatus: async (agentId, status) =>
        notifyAndRefresh(
          await service.setAgentStatus(doId, agentId, status),
          status === 'active' ? 'Agent Activated' : 'Agent Deactivated'
        ),
      resetAgentPassword: async (agentId, temporaryPassword) =>
        notifyAndRefresh(
          await service.resetAgentPassword(agentId, temporaryPassword),
          'Temporary Password Reset'
        ),
      upsertTarget: async (input, existingTargetId) =>
        notifyAndRefresh(
          await service.upsertTarget(doId, input, existingTargetId),
          existingTargetId ? 'Target Updated' : 'Target Created'
        ),
      updateMeeting: async (meetingId, input) =>
        notifyAndRefresh(
          await service.updateMeeting(doId, meetingId, input),
          'Meeting Updated'
        ),
    }),
    [snapshot, monthKey, isLoading, refresh, doId, notifyAndRefresh, service]
  );

  return <DoDataContext.Provider value={value}>{children}</DoDataContext.Provider>;
}
