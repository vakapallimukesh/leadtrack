import { useEffect, useState } from 'react';
import { supabaseRestRequest } from '../lib/supabaseConfig';
import { formatInrCurrency, formatIstDate, isLeadStale } from '../utils/istDate';
import { AlertCircleIcon } from '../components/Icons';
import './AdminShared.css';
import './AgentDashboard.css';

interface LeadDetailRow {
  id: string;
  prospect_name: string;
  mobile_number: string | null;
  email: string | null;
  area: string | null;
  occupation: string | null;
  lead_source: string | null;
  stage_classification: string;
  expected_premium: number | string | null;
  premium_amount: number | string | null;
  policy_number: string | null;
  policy_issued_at: string | null;
  notes: string | null;
  last_activity_at: string | null;
  created_at: string;
}

interface LeadDetailPageProps {
  readonly leadId: string;
  readonly onBack: () => void;
}

export function LeadDetailPage({ leadId, onBack }: LeadDetailPageProps) {
  const [lead, setLead] = useState<LeadDetailRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId);
    if (!isUuid) {
      setLead(null);
      setError('Invalid lead identifier.');
      setIsLoading(false);
      return;
    }

    const load = async () => {
      setIsLoading(true);
      setError(null);
      const res = await supabaseRestRequest<LeadDetailRow[]>(
        `leads?id=eq.${encodeURIComponent(leadId)}&select=*&limit=1`
      );
      if (!active) return;
      if (!res.ok) {
        setLead(null);
        setError(res.error.message);
      } else if (res.data.length === 0) {
        setLead(null);
        setError('Access denied or lead not found. You do not have permission to view this lead.');
      } else {
        setLead(res.data[0] ?? null);
      }
      setIsLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [leadId]);

  if (isLoading) {
    return (
      <div className="admin-loading" role="status" aria-live="polite">
        <span className="admin-spinner" aria-hidden="true" />
        <span>Loading authorized lead record...</span>
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="admin-page">
        <section className="panel" role="alert">
          <div className="agent-warning-banner agent-warning-banner--error">
            <AlertCircleIcon size={20} />
            <div>
              <strong>Access Denied</strong>
              <p>{error ?? 'You do not have permission to view this lead.'}</p>
            </div>
          </div>
          <div>
            <button type="button" className="btn-secondary" onClick={onBack}>
              Back to Dashboard
            </button>
          </div>
        </section>
      </div>
    );
  }

  const cls =
    lead.stage_classification === 'WON' || lead.stage_classification === 'LOST'
      ? lead.stage_classification
      : 'OPEN';
  const stale = isLeadStale(cls, lead.last_activity_at ?? lead.created_at);

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">
            {lead.prospect_name}{' '}
            {stale && <span className="pill pill--lost">Stale 14d+</span>}
          </h2>
          <p className="admin-banner__desc">
            {lead.mobile_number || 'No mobile'} · {lead.lead_source ?? 'Other'} · {cls}
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={onBack}>
          Back
        </button>
      </section>

      <section className="panel">
        <div className="detail-grid">
          <div className="detail-item">
            <span className="detail-item__label">Mobile</span>
            <span className="detail-item__value">{lead.mobile_number || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Email</span>
            <span className="detail-item__value">{lead.email || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Area</span>
            <span className="detail-item__value">{lead.area || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Occupation</span>
            <span className="detail-item__value">{lead.occupation || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Expected Annual Premium</span>
            <span className="detail-item__value">
              {formatInrCurrency(Number(lead.expected_premium ?? 0) || 0)}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Actual Annual Premium</span>
            <span className="detail-item__value">
              {formatInrCurrency(Number(lead.premium_amount ?? 0) || 0)}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Policy Number</span>
            <span className="detail-item__value">{lead.policy_number || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Policy Issued (IST)</span>
            <span className="detail-item__value">
              {lead.policy_issued_at ? formatIstDate(lead.policy_issued_at) : '—'}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Created (IST)</span>
            <span className="detail-item__value">{formatIstDate(lead.created_at)}</span>
          </div>
          <div className="detail-item">
            <span className="detail-item__label">Notes</span>
            <span className="detail-item__value">{lead.notes || '—'}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
