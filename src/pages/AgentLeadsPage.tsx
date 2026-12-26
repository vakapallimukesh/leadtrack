import { useMemo, useState } from 'react';
import {
  LEAD_SOURCES,
  type AgentLead,
  type LeadSource,
} from '../types/agent';
import type { NavSectionId } from '../types/common';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import {
  formatInrCurrency,
  formatIstDate,
  formatIstDateTime,
  formatTime12h,
  getFollowUpBucket,
  isLeadStale,
  istLocalInputToUtcIso,
  utcIsoToIstLocalInput,
} from '../utils/istDate';
import { InboxEmptyIcon, RefreshIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { OfflineSyncQueuePanel } from '../components/OfflineSyncQueuePanel';
import { StageChangeModal } from '../components/StageChangeModal';
import './AdminShared.css';
import './AgentDashboard.css';

interface AgentLeadsPageProps {
  readonly globalSearch: string;
  readonly onNavigate: (section: NavSectionId) => void;
}

type SortKey = 'newest' | 'oldest' | 'name' | 'premium';

export function AgentLeadsPage({ globalSearch, onNavigate }: AgentLeadsPageProps) {
  const { snapshot, isLoading, refresh, updateLead, changeLeadStage, logVisit } = useAgentData();
  const { notify } = useAdminData();

  const [localSearch, setLocalSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [staleOnly, setStaleOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('newest');

  const [visitLead, setVisitLead] = useState<AgentLead | null>(null);
  const [visitAt, setVisitAt] = useState(() => utcIsoToIstLocalInput(new Date().toISOString()));
  const [visitLocation, setVisitLocation] = useState('');
  const [visitSummary, setVisitSummary] = useState('');
  const [visitNextStep, setVisitNextStep] = useState('');
  const [isLoggingVisit, setIsLoggingVisit] = useState(false);

  const [selectedLead, setSelectedLead] = useState<AgentLead | null>(null);
  const [profileTab, setProfileTab] = useState<'details' | 'activity' | 'history' | 'followups'>('details');

  const [editingLead, setEditingLead] = useState<AgentLead | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editOccupation, setEditOccupation] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editProductId, setEditProductId] = useState('');
  const [editSource, setEditSource] = useState<LeadSource>('Other');
  const [editExpectedPremium, setEditExpectedPremium] = useState('0');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPin, setEditPin] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [stageModalLead, setStageModalLead] = useState<AgentLead | null>(null);
  const [isChangingStage, setIsChangingStage] = useState(false);

  const stageById = useMemo(
    () => new Map(snapshot.stages.map((s) => [s.id, s])),
    [snapshot.stages]
  );
  const productById = useMemo(
    () => new Map(snapshot.products.map((p) => [p.id, p])),
    [snapshot.products]
  );

  const query = (localSearch || globalSearch).trim().toLowerCase();

  const sourceOptions = useMemo(() => {
    const active = snapshot.leadSources.filter((s) => s.status === 'active').map((s) => s.name);
    return active.length > 0 ? active : [...LEAD_SOURCES];
  }, [snapshot.leadSources]);

  const visitCountByLead = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of snapshot.visits) m.set(v.leadId, (m.get(v.leadId) ?? 0) + 1);
    return m;
  }, [snapshot.visits]);

  const nextFollowUpByLead = useMemo(() => {
    const m = new Map<string, { date: string; time: string; overdue: boolean }>();
    for (const f of snapshot.followUps) {
      if (f.status !== 'pending') continue;
      const cur = m.get(f.leadId);
      const key = `${f.followUpDate} ${f.followUpTime}`;
      if (!cur || key < `${cur.date} ${cur.time}`) {
        m.set(f.leadId, {
          date: f.followUpDate,
          time: f.followUpTime,
          overdue: getFollowUpBucket(f.followUpDate, f.followUpTime) === 'overdue',
        });
      }
    }
    return m;
  }, [snapshot.followUps]);

  const filteredLeads = useMemo(() => {
    const list = snapshot.leads.filter((lead) => {
      if (stageFilter !== 'all' && lead.stageId !== stageFilter) return false;
      if (sourceFilter !== 'all' && lead.leadSource !== sourceFilter) return false;
      if (staleOnly && !isLeadStale(lead.stageClassification, lead.lastActivityAt)) return false;
      if (!query) return true;
      return (
        lead.prospectName.toLowerCase().includes(query) ||
        lead.mobileNumber.toLowerCase().includes(query) ||
        (lead.email ?? '').toLowerCase().includes(query) ||
        (lead.area ?? '').toLowerCase().includes(query) ||
        (lead.occupation ?? '').toLowerCase().includes(query) ||
        (lead.city ?? '').toLowerCase().includes(query) ||
        (lead.policyNumber ?? '').toLowerCase().includes(query)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (sortBy === 'name') return a.prospectName.localeCompare(b.prospectName);
      if (sortBy === 'premium') {
        const pa = a.premiumAmount > 0 ? a.premiumAmount : a.expectedPremium;
        const pb = b.premiumAmount > 0 ? b.premiumAmount : b.expectedPremium;
        return pb - pa;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return sorted;
  }, [snapshot.leads, stageFilter, sourceFilter, staleOnly, query, sortBy]);

  const openEditModal = (lead: AgentLead) => {
    setEditingLead(lead);
    setEditName(lead.prospectName);
    setEditMobile(lead.mobileNumber);
    setEditEmail(lead.email ?? '');
    setEditOccupation(lead.occupation ?? '');
    setEditArea(lead.area ?? '');
    setEditProductId(lead.productId ?? '');
    setEditSource(lead.leadSource);
    setEditExpectedPremium(String(lead.expectedPremium));
    setEditCity(lead.city ?? '');
    setEditState(lead.state ?? '');
    setEditAddress(lead.address ?? '');
    setEditPin(lead.pinCode ?? '');
    setEditDob(lead.dateOfBirth ?? '');
    setEditNotes(lead.notes ?? '');
  };

  const handleSaveEdit = async () => {
    if (!editingLead) return;
    setIsSavingEdit(true);
    try {
      const res = await updateLead(editingLead.id, {
        prospectName: editName,
        mobileNumber: editMobile,
        email: editEmail,
        occupation: editOccupation,
        area: editArea,
        productId: editProductId,
        leadSource: editSource,
        expectedPremium: Number(editExpectedPremium) || 0,
        city: editCity,
        state: editState,
        address: editAddress,
        pinCode: editPin,
        dateOfBirth: editDob,
        notes: editNotes,
      });
      if (!res.ok) {
        notify('error', 'Update failed', res.error);
        return;
      }
      notify('success', 'Customer updated', res.message ?? 'Changes saved.');
      setEditingLead(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const leadActivities = useMemo(
    () =>
      selectedLead
        ? snapshot.activities.filter((a) => a.leadId === selectedLead.id)
        : [],
    [selectedLead, snapshot.activities]
  );

  const leadHistory = useMemo(
    () =>
      selectedLead
        ? snapshot.stageHistory.filter((h) => h.leadId === selectedLead.id)
        : [],
    [selectedLead, snapshot.stageHistory]
  );

  const leadFollowUps = useMemo(
    () =>
      selectedLead
        ? snapshot.followUps.filter((f) => f.leadId === selectedLead.id)
        : [],
    [selectedLead, snapshot.followUps]
  );

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">My Customer Leads</h2>
          <p className="admin-banner__desc">
            Search, filter, sort, edit, and track the full lifecycle of your assigned
            customer leads stored in Supabase.
          </p>
        </div>
        <div className="agent-filter-group">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            <RefreshIcon size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNavigate('agent-add-lead')}
          >
            + Add Customer
          </button>
        </div>
      </section>

      <OfflineSyncQueuePanel />

      <section className="panel">
        <div className="agent-toolbar-row" style={{ marginBlockEnd: '1rem' }}>
          <input
            type="search"
            className="admin-input"
            placeholder="Search name, mobile, email, city, policy #..."
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            style={{ maxInlineSize: '20rem', flex: '1 1 14rem' }}
          />
          <div className="agent-filter-group">
            <select
              className="admin-select"
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
            >
              <option value="all">All Stages</option>
              {snapshot.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className="admin-select"
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="all">All Sources</option>
              {sourceOptions.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={staleOnly}
                onChange={(e) => setStaleOnly(e.target.checked)}
              />
              Stale (14d+)
            </label>
            <select
              className="admin-select"
              aria-label="Sort leads"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name">Name (A–Z)</option>
              <option value="premium">Highest Premium</option>
            </select>
          </div>
        </div>

        {filteredLeads.length > 0 ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Mobile</th>
                  <th>Product</th>
                  <th>Stage</th>
                  <th>Source</th>
                  <th>Premium</th>
                  <th>Next Follow-up</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map((lead) => {
                  const stage = lead.stageId ? stageById.get(lead.stageId) : undefined;
                  const product = lead.productId ? productById.get(lead.productId) : undefined;
                  const premium = lead.premiumAmount > 0 ? lead.premiumAmount : lead.expectedPremium;
                  return (
                    <tr key={lead.id}>
                      <td>
                        <strong>{lead.prospectName}</strong>
                        {isLeadStale(lead.stageClassification, lead.lastActivityAt) && (
                          <span className="pill pill--lost" style={{ marginLeft: '0.35rem', fontSize: '0.68rem' }}>
                            Stale 14d+
                          </span>
                        )}
                        {(lead.area || lead.occupation) && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--neutral-600)' }}>
                            {[lead.occupation, lead.area].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        {(visitCountByLead.get(lead.id) ?? 0) > 0 && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--blue-600)' }}>
                            {visitCountByLead.get(lead.id)} visit{(visitCountByLead.get(lead.id) ?? 0) === 1 ? '' : 's'}
                          </div>
                        )}
                        {lead.policyNumber && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--green-700)' }}>
                            Policy: {lead.policyNumber}
                          </div>
                        )}
                      </td>
                      <td>{lead.mobileNumber || '—'}</td>
                      <td>{product?.name ?? '—'}</td>
                      <td>
                        <span
                          className={`pill ${
                            lead.stageClassification === 'WON'
                              ? 'pill--active'
                              : lead.stageClassification === 'LOST'
                                ? 'pill--lost'
                                : 'pill--warning'
                          }`}
                        >
                          {stage?.name ?? 'Unassigned'}
                        </span>
                      </td>
                      <td>{lead.leadSource}</td>
                      <td>{formatInrCurrency(premium)}</td>
                      <td>
                        {(() => {
                          const nf = nextFollowUpByLead.get(lead.id);
                          if (!nf) return <span style={{ color: 'var(--neutral-400)' }}>—</span>;
                          return (
                            <span className={nf.overdue ? 'pill pill--lost' : 'pill pill--open'}>
                              {formatIstDate(nf.date)}
                            </span>
                          );
                        })()}
                      </td>
                      <td>{formatIstDate(lead.createdAt)}</td>
                      <td>
                        <div className="agent-row-actions">
                          <button
                            type="button"
                            className="btn-secondary btn-secondary--sm"
                            onClick={() => {
                              setSelectedLead(lead);
                              setProfileTab('details');
                            }}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-secondary--sm"
                            onClick={() => openEditModal(lead)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-secondary--sm"
                            onClick={() => {
                              setVisitLead(lead);
                              setVisitAt(utcIsoToIstLocalInput(new Date().toISOString()));
                              setVisitLocation(lead.area ?? '');
                              setVisitSummary('');
                              setVisitNextStep('');
                            }}
                          >
                            Log Visit
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-secondary--sm"
                            onClick={() => setStageModalLead(lead)}
                          >
                            Stage
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No customer leads match your filters</p>
            <p className="empty-state__desc">
              Try clearing your filters or add a new customer lead.
            </p>
          </div>
        )}
      </section>

      {/* Customer Profile Modal */}
      <Modal
        isOpen={Boolean(selectedLead)}
        title={selectedLead?.prospectName ?? 'Customer Profile'}
        subtitle={selectedLead ? `${selectedLead.mobileNumber || 'No mobile'} · ${selectedLead.leadSource}` : undefined}
        size="lg"
        onClose={() => setSelectedLead(null)}
        footer={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSelectedLead(null)}
          >
            Close
          </button>
        }
      >
        {selectedLead && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="agent-tabs">
              {(['details', 'activity', 'history', 'followups'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`agent-tab${profileTab === tab ? ' agent-tab--active' : ''}`}
                  onClick={() => setProfileTab(tab)}
                >
                  {tab === 'details'
                    ? 'Customer Details'
                    : tab === 'activity'
                      ? `Activity (${leadActivities.length})`
                      : tab === 'history'
                        ? `Stage History (${leadHistory.length})`
                        : `Follow-ups (${leadFollowUps.length})`}
                </button>
              ))}
            </div>

            {profileTab === 'details' && (
              <div className="agent-kv-grid">
                <div className="agent-kv-item">
                  <span className="agent-kv-item__label">Product</span>
                  <span className="agent-kv-item__value">
                    {selectedLead.productId ? productById.get(selectedLead.productId)?.name ?? '—' : '—'}
                  </span>
                </div>
                <div className="agent-kv-item">
                  <span className="agent-kv-item__label">Stage</span>
                  <span className="agent-kv-item__value">
                    {selectedLead.stageId ? stageById.get(selectedLead.stageId)?.name ?? '—' : '—'}
                  </span>
                </div>
                <div className="agent-kv-item">
                  <span className="agent-kv-item__label">Email</span>
                  <span className="agent-kv-item__value">{selectedLead.email ?? '—'}</span>
                </div>
                <div className="agent-kv-item">
                  <span className="agent-kv-item__label">Expected / Policy Premium</span>
                  <span className="agent-kv-item__value">
                    {formatInrCurrency(
                      selectedLead.premiumAmount > 0
                        ? selectedLead.premiumAmount
                        : selectedLead.expectedPremium
                    )}
                  </span>
                </div>
                <div className="agent-kv-item">
                  <span className="agent-kv-item__label">Location</span>
                  <span className="agent-kv-item__value">
                    {[selectedLead.address, selectedLead.city, selectedLead.state, selectedLead.pinCode]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </span>
                </div>
                <div className="agent-kv-item">
                  <span className="agent-kv-item__label">Date of Birth</span>
                  <span className="agent-kv-item__value">
                    {selectedLead.dateOfBirth ? formatIstDate(selectedLead.dateOfBirth) : '—'}
                  </span>
                </div>
                {selectedLead.policyNumber && (
                  <div className="agent-kv-item">
                    <span className="agent-kv-item__label">Policy Number</span>
                    <span className="agent-kv-item__value">{selectedLead.policyNumber}</span>
                  </div>
                )}
                {selectedLead.lostReason && (
                  <div className="agent-kv-item">
                    <span className="agent-kv-item__label">Lost Reason</span>
                    <span className="agent-kv-item__value">
                      {selectedLead.lostReason}
                      {selectedLead.lostReasonNotes ? ` — ${selectedLead.lostReasonNotes}` : ''}
                    </span>
                  </div>
                )}
                <div className="agent-kv-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="agent-kv-item__label">Notes</span>
                  <span className="agent-kv-item__value">{selectedLead.notes ?? '—'}</span>
                </div>
              </div>
            )}

            {profileTab === 'activity' && (
              leadActivities.length > 0 ? (
                <div className="agent-timeline">
                  {leadActivities.map((a) => (
                    <div key={a.id} className="agent-timeline__item">
                      <span className="agent-timeline__title">{a.title}</span>
                      <span className="agent-timeline__meta">
                        {a.activityType.replace(/_/g, ' ')} · {formatIstDateTime(a.createdAt)}
                      </span>
                      {a.notes && <span className="agent-timeline__notes">{a.notes}</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="agent-form-hint">No activity logged for this customer yet.</p>
              )
            )}

            {profileTab === 'history' && (
              leadHistory.length > 0 ? (
                <div className="agent-timeline">
                  {leadHistory.map((h) => (
                    <div key={h.id} className="agent-timeline__item">
                      <span className="agent-timeline__title">
                        {h.previousStageName ?? 'Created'} → {h.newStageName}
                      </span>
                      <span className="agent-timeline__meta">
                        {formatIstDateTime(h.createdAt)}
                      </span>
                      {h.notes && <span className="agent-timeline__notes">{h.notes}</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="agent-form-hint">No stage changes recorded yet.</p>
              )
            )}

            {profileTab === 'followups' && (
              leadFollowUps.length > 0 ? (
                <div>
                  {leadFollowUps.map((f) => (
                    <div key={f.id} className="agent-list-row">
                      <div className="agent-list-row__top">
                        <span className="agent-list-row__title">{f.purpose}</span>
                        <span className={`pill ${f.status === 'completed' ? 'pill--active' : f.status === 'cancelled' ? 'pill--lost' : 'pill--warning'}`}>
                          {f.status}
                        </span>
                      </div>
                      <span className="agent-list-row__meta">
                        {formatIstDate(f.followUpDate)} at {formatTime12h(f.followUpTime)} IST
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="agent-form-hint">No follow-ups scheduled for this customer yet.</p>
              )
            )}
          </div>
        )}
      </Modal>

      {/* Edit Lead Modal */}
      <Modal
        isOpen={Boolean(editingLead)}
        title="Edit Customer Details"
        subtitle={editingLead?.prospectName}
        size="lg"
        onClose={() => setEditingLead(null)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditingLead(null)}
              disabled={isSavingEdit}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleSaveEdit()}
              disabled={isSavingEdit}
            >
              {isSavingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <div className="agent-form-grid">
          <div className="agent-form-field">
            <label htmlFor="edit-name" className="agent-form-label">Full Name</label>
            <input id="edit-name" className="admin-input" value={editName} onChange={(e) => setEditName(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-mobile" className="agent-form-label">Mobile Number</label>
            <input id="edit-mobile" className="admin-input" value={editMobile} onChange={(e) => setEditMobile(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-email" className="agent-form-label">Email</label>
            <input id="edit-email" className="admin-input" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-product" className="agent-form-label">Product</label>
            <select id="edit-product" className="admin-select" value={editProductId} onChange={(e) => setEditProductId(e.target.value)}>
              <option value="">Select product</option>
              {snapshot.products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-occupation" className="agent-form-label">Occupation</label>
            <input id="edit-occupation" className="admin-input" value={editOccupation} onChange={(e) => setEditOccupation(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-area" className="agent-form-label">Area / Locality</label>
            <input id="edit-area" className="admin-input" value={editArea} onChange={(e) => setEditArea(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-source" className="agent-form-label">Lead Source</label>
            <select id="edit-source" className="admin-select" value={editSource} onChange={(e) => setEditSource(e.target.value as LeadSource)}>
              {sourceOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-premium" className="agent-form-label">Expected Premium (INR)</label>
            <input id="edit-premium" type="number" min="0" className="admin-input" value={editExpectedPremium} onChange={(e) => setEditExpectedPremium(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-city" className="agent-form-label">City</label>
            <input id="edit-city" className="admin-input" value={editCity} onChange={(e) => setEditCity(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-state" className="agent-form-label">State</label>
            <input id="edit-state" className="admin-input" value={editState} onChange={(e) => setEditState(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-address" className="agent-form-label">Address</label>
            <input id="edit-address" className="admin-input" value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-pin" className="agent-form-label">PIN Code</label>
            <input id="edit-pin" className="admin-input" value={editPin} onChange={(e) => setEditPin(e.target.value)} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="edit-dob" className="agent-form-label">Date of Birth</label>
            <input id="edit-dob" type="date" className="admin-input" value={editDob} onChange={(e) => setEditDob(e.target.value)} />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="edit-notes" className="agent-form-label">Notes</label>
            <textarea id="edit-notes" rows={2} className="admin-input" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(visitLead)}
        title="Log Customer Visit"
        subtitle={visitLead ? `${visitLead.prospectName} · Counts toward monthly Meetings Held` : undefined}
        size="sm"
        onClose={() => !isLoggingVisit && setVisitLead(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setVisitLead(null)} disabled={isLoggingVisit}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isLoggingVisit}
              onClick={async () => {
                if (!visitLead) return;
                const iso = istLocalInputToUtcIso(visitAt);
                if (!iso) {
                  notify('error', 'Invalid date/time', 'Select a valid visit date and time (IST).');
                  return;
                }
                setIsLoggingVisit(true);
                const res = await logVisit({
                  leadId: visitLead.id,
                  visitedAt: iso,
                  location: visitLocation,
                  summary: visitSummary,
                  nextStep: visitNextStep,
                });
                setIsLoggingVisit(false);
                if (!res.ok) {
                  notify('error', 'Could not log visit', res.error);
                  return;
                }
                notify('success', 'Visit logged', res.message);
                setVisitLead(null);
              }}
            >
              {isLoggingVisit ? 'Saving...' : 'Save Visit'}
            </button>
          </>
        }
      >
        <div className="agent-form-grid">
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="visit-at" className="agent-form-label">Visit Date &amp; Time (IST, not future) *</label>
            <input id="visit-at" type="datetime-local" className="admin-input" value={visitAt} onChange={(e) => setVisitAt(e.target.value)} required />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="visit-loc" className="agent-form-label">Location / Area</label>
            <input id="visit-loc" className="admin-input" value={visitLocation} onChange={(e) => setVisitLocation(e.target.value)} />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="visit-sum" className="agent-form-label">Visit Summary *</label>
            <textarea id="visit-sum" rows={2} className="admin-input" value={visitSummary} onChange={(e) => setVisitSummary(e.target.value)} required />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="visit-next" className="agent-form-label">Next Step</label>
            <input id="visit-next" className="admin-input" value={visitNextStep} onChange={(e) => setVisitNextStep(e.target.value)} />
          </div>
        </div>
      </Modal>

      <StageChangeModal
        isOpen={Boolean(stageModalLead)}
        lead={stageModalLead}
        stages={snapshot.stages}
        isSubmitting={isChangingStage}
        onClose={() => setStageModalLead(null)}
        onConfirm={async (input) => {
          if (!stageModalLead) return { ok: false, error: 'No lead selected.' };
          setIsChangingStage(true);
          try {
            const res = await changeLeadStage(stageModalLead, input);
            if (!res.ok) return { ok: false, error: res.error };
            notify('success', 'Stage updated', res.message ?? 'Lead stage saved.');
            setStageModalLead(null);
            return { ok: true };
          } finally {
            setIsChangingStage(false);
          }
        }}
      />
    </div>
  );
}
