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
import { getCurrentIstMonthKey } from '../utils/istDate';

export interface AgentDataContextValue {
  readonly snapshot: AgentSnapshot;
  readonly monthKey: string;
  readonly isLoading: boolean;
  readonly setMonthKey: (monthKey: string) => void;
  readonly refresh: () => Promise<void>;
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
  const requestSeqRef = useRef(0);

  const isAgent = isAuthenticated && user?.role === 'agent';
  const agentId = isAgent && user ? user.id : null;
  const doId = snapshot.profile?.assignedDoId ?? '';

  const refresh = useCallback(async () => {
    if (!agentId) return;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setIsLoading(true);
    try {
      const next = await agentDataService.loadSnapshot(agentId, monthKey);
      if (requestSeqRef.current !== seq) return;
      setSnapshot(next);
    } finally {
      if (requestSeqRef.current === seq) {
        setIsLoading(false);
      }
    }
  }, [agentId, monthKey]);

  useEffect(() => {
    if (!agentId) {
      requestSeqRef.current += 1;
      setSnapshot(createInitialSnapshot(monthKey));
      setIsLoading(false);
      return;
    }
    void refresh();
  }, [agentId, monthKey, refresh]);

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
      setMonthKey,
      refresh,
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
      refresh,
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
