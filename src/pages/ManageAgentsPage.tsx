import { useMemo, useState } from 'react';
import type { Agent, EntityStatus } from '../types/admin';
import { useAdminData } from '../hooks/useAdminData';
import { formatShortDate, getInitials } from '../utils/validation';
import { EyeIcon, InboxEmptyIcon, SearchIcon } from '../components/Icons';
import { PasswordSetupBadge } from '../components/PasswordSetupBadge';
import { Modal } from '../components/Modal';
import './AdminShared.css';

interface ManageAgentsPageProps {
  readonly globalSearch?: string;
}

/**
 * Master Admin Agent directory (read-only).
 * Strict hierarchy: only Development Officers can create or manage Agents.
 */
export function ManageAgentsPage({ globalSearch = '' }: ManageAgentsPageProps) {
  const { snapshot, isLoading } = useAdminData();
  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | EntityStatus>('all');
  const [doFilter, setDoFilter] = useState<string>('all');
  const [viewingAgent, setViewingAgent] = useState<Agent | null>(null);

  const doMap = useMemo(() => {
    return new Map(snapshot.developmentOfficers.map((item) => [item.id, item]));
  }, [snapshot.developmentOfficers]);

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
      const assignedDoName = doMap.get(agent.assignedDoId)?.fullName ?? '';
      const matchesStatus = statusFilter === 'all' || agent.status === statusFilter;
      const matchesDo = doFilter === 'all' || agent.assignedDoId === doFilter;
      const matchesSearch =
        !effectiveSearch ||
        agent.fullName.toLowerCase().includes(effectiveSearch) ||
        agent.email.toLowerCase().includes(effectiveSearch) ||
        agent.mobileNumber.toLowerCase().includes(effectiveSearch) ||
        assignedDoName.toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesDo && matchesSearch;
    });
  }, [snapshot.agents, doMap, statusFilter, doFilter, effectiveSearch]);

  const summary = useMemo(() => {
    const total = snapshot.agents.length;
    const active = snapshot.agents.filter((a) => a.status === 'active').length;
    return {
      total,
      active,
      inactive: total - active,
      dosCovered: new Set(snapshot.agents.map((a) => a.assignedDoId)).size,
    };
  }, [snapshot.agents]);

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
            <span className="admin-dev-tag">View Only · Organization Directory</span>
          </div>
          <h2 className="admin-banner__title">Agents Directory</h2>
          <p className="admin-banner__desc">
            View all Agents across the organization and their assigned Development
            Officers. Agent accounts can only be created by Development Officers.
          </p>
        </div>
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
          <span className="admin-mini-stat__label">Inactive Agents</span>
          <span className="admin-mini-stat__value">{summary.inactive}</span>
          <span className="admin-mini-stat__note">Paused accounts</span>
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
              placeholder="Search agent name, email, or DO..."
              aria-label="Search agents"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter agents by assigned DO"
            value={doFilter}
            onChange={(event) => setDoFilter(event.target.value)}
          >
            <option value="all">All Development Officers</option>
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
                    <th>Assigned DO</th>
                    <th>Leads</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAgents.map((agent) => {
                    const assignedDo = doMap.get(agent.assignedDoId);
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
                          {assignedDo ? (
                            <div>
                              <p className="admin-cell-title">{assignedDo.fullName}</p>
                              <p className="admin-cell-sub">{assignedDo.email}</p>
                            </div>
                          ) : (
                            <span className="pill pill--warning">Unassigned</span>
                          )}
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
              <span>Agents are created and managed by their assigned Development Officer.</span>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No agents found</p>
            <p className="empty-state__desc">
              Try adjusting your search or filter selections. New agents are created by
              Development Officers from the DO dashboard.
            </p>
          </div>
        )}
      </div>

      {/* View Details Modal */}
      <Modal
        isOpen={Boolean(viewingAgent)}
        title="Agent Details"
        subtitle="Read-only profile and Development Officer assignment"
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
              <span className="detail-item__label">Assigned DO</span>
              <span className="detail-item__value">
                {doMap.get(viewingAgent.assignedDoId)?.fullName ?? 'Unassigned'}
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
