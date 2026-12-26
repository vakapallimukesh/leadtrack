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
  AgentFollowUp,
  AgentLead,
  AgentMeetingRequest,
  AgentProfile,
  AgentServiceResult,
  AgentSnapshot,
  ChangeLeadStageInput,
  CreateFollowUpInput,
  CreateLeadInput,
  CreateMeetingRequestInput,
  CreateVisitInput,
  CustomerVisit,
  FollowUpStatus,
  UpdateAgentProfileInput,
  UpdateFollowUpInput,
  UpdateLeadInput,
} from '../types/agent';
import { useAuth } from '../hooks/useAuth';
import { agentDataService } from '../services/agentDataService';
import {
  discardQueuedLeadForUser,
  enqueueOfflineLead,
  listQueuedLeadsForUser,
  loadCatalogCache,
  saveCatalogCache,
  subscribeOfflineQueue,
  syncQueuedLeadsForUser,
  updateQueuedLead,
  type OfflineLeadPayload,
  type QueuedOfflineLead,
  type SyncBatchSummary,
} from '../services/offlineLeadQueue';
import { getCurrentIstMonthKey } from '../utils/istDate';

export interface AgentDataContextValue {
  readonly snapshot: AgentSnapshot;
  readonly monthKey: string;
  readonly isLoading: boolean;
  readonly offlineQueue: readonly QueuedOfflineLead[];
  readonly isSyncingOffline: boolean;
  readonly cachedDoId: string | null;
  readonly setMonthKey: (monthKey: string) => void;
  readonly refresh: () => Promise<void>;
  readonly syncOfflineLeads: () => Promise<SyncBatchSummary>;
  readonly queueOfflineLead: (payload: OfflineLeadPayload) => Promise<QueuedOfflineLead>;
  readonly editOfflineLead: (
    clientRequestId: string,
    payload: OfflineLeadPayload
  ) => Promise<void>;
  readonly discardOfflineLead: (clientRequestId: string) => Promise<void>;
  readonly findDuplicateLeadsByMobile: (
    mobileNumber: string,
    excludeLeadId?: string
  ) => readonly AgentLead[];
  readonly createLead: (input: CreateLeadInput) => Promise<AgentServiceResult<AgentLead>>;
  readonly updateLead: (
    leadId: string,
    input: UpdateLeadInput
  ) => Promise<AgentServiceResult<AgentLead>>;
  readonly changeLeadStage: (
    lead: AgentLead,
    input: ChangeLeadStageInput
  ) => Promise<AgentServiceResult<AgentLead>>;
  readonly createFollowUp: (
    input: CreateFollowUpInput
  ) => Promise<AgentServiceResult<AgentFollowUp>>;
  readonly updateFollowUp: (
    followUpId: string,
    input: UpdateFollowUpInput
  ) => Promise<AgentServiceResult<AgentFollowUp>>;
  readonly setFollowUpStatus: (
    followUp: AgentFollowUp,
    status: FollowUpStatus,
    notes?: string
  ) => Promise<AgentServiceResult<AgentFollowUp>>;
  readonly requestMeeting: (
    input: CreateMeetingRequestInput
  ) => Promise<AgentServiceResult<AgentMeetingRequest>>;
  readonly updateProfile: (
    input: UpdateAgentProfileInput
  ) => Promise<AgentServiceResult<AgentProfile>>;
  readonly logVisit: (
    input: CreateVisitInput
  ) => Promise<AgentServiceResult<CustomerVisit>>;
}

export const AgentDataContext = createContext<AgentDataContextValue | undefined>(undefined);

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function createInitialSnapshot(monthKey: string): AgentSnapshot {
  const emptyProgress = { target: 0, actual: 0, remaining: 0, achievementPct: 0 };
  return {
    monthKey,
    isConfigured: true,
    error: null,
    warnings: [],
    profile: null,
    products: [],
    stages: [],
    leadSources: [],
    leads: [],
    visits: [],
    stageHistory: [],
    followUps: [],
    meetings: [],
    targets: [],
    activities: [],
    metrics: {
      totalLeads: 0,
      newLeads: 0,
      leadsInProgress: 0,
      meetingsScheduled: 0,
      proposalsSubmitted: 0,
      policiesIssued: 0,
      lostLeads: 0,
      monthlyPremium: 0,
      totalPremiumAllTime: 0,
      leadsContacted: 0,
      meetingsCompleted: 0,
      todayFollowUpsCount: 0,
      overdueFollowUpsCount: 0,
      staleLeadsCount: 0,
      visitsThisMonth: 0,
    },
    performance: {
      target: null,
      leads: emptyProgress,
      meetings: emptyProgress,
      policies: emptyProgress,
      premium: emptyProgress,
    },
    loadedAt: new Date().toISOString(),
  };
}

