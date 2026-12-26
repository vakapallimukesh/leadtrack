import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type {
  AdminDataService,
  AdminStoreSnapshot,
  AgentInput,
  DevelopmentOfficerInput,
  EntityStatus,
  LeadStageInput,
  ProductInput,
  ReassignAgentOwnerResult,
  ServiceResult,
} from '../types/admin';
import { adminDataService } from '../services/adminDataService';
import { useAuth } from '../hooks/useAuth';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  readonly id: string;
  readonly tone: ToastTone;
  readonly title: string;
  readonly description?: string;
}

export interface AdminDataContextValue {
  readonly snapshot: AdminStoreSnapshot;
  readonly isLoading: boolean;
  readonly toasts: readonly ToastMessage[];
  readonly notify: (tone: ToastTone, title: string, description?: string) => void;
  readonly dismissToast: (id: string) => void;
  readonly createDo: (input: DevelopmentOfficerInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly updateDo: (id: string, input: DevelopmentOfficerInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly setDoStatus: (id: string, status: EntityStatus) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly createAgent: (input: AgentInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly updateAgent: (id: string, input: AgentInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly reassignAgentOwner: (
    agentId: string,
    newOwnerId: string,
    reason?: string
  ) => Promise<ReassignAgentOwnerResult>;
  readonly setAgentStatus: (id: string, status: EntityStatus) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly resendInvitation: (userId: string) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly resetUserPassword: (
    userId: string,
    temporaryPassword: string
  ) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly createProduct: (input: ProductInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly updateProduct: (id: string, input: ProductInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly setProductStatus: (id: string, status: EntityStatus) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly createLeadStage: (input: LeadStageInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly updateLeadStage: (id: string, input: LeadStageInput) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly setLeadStageStatus: (id: string, status: EntityStatus) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly moveLeadStage: (id: string, direction: 'up' | 'down') => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly deleteLeadStage: (id: string) => Promise<ServiceResult<AdminStoreSnapshot>>;
  readonly resetSampleData: () => Promise<ServiceResult<AdminStoreSnapshot>>;
}

const EMPTY_SNAPSHOT: AdminStoreSnapshot = {
  developmentOfficers: [],
  agents: [],
  products: [],
  leadStages: [],
  sampleLeads: [],
  activities: [],
  lastResetAt: '',
};

export const AdminDataContext = createContext<AdminDataContextValue | null>(null);

interface AdminDataProviderProps {
  readonly service?: AdminDataService;
  readonly children: ReactNode;
}

export function AdminDataProvider({
  service = adminDataService,
  children,
}: AdminDataProviderProps) {
  const { user, isAuthenticated } = useAuth();
  const [snapshot, setSnapshot] = useState<AdminStoreSnapshot>(EMPTY_SNAPSHOT);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const toast: ToastMessage = { id, tone, title, description };
      setToasts((prev) => [...prev, toast].slice(-4));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    []
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      const data = await service.loadSnapshot();
      if (active) {
        setSnapshot(data);
        setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [service, isAuthenticated, user?.id]);

  const applyResult = useCallback(
    (
      result: ServiceResult<AdminStoreSnapshot>,
      successTitle: string
    ): ServiceResult<AdminStoreSnapshot> => {
      if (result.ok) {
        setSnapshot(result.data);
        if (result.message) {
          notify('success', successTitle, result.message);
        }
      } else {
        notify('error', 'Action could not be completed', result.error);
      }
      return result;
    },
    [notify]
  );

  const value = useMemo<AdminDataContextValue>(
    () => ({
      snapshot,
      isLoading,
      toasts,
      notify,
      dismissToast,
      createDo: async (input) =>
        applyResult(await service.createDo(input), 'Development Officer Added'),
      updateDo: async (id, input) =>
        applyResult(await service.updateDo(id, input), 'Development Officer Updated'),
      setDoStatus: async (id, status) =>
        applyResult(
          await service.setDoStatus(id, status),
          status === 'active' ? 'Development Officer Activated' : 'Development Officer Deactivated'
        ),
      createAgent: async (input) =>
        applyResult(await service.createAgent(input), 'Agent Added'),
      updateAgent: async (id, input) =>
        applyResult(await service.updateAgent(id, input), 'Agent Updated'),
      reassignAgentOwner: async (agentId, newOwnerId, reason) => {
        const res = await service.reassignAgentOwner(agentId, newOwnerId, reason);
        if (res.ok) {
          setSnapshot(res.data);
          notify('success', 'Agent Owner Reassigned', res.message);
        } else {
          notify('error', 'Reassignment blocked', res.error);
        }
        return res;
      },
      setAgentStatus: async (id, status) =>
        applyResult(
          await service.setAgentStatus(id, status),
          status === 'active' ? 'Agent Activated' : 'Agent Deactivated'
        ),
      resendInvitation: async (userId) =>
        applyResult(await service.resendInvitation(userId), 'Invitation Resent'),
      resetUserPassword: async (userId, temporaryPassword) =>
        applyResult(
          await service.resetUserPassword(userId, temporaryPassword),
          'Temporary Password Reset'
        ),
      createProduct: async (input) =>
        applyResult(await service.createProduct(input), 'Product Added'),
      updateProduct: async (id, input) =>
        applyResult(await service.updateProduct(id, input), 'Product Updated'),
      setProductStatus: async (id, status) =>
        applyResult(
          await service.setProductStatus(id, status),
          status === 'active' ? 'Product Activated' : 'Product Deactivated'
        ),
      createLeadStage: async (input) =>
        applyResult(await service.createLeadStage(input), 'Lead Stage Added'),
      updateLeadStage: async (id, input) =>
        applyResult(await service.updateLeadStage(id, input), 'Lead Stage Updated'),
      setLeadStageStatus: async (id, status) =>
        applyResult(
          await service.setLeadStageStatus(id, status),
          status === 'active' ? 'Lead Stage Activated' : 'Lead Stage Deactivated'
        ),
      moveLeadStage: async (id, direction) =>
        applyResult(await service.moveLeadStage(id, direction), 'Stage Order Updated'),
      deleteLeadStage: async (id) =>
        applyResult(await service.deleteLeadStage(id), 'Lead Stage Deleted'),
      resetSampleData: async () =>
        applyResult(await service.resetSampleData(), 'Data Refreshed'),
    }),
    [snapshot, isLoading, toasts, notify, dismissToast, applyResult, service]
  );

  return (
    <AdminDataContext.Provider value={value}>
      {children}
    </AdminDataContext.Provider>
  );
}
