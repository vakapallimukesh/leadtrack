import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  Agent,
  AgentInput,
  EntityStatus,
  ReassignOwnerConflict,
} from '../types/admin';
import { useAdminData } from '../hooks/useAdminData';
import { useAuth } from '../hooks/useAuth';
import { formatShortDate, generateTempPassword, getInitials } from '../utils/validation';
import {
  EyeIcon,
  InboxEmptyIcon,
  PlusIcon,
  SearchIcon,
} from '../components/Icons';
import { PasswordSetupBadge } from '../components/PasswordSetupBadge';
import { Modal } from '../components/Modal';
import './AdminShared.css';

interface ManageAgentsPageProps {
  readonly globalSearch?: string;
}

const INITIAL_FORM: AgentInput = {
  fullName: '',
  email: '',
  mobileNumber: '',
  employeeId: '',
  temporaryPassword: '',
  assignedDoId: '',
  status: 'active',
};

/**
 * Master Admin Agent directory with Add Agent (DO-owned or Master Admin direct)
 * and atomic Owner Reassignment (calls reassign_agent_owner RPC).
 */
export function ManageAgentsPage({ globalSearch = '' }: ManageAgentsPageProps) {
  const { user } = useAuth();
  const { snapshot, isLoading, createAgent, reassignAgentOwner } = useAdminData();
  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | EntityStatus>('all');
  const [doFilter, setDoFilter] = useState<string>('all');
  const [viewingAgent, setViewingAgent] = useState<Agent | null>(null);

  // Add Agent modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [formValues, setFormValues] = useState<AgentInput>(INITIAL_FORM);
  const [confirmTempPassword, setConfirmTempPassword] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Reassign Owner modal
  const [reassignTarget, setReassignTarget] = useState<Agent | null>(null);
  const [newOwnerId, setNewOwnerId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [reassignConflicts, setReassignConflicts] = useState<readonly ReassignOwnerConflict[]>([]);
  const [isReassigning, setIsReassigning] = useState(false);

  const activeDos = useMemo(
    () => snapshot.developmentOfficers.filter((d) => d.status === 'active'),
    [snapshot.developmentOfficers]
  );

  const doMap = useMemo(() => {
    return new Map(snapshot.developmentOfficers.map((item) => [item.id, item]));
  }, [snapshot.developmentOfficers]);

  const getOwnerLabel = (ownerId: string): { title: string; sub: string } => {
    const doItem = doMap.get(ownerId);
    if (doItem) return { title: doItem.fullName, sub: doItem.email };
    if (user && ownerId === user.id) {
      return { title: `${user.name} (Master Admin)`, sub: 'Direct Agent' };
    }
    if (ownerId) return { title: 'Master Admin (Direct)', sub: 'Direct Agent' };
    return { title: 'Unassigned', sub: '' };
  };

  const leadCountByAgent = useMemo(() => {
    const counts = new Map<string, number>();
    snapshot.sampleLeads.forEach((lead) => {
      counts.set(lead.agentId, (counts.get(lead.agentId) ?? 0) + 1);
    });
    return counts;
  }, [snapshot.sampleLeads]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredAgents = useMemo(() => {
    return snapshot.agents.filter((agent) => {
      const ownerLabel = getOwnerLabel(agent.assignedDoId).title;
      const matchesStatus = statusFilter === 'all' || agent.status === statusFilter;
      const matchesDo =
        doFilter === 'all' ||
        (doFilter === '__direct__'
          ? !doMap.has(agent.assignedDoId)
          : agent.assignedDoId === doFilter);
      const matchesSearch =
        !effectiveSearch ||
        agent.fullName.toLowerCase().includes(effectiveSearch) ||
        agent.email.toLowerCase().includes(effectiveSearch) ||
        agent.mobileNumber.toLowerCase().includes(effectiveSearch) ||
        ownerLabel.toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesDo && matchesSearch;
    });
  }, [snapshot.agents, doMap, statusFilter, doFilter, effectiveSearch, user]);

  const summary = useMemo(() => {
    const total = snapshot.agents.length;
    const active = snapshot.agents.filter((a) => a.status === 'active').length;
    const direct = snapshot.agents.filter((a) => !doMap.has(a.assignedDoId)).length;
    return {
      total,
      active,
      direct,
      dosCovered: new Set(
        snapshot.agents.filter((a) => doMap.has(a.assignedDoId)).map((a) => a.assignedDoId)
      ).size,
    };
  }, [snapshot.agents, doMap]);

  const openAddModal = () => {
    setFormValues({
      ...INITIAL_FORM,
      assignedDoId: user?.id ?? '',
    });
    setConfirmTempPassword('');
    setAddError(null);
    setIsAddOpen(true);
  };

  const handleCreateAgent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAddError(null);
    const pw = formValues.temporaryPassword ?? '';
    if (pw.length < 8) {
      setAddError('Temporary password must be at least 8 characters.');
      return;
    }
    if (pw !== confirmTempPassword) {
      setAddError('Temporary passwords do not match.');
      return;
    }
    setIsCreating(true);
    const res = await createAgent(formValues);
    setIsCreating(false);
    if (!res.ok) {
      setAddError(res.error);
      return;
    }
    setIsAddOpen(false);
  };

  const openReassignModal = (agent: Agent) => {
    setReassignTarget(agent);
    setReassignError(null);
    setReassignConflicts([]);
    setReassignReason('');
    const fallbackOwner =
      activeDos.find((d) => d.id !== agent.assignedDoId)?.id ??
      (user && user.id !== agent.assignedDoId ? user.id : '');
    setNewOwnerId(fallbackOwner);
  };

  const handleReassignSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reassignTarget || !newOwnerId) {
      setReassignError('Please select a target owner.');
      return;
    }
    setReassignError(null);
    setReassignConflicts([]);
    setIsReassigning(true);
    const res = await reassignAgentOwner(
      reassignTarget.id,
      newOwnerId,
      reassignReason
    );
    setIsReassigning(false);
    if (!res.ok) {
      setReassignError(res.error);
      if (res.conflicts && res.conflicts.length > 0) {
        setReassignConflicts(res.conflicts);
      }
      return;
    }
    setReassignTarget(null);
  };

  if (isLoading) {
    return (
      <div className="admin-loading" role="status" aria-live="polite">
        <span className="admin-spinner" aria-hidden="true" />
        <span>Loading Agents...</span>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase · Atomic Reassignment</span>
          </div>
          <h2 className="admin-banner__title">Agents Directory</h2>
          <p className="admin-banner__desc">
            Create agents directly under Master Admin or assign them to an active
            Development Officer. Moving an agent transfers their leads, pending
            follow-ups, open DO meetings, and current/future targets in one transaction.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openAddModal}>
          <PlusIcon size={16} />
          Add Agent
        </button>
      </section>

      <div className="admin-metrics-strip">
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Total Agents</span>
          <span className="admin-mini-stat__value">{summary.total}</span>
          <span className="admin-mini-stat__note">All agent profiles</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Active Agents</span>
          <span className="admin-mini-stat__value">{summary.active}</span>
          <span className="admin-mini-stat__note">Currently active</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Direct (Admin)</span>
          <span className="admin-mini-stat__value">{summary.direct}</span>
          <span className="admin-mini-stat__note">Owned by Master Admin</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">DO Units Covered</span>
          <span className="admin-mini-stat__value">{summary.dosCovered}</span>
          <span className="admin-mini-stat__note">With assigned agents</span>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar__filters">
          <div className="admin-search">
            <span className="admin-search__icon" aria-hidden="true">
              <SearchIcon size={16} />
            </span>
            <input
              type="search"
              className="admin-search__input"
              placeholder="Search agent name, email, or owner..."
              aria-label="Search agents"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter agents by assigned owner"
            value={doFilter}
            onChange={(event) => setDoFilter(event.target.value)}
          >
            <option value="all">All Owners</option>
            <option value="__direct__">Master Admin (Direct)</option>
            {snapshot.developmentOfficers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName}
                {item.status === 'inactive' ? ' (Inactive)' : ''}
              </option>
            ))}
          </select>

          <select
            className="admin-select"
            aria-label="Filter agents by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'all' | EntityStatus)
            }
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        {(search || statusFilter !== 'all' || doFilter !== 'all') && (
          <button
            type="button"
            className="btn-secondary btn-secondary--sm"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setDoFilter('all');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      <div className="admin-table-card">
        {filteredAgents.length > 0 ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Mobile Number</th>
                    <th>Owner (DO / Admin)</th>
                    <th>Leads</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAgents.map((agent) => {
                    const owner = getOwnerLabel(agent.assignedDoId);
                    const leadCount = leadCountByAgent.get(agent.id) ?? 0;
                    return (
                      <tr key={agent.id}>
                        <td>
                          <div className="admin-cell-primary">
                            <span className="admin-avatar" aria-hidden="true">
                              {getInitials(agent.fullName)}
                            </span>
                            <div>
                              <p className="admin-cell-title">{agent.fullName}</p>
                              <p className="admin-cell-sub">{agent.email}</p>
                            </div>
                          </div>
                        </td>
                        <td>{agent.mobileNumber}</td>
                        <td>
                          <div>
                            <p className="admin-cell-title">{owner.title}</p>
                            {owner.sub && <p className="admin-cell-sub">{owner.sub}</p>}
                          </div>
                        </td>
                        <td>
                          <span className="pill pill--count">
                            {leadCount} lead{leadCount === 1 ? '' : 's'}
                          </span>
                        </td>
                        <td>
                          <span className={`pill pill--${agent.status}`}>
                            <span className="pill__dot" aria-hidden="true" />
                            {agent.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div className="admin-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => setViewingAgent(agent)}
                              aria-label={`View details for ${agent.fullName}`}
                            >
                              <EyeIcon size={14} />
                              View
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openReassignModal(agent)}
                              aria-label={`Move ${agent.fullName} to another owner`}
                            >
                              Move Owner
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="admin-table-footer">
              <span>
                Showing {filteredAgents.length} of {snapshot.agents.length} agents
              </span>
              <span>Move all agents off a DO before deactivating that DO.</span>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No agents found</p>
            <p className="empty-state__desc">
              Try adjusting your search or filters, or click Add Agent to create one.
            </p>
          </div>
        )}
      </div>

      {/* Add Agent Modal */}
      <Modal
        isOpen={isAddOpen}
        title="Add Agent"
        subtitle="Create an agent under an active Development Officer or directly under Master Admin."
        onClose={() => !isCreating && setIsAddOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsAddOpen(false)}
              disabled={isCreating}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-add-agent-form"
              className="btn-primary"
              disabled={isCreating}
            >
              {isCreating ? 'Creating...' : 'Create Agent'}
            </button>
          </>
        }
      >
        <form id="admin-add-agent-form" className="admin-form" onSubmit={handleCreateAgent} noValidate>
          {addError && (
            <div className="form-error-banner" role="alert">
              {addError}
            </div>
          )}
          <div className="form-field">
            <label htmlFor="adm-ag-owner" className="form-field__label">
              Assign Owner (DO or Master Admin)<span className="form-field__required">*</span>
            </label>
            <select
              id="adm-ag-owner"
              className="form-field__select"
              value={formValues.assignedDoId}
              onChange={(e) => setFormValues((p) => ({ ...p, assignedDoId: e.target.value }))}
              required
            >
              {user && (
                <option value={user.id}>{user.name} (Master Admin — Direct)</option>
              )}
              {activeDos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} (DO)
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="adm-ag-name" className="form-field__label">
              Full Name<span className="form-field__required">*</span>
            </label>
            <input
              id="adm-ag-name"
              type="text"
              className="form-field__input"
              value={formValues.fullName}
              onChange={(e) => setFormValues((p) => ({ ...p, fullName: e.target.value }))}
              required
            />
          </div>
          <div className="admin-form__grid">
            <div className="form-field">
              <label htmlFor="adm-ag-email" className="form-field__label">
                Email Address<span className="form-field__required">*</span>
              </label>
              <input
                id="adm-ag-email"
                type="email"
                className="form-field__input"
                value={formValues.email}
                onChange={(e) => setFormValues((p) => ({ ...p, email: e.target.value }))}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="adm-ag-mobile" className="form-field__label">
                Mobile Number<span className="form-field__required">*</span>
              </label>
              <input
                id="adm-ag-mobile"
                type="tel"
                className="form-field__input"
                value={formValues.mobileNumber}
                onChange={(e) => setFormValues((p) => ({ ...p, mobileNumber: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="adm-ag-pw" className="form-field__label">
                Temporary Password<span className="form-field__required">*</span>
              </label>
              <button
                type="button"
                className="btn-secondary btn-secondary--sm"
                onClick={() => {
                  const gen = generateTempPassword(12);
                  setFormValues((p) => ({ ...p, temporaryPassword: gen }));
                  setConfirmTempPassword(gen);
                }}
              >
                Generate Password
              </button>
            </div>
            <input
              id="adm-ag-pw"
              type="text"
              className="form-field__input"
              placeholder="Minimum 8 characters"
              value={formValues.temporaryPassword ?? ''}
              onChange={(e) => setFormValues((p) => ({ ...p, temporaryPassword: e.target.value }))}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="adm-ag-pw-confirm" className="form-field__label">
              Confirm Temporary Password<span className="form-field__required">*</span>
            </label>
            <input
              id="adm-ag-pw-confirm"
              type="text"
              className="form-field__input"
              placeholder="Re-enter temporary password"
              value={confirmTempPassword}
              onChange={(e) => setConfirmTempPassword(e.target.value)}
              required
            />
          </div>
        </form>
      </Modal>

      {/* Reassign Owner Modal */}
      <Modal
        isOpen={Boolean(reassignTarget)}
        title="Move Agent to Another Owner"
        subtitle={reassignTarget ? `Agent: ${reassignTarget.fullName} (${reassignTarget.email})` : undefined}
        size="sm"
        onClose={() => !isReassigning && setReassignTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setReassignTarget(null)}
              disabled={isReassigning}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-reassign-owner-form"
              className="btn-primary"
              disabled={isReassigning || !newOwnerId}
            >
              {isReassigning ? 'Moving...' : 'Move Agent'}
            </button>
          </>
        }
      >
        <form id="admin-reassign-owner-form" className="admin-form" onSubmit={handleReassignSubmit} noValidate>
          {reassignError && (
            <div className="form-error-banner" role="alert">
              {reassignError}
            </div>
          )}
          {reassignConflicts.length > 0 && (
            <div className="agent-duplicate-box" role="alert">
              <strong>Conflicting mobile number(s) in target team ({reassignConflicts.length}):</strong>
              <ul className="agent-duplicate-list">
                {reassignConflicts.map((c) => (
                  <li key={c.lead_id}>
                    {c.prospect_name} — {c.normalized_mobile}
                  </li>
                ))}
              </ul>
              <p>Nothing was changed. Resolve these conflicts before moving this agent.</p>
            </div>
          )}
          <div className="form-field">
            <label htmlFor="adm-new-owner" className="form-field__label">
              New Owner<span className="form-field__required">*</span>
            </label>
            <select
              id="adm-new-owner"
              className="form-field__select"
              value={newOwnerId}
              onChange={(e) => setNewOwnerId(e.target.value)}
              required
            >
              <option value="">Select owner</option>
              {user && user.id !== reassignTarget?.assignedDoId && (
                <option value={user.id}>{user.name} (Master Admin — Direct)</option>
              )}
              {activeDos
                .filter((d) => d.id !== reassignTarget?.assignedDoId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} (DO)
                  </option>
                ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="adm-reassign-reason" className="form-field__label">
              Reason (Optional)
            </label>
            <textarea
              id="adm-reassign-reason"
              className="form-field__textarea"
              placeholder="e.g. DO leaving, territory rebalance..."
              value={reassignReason}
              onChange={(e) => setReassignReason(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      {/* View Details Modal */}
      <Modal
        isOpen={Boolean(viewingAgent)}
        title="Agent Details"
        subtitle="Profile and owner assignment"
        onClose={() => setViewingAgent(null)}
        footer={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setViewingAgent(null)}
          >
            Close
          </button>
        }
      >
        {viewingAgent && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-item__label">Full Name</span>
              <span className="detail-item__value">{viewingAgent.fullName}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Status</span>
              <span className="detail-item__value">
                <span className={`pill pill--${viewingAgent.status}`}>
                  <span className="pill__dot" aria-hidden="true" />
                  {viewingAgent.status === 'active' ? 'Active' : 'Inactive'}
                </span>
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Password Setup Status</span>
              <span className="detail-item__value">
                <PasswordSetupBadge mustChangePassword={viewingAgent.mustChangePassword} />
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Email Address</span>
              <span className="detail-item__value">{viewingAgent.email}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Mobile Number</span>
              <span className="detail-item__value">{viewingAgent.mobileNumber}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Owner</span>
              <span className="detail-item__value">
                {getOwnerLabel(viewingAgent.assignedDoId).title}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Leads</span>
              <span className="detail-item__value">
                {leadCountByAgent.get(viewingAgent.id) ?? 0} assigned
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Created</span>
              <span className="detail-item__value">
                {formatShortDate(viewingAgent.createdAt)}
              </span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Last Updated</span>
              <span className="detail-item__value">
                {formatShortDate(viewingAgent.updatedAt)}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