export function AgentDataProvider({ children }: { readonly children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [monthKey, setMonthKey] = useState<string>(() => getCurrentIstMonthKey());
  const [snapshot, setSnapshot] = useState<AgentSnapshot>(() =>
    createInitialSnapshot(getCurrentIstMonthKey())
  );
  const [isLoading, setIsLoading] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<readonly QueuedOfflineLead[]>([]);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [cachedDoId, setCachedDoId] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const isAgent = isAuthenticated && user?.role === 'agent';
  const agentId = isAgent && user ? user.id : null;
  const doId = snapshot.profile?.assignedDoId ?? cachedDoId ?? '';

  const refreshQueue = useCallback(async (uid: string | null) => {
    if (!uid) {
      setOfflineQueue([]);
      return;
    }
    const items = await listQueuedLeadsForUser(uid);
    setOfflineQueue(items);
  }, []);

  const refresh = useCallback(async () => {
    if (!agentId) return;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setIsLoading(true);
    try {
      const next = await agentDataService.loadSnapshot(agentId, monthKey);
      if (requestSeqRef.current !== seq) return;

      const hasOnlineCatalog =
        !next.error &&
        (next.stages.length > 0 || next.products.length > 0 || next.leadSources.length > 0);

      if (hasOnlineCatalog) {
        setSnapshot(next);
        setCachedDoId(next.profile?.assignedDoId ?? null);
        void saveCatalogCache({
          ownerUserId: agentId,
          assignedDoId: next.profile?.assignedDoId ?? null,
          stages: next.stages,
          products: next.products,
          leadSources: next.leadSources,
        });
      } else {
        // Offline or network failure: load ONLY this user's cached reference catalog (ZERO leads!)
        const cached = await loadCatalogCache(agentId);
        if (cached) {
          setCachedDoId(cached.assignedDoId);
          setSnapshot({
            ...next,
            stages: next.stages.length > 0 ? next.stages : cached.stages,
            products: next.products.length > 0 ? next.products : cached.products,
            leadSources: next.leadSources.length > 0 ? next.leadSources : cached.leadSources,
          });
        } else {
          setSnapshot(next);
        }
      }
    } finally {
      if (requestSeqRef.current === seq) {
        setIsLoading(false);
      }
    }
  }, [agentId, monthKey]);

  const syncOfflineLeads = useCallback(async (): Promise<SyncBatchSummary> => {
    if (!agentId) {
      return {
        synced: 0,
        alreadySynced: 0,
        duplicateBlocked: 0,
        keptForRetry: 0,
        message: 'Not signed in as an agent.',
      };
    }
    setIsSyncingOffline(true);
    try {
      const summary = await syncQueuedLeadsForUser(agentId);
      await refreshQueue(agentId);
      if (summary.synced > 0 || summary.alreadySynced > 0) {
        await refresh();
      }
      return summary;
    } finally {
      setIsSyncingOffline(false);
    }
  }, [agentId, refreshQueue, refresh]);

  const queueOfflineLead = useCallback(
    async (payload: OfflineLeadPayload): Promise<QueuedOfflineLead> => {
      if (!agentId) {
        throw new Error('Not signed in as an agent.');
      }
      const item = await enqueueOfflineLead(agentId, doId, payload);
      await refreshQueue(agentId);
      return item;
    },
    [agentId, doId, refreshQueue]
  );

  const editOfflineLead = useCallback(
    async (clientRequestId: string, payload: OfflineLeadPayload) => {
      if (!agentId) return;
      await updateQueuedLead(agentId, clientRequestId, {
        payload,
        status: 'pending',
        errorMessage: 'Updated — ready to retry sync.',
      });
      await refreshQueue(agentId);
    },
    [agentId, refreshQueue]
  );

  const discardOfflineLead = useCallback(
    async (clientRequestId: string) => {
      if (!agentId) return;
      await discardQueuedLeadForUser(agentId, clientRequestId);
      await refreshQueue(agentId);
    },
    [agentId, refreshQueue]
  );

  useEffect(() => {
    if (!agentId) {
      requestSeqRef.current += 1;
      setSnapshot(createInitialSnapshot(monthKey));
      setOfflineQueue([]);
      setCachedDoId(null);
      setIsLoading(false);
      return;
    }
    void refreshQueue(agentId);
    void refresh();
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void syncOfflineLeads();
    }
  }, [agentId, monthKey, refresh, refreshQueue, syncOfflineLeads]);

  useEffect(() => {
    if (!agentId) return;
    const unsub = subscribeOfflineQueue(() => {
      void refreshQueue(agentId);
    });
    const onOnline = () => {
      void syncOfflineLeads();
    };
    window.addEventListener('online', onOnline);
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
    };
  }, [agentId, refreshQueue, syncOfflineLeads]);

  const findDuplicateLeadsByMobile = useCallback(
    (mobileNumber: string, excludeLeadId?: string): readonly AgentLead[] => {
      const targetDigits = digitsOnly(mobileNumber);
      if (targetDigits.length < 10) return [];
      const tail10 = targetDigits.slice(-10);
      return snapshot.leads.filter((lead) => {
        if (excludeLeadId && lead.id === excludeLeadId) return false;
        const leadDigits = digitsOnly(lead.mobileNumber);
        if (leadDigits.length < 10) return false;
        return leadDigits.slice(-10) === tail10;
      });
    },
    [snapshot.leads]
  );

  const createLead = useCallback(
    async (input: CreateLeadInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.createLead(agentId, doId, snapshot.stages, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, snapshot.stages, refresh]
  );

  const updateLead = useCallback(
    async (leadId: string, input: UpdateLeadInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.updateLead(agentId, doId, leadId, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, refresh]
  );

  const changeLeadStage = useCallback(
    async (lead: AgentLead, input: ChangeLeadStageInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.changeLeadStage(
        agentId,
        doId,
        lead,
        snapshot.stages,
        input
      );
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, snapshot.stages, refresh]
  );

  const createFollowUp = useCallback(
    async (input: CreateFollowUpInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.createFollowUp(agentId, doId, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, refresh]
  );

  const updateFollowUp = useCallback(
    async (followUpId: string, input: UpdateFollowUpInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.updateFollowUp(agentId, followUpId, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, refresh]
  );

  const setFollowUpStatus = useCallback(
    async (followUp: AgentFollowUp, status: FollowUpStatus, notes?: string) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.setFollowUpStatus(
        agentId,
        doId,
        followUp,
        status,
        notes
      );
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, refresh]
  );

  const requestMeeting = useCallback(
    async (input: CreateMeetingRequestInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.requestMeeting(agentId, doId, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, refresh]
  );

  const updateProfile = useCallback(
    async (input: UpdateAgentProfileInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.updateProfile(agentId, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, refresh]
  );

  const logVisit = useCallback(
    async (input: CreateVisitInput) => {
      if (!agentId) return { ok: false as const, error: 'Not signed in as an agent.' };
      const res = await agentDataService.logVisit(agentId, doId, input);
      if (res.ok) await refresh();
      return res;
    },
    [agentId, doId, refresh]
  );

  const value = useMemo<AgentDataContextValue>(
    () => ({
      snapshot,
      monthKey,
      isLoading,
      offlineQueue,
      isSyncingOffline,
      cachedDoId,
      setMonthKey,
      refresh,
      syncOfflineLeads,
      queueOfflineLead,
      editOfflineLead,
      discardOfflineLead,
      findDuplicateLeadsByMobile,
      createLead,
      updateLead,
      changeLeadStage,
      createFollowUp,
      updateFollowUp,
      setFollowUpStatus,
      requestMeeting,
      updateProfile,
      logVisit,
    }),
    [
      snapshot,
      monthKey,
      isLoading,
      offlineQueue,
      isSyncingOffline,
      cachedDoId,
      refresh,
      syncOfflineLeads,
      queueOfflineLead,
      editOfflineLead,
      discardOfflineLead,
      findDuplicateLeadsByMobile,
      createLead,
      updateLead,
      changeLeadStage,
      createFollowUp,
      updateFollowUp,
      setFollowUpStatus,
      requestMeeting,
      updateProfile,
      logVisit,
    ]
  );

  return (
    <AgentDataContext.Provider value={value}>
      {children}
    </AgentDataContext.Provider>
  );
}
