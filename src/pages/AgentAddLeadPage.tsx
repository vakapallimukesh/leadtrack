import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { LEAD_SOURCES, type LeadSource } from '../types/agent';
import type { NavSectionId } from '../types/common';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import { isValidEmail, isValidMobileNumber } from '../utils/validation';
import { AlertCircleIcon } from '../components/Icons';
import { OfflineSyncQueuePanel } from '../components/OfflineSyncQueuePanel';
import './AdminShared.css';
import './AgentDashboard.css';

interface AgentAddLeadPageProps {
  readonly onNavigate: (section: NavSectionId) => void;
}

export function AgentAddLeadPage({ onNavigate }: AgentAddLeadPageProps) {
  const {
    snapshot,
    cachedDoId,
    createLead,
    createFollowUp,
    queueOfflineLead,
    findDuplicateLeadsByMobile,
  } = useAgentData();
  const { notify } = useAdminData();

  const activeProducts = snapshot.products.filter((p) => p.status === 'active');
  const activeStages = snapshot.stages.filter((s) => s.status === 'active');
  const activeSourceOptions =
    snapshot.leadSources.filter((s) => s.status === 'active').length > 0
      ? snapshot.leadSources.filter((s) => s.status === 'active').map((s) => s.name)
      : [...LEAD_SOURCES];

  const [prospectName, setProspectName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [productId, setProductId] = useState('');
  const [stageId, setStageId] = useState('');
  const [email, setEmail] = useState('');
  const [occupation, setOccupation] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [leadSource, setLeadSource] = useState<LeadSource>('Referral');
  const [expectedPremium, setExpectedPremium] = useState('0');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [nextFollowUpTime, setNextFollowUpTime] = useState('10:00');
  const [notes, setNotes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateBlocked, setDuplicateBlocked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!stageId && activeStages.length > 0) {
      const newStage =
        activeStages.find((s) => s.name.toLowerCase() === 'new') ?? activeStages[0];
      if (newStage) setStageId(newStage.id);
    }
  }, [activeStages, stageId]);

  useEffect(() => {
    if (!productId && activeProducts.length > 0 && activeProducts[0]) {
      setProductId(activeProducts[0].id);
    }
  }, [activeProducts, productId]);

  const handleMobileBlur = () => {
    const matches = findDuplicateLeadsByMobile(mobileNumber);
    setDuplicateBlocked(matches.length > 0);
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!prospectName.trim()) next.prospectName = 'Customer full name is required.';
    if (!isValidMobileNumber(mobileNumber)) {
      next.mobileNumber = 'Enter a valid mobile number (10–15 digits).';
    }
    if (!productId) next.productId = 'Select a product.';
    if (!stageId) next.stageId = 'Select an initial lead stage.';
    if (email.trim() && !isValidEmail(email)) {
      next.email = 'Enter a valid email address.';
    }
    const prem = Number(expectedPremium);
    if (!Number.isFinite(prem) || prem < 0) {
      next.expectedPremium = 'Expected premium must be 0 or greater.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;

    const dupes = findDuplicateLeadsByMobile(mobileNumber);
    if (dupes.length > 0) {
      setDuplicateBlocked(true);
      setErrors((prev) => ({
        ...prev,
        mobileNumber: "A lead with this mobile number already exists in your DO's team.",
      }));
      return;
    }

    setIsSubmitting(true);
    try {
      const offlinePayload = {
        prospectName,
        mobileNumber,
        productId,
        stageId,
        email,
        occupation,
        area,
        address,
        city,
        state,
        pinCode,
        leadSource,
        expectedPremium: Number(expectedPremium) || 0,
        dateOfBirth,
        notes,
        nextFollowUpDate: nextFollowUpDate || undefined,
        nextFollowUpTime: nextFollowUpTime || '10:00',
      };

      const saveOffline = async () => {
        await queueOfflineLead(offlinePayload);
        notify(
          'info',
          'Saved offline',
          'Lead queued strictly for your account. It will sync automatically once online.'
        );
        setProspectName('');
        setMobileNumber('');
        setEmail('');
        setOccupation('');
        setArea('');
        setAddress('');
        setCity('');
        setState('');
        setPinCode('');
        setExpectedPremium('0');
        setDateOfBirth('');
        setNextFollowUpDate('');
        setNotes('');
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await saveOffline();
        return;
      }

      const res = await createLead({
        prospectName,
        mobileNumber,
        productId,
        stageId,
        email,
        occupation,
        area,
        address,
        city,
        state,
        pinCode,
        leadSource,
        expectedPremium: Number(expectedPremium) || 0,
        dateOfBirth,
        notes,
      });

      if (!res.ok) {
        if (/fetch|network|offline|timeout|failed to reach/i.test(res.error)) {
          await saveOffline();
          return;
        }
        notify('error', 'Could not add customer', res.error);
        return;
      }

      if (nextFollowUpDate) {
        const fuRes = await createFollowUp({
          leadId: res.data.id,
          followUpDate: nextFollowUpDate,
          followUpTime: nextFollowUpTime || '10:00',
          purpose: 'Initial follow-up',
          notes: 'Scheduled when lead was created.',
        });
        if (!fuRes.ok) {
          notify(
            'warning',
            'Customer added (follow-up not scheduled)',
            fuRes.error
          );
          onNavigate('agent-leads');
          return;
        }
      }

      notify(
        'success',
        'Customer added',
        nextFollowUpDate
          ? 'Lead saved and initial follow-up scheduled in Supabase.'
          : (res.message ?? 'Lead saved to Supabase.')
      );
      onNavigate('agent-leads');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Add New Customer Lead</h2>
          <p className="admin-banner__desc">
            Create a customer lead directly under your agent profile in Supabase.
            Possible duplicate mobile numbers are flagged before saving.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onNavigate('agent-leads')}
        >
          Back to My Leads
        </button>
      </section>

      {!(snapshot.profile?.assignedDoId ?? cachedDoId) &&
        snapshot.isConfigured &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <span>
            No Development Officer is assigned to your profile yet. Ask your Master Admin
            to assign a DO before creating leads.
          </span>
        </div>
      )}

      {typeof navigator !== 'undefined' && navigator.onLine === false && (
        <div className="agent-warning-banner" role="status">
          <AlertCircleIcon size={18} />
          <span>
            <strong>You are offline.</strong> New leads will be saved safely in your
            device&apos;s per-user queue using cached stages, sources, and products, and
            synced exactly once when you reconnect.
          </span>
        </div>
      )}

      <OfflineSyncQueuePanel />

      <section className="panel">
        <form className="agent-form-grid" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="agent-form-field">
            <label htmlFor="lead-name" className="agent-form-label">
              Customer Full Name <span className="agent-required">*</span>
            </label>
            <input
              id="lead-name"
              type="text"
              className="admin-input"
              placeholder="Enter full name"
              value={prospectName}
              onChange={(e) => setProspectName(e.target.value)}
            />
            {errors.prospectName && <span className="agent-form-error">{errors.prospectName}</span>}
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-mobile" className="agent-form-label">
              Mobile Number <span className="agent-required">*</span>
            </label>
            <input
              id="lead-mobile"
              type="tel"
              className="admin-input"
              placeholder="e.g. +91 9876543210"
              value={mobileNumber}
              onChange={(e) => {
                setMobileNumber(e.target.value);
                if (duplicateBlocked) setDuplicateBlocked(false);
              }}
              onBlur={handleMobileBlur}
            />
            {errors.mobileNumber && <span className="agent-form-error">{errors.mobileNumber}</span>}
          </div>

          {duplicateBlocked && (
            <div className="agent-duplicate-box agent-form-field--full" role="alert">
              <strong>Duplicate mobile number blocked</strong>
              <p>
                A lead with this mobile number already exists in your DO&apos;s team.
                Please enter a different mobile number.
              </p>
            </div>
          )}

          <div className="agent-form-field">
            <label htmlFor="lead-product" className="agent-form-label">
              Product Interested In <span className="agent-required">*</span>
            </label>
            <select
              id="lead-product"
              className="admin-select"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">Select product</option>
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {errors.productId && <span className="agent-form-error">{errors.productId}</span>}
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-stage" className="agent-form-label">
              Lead Stage <span className="agent-required">*</span>
            </label>
            <select
              id="lead-stage"
              className="admin-select"
              value={stageId}
              onChange={(e) => setStageId(e.target.value)}
            >
              <option value="">Select stage</option>
              {activeStages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.stageOrder}. {s.name}
                </option>
              ))}
            </select>
            {errors.stageId && <span className="agent-form-error">{errors.stageId}</span>}
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-email" className="agent-form-label">
              Email Address
            </label>
            <input
              id="lead-email"
              type="email"
              className="admin-input"
              placeholder="Optional email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {errors.email && <span className="agent-form-error">{errors.email}</span>}
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-source" className="agent-form-label">
              Lead Source
            </label>
            <select
              id="lead-source"
              className="admin-select"
              value={leadSource}
              onChange={(e) => setLeadSource(e.target.value as LeadSource)}
            >
              {activeSourceOptions.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-premium" className="agent-form-label">
              Expected Premium (INR)
            </label>
            <input
              id="lead-premium"
              type="number"
              min="0"
              step="0.01"
              className="admin-input"
              value={expectedPremium}
              onChange={(e) => setExpectedPremium(e.target.value)}
            />
            {errors.expectedPremium && (
              <span className="agent-form-error">{errors.expectedPremium}</span>
            )}
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-dob" className="agent-form-label">
              Date of Birth (Optional)
            </label>
            <input
              id="lead-dob"
              type="date"
              className="admin-input"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
            />
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-occupation" className="agent-form-label">
              Occupation
            </label>
            <input
              id="lead-occupation"
              type="text"
              className="admin-input"
              placeholder="e.g. Teacher, Engineer, Business"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
            />
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-area" className="agent-form-label">
              Area / Locality
            </label>
            <input
              id="lead-area"
              type="text"
              className="admin-input"
              placeholder="e.g. Bhimavaram, Tanuku"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </div>

          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="lead-address" className="agent-form-label">
              Address
            </label>
            <input
              id="lead-address"
              type="text"
              className="admin-input"
              placeholder="Street / Locality"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-city" className="agent-form-label">
              City
            </label>
            <input
              id="lead-city"
              type="text"
              className="admin-input"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-state" className="agent-form-label">
              State
            </label>
            <input
              id="lead-state"
              type="text"
              className="admin-input"
              value={state}
              onChange={(e) => setState(e.target.value)}
            />
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-pin" className="agent-form-label">
              PIN Code
            </label>
            <input
              id="lead-pin"
              type="text"
              className="admin-input"
              maxLength={10}
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
            />
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-next-followup" className="agent-form-label">
              Next Follow-up Date (IST)
            </label>
            <input
              id="lead-next-followup"
              type="date"
              className="admin-input"
              value={nextFollowUpDate}
              onChange={(e) => setNextFollowUpDate(e.target.value)}
            />
            <span className="agent-form-hint">
              Optional — automatically schedules a pending follow-up reminder.
            </span>
          </div>

          <div className="agent-form-field">
            <label htmlFor="lead-next-followup-time" className="agent-form-label">
              Follow-up Time (IST)
            </label>
            <input
              id="lead-next-followup-time"
              type="time"
              className="admin-input"
              disabled={!nextFollowUpDate}
              value={nextFollowUpTime}
              onChange={(e) => setNextFollowUpTime(e.target.value)}
            />
          </div>

          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="lead-notes" className="agent-form-label">
              Customer Notes
            </label>
            <textarea
              id="lead-notes"
              rows={3}
              className="admin-input"
              placeholder="Preferences, coverage needs, best time to call..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="agent-form-actions agent-form-field--full">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate('agent-leads')}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting || duplicateBlocked}
            >
              {isSubmitting ? 'Saving Lead...' : 'Create Customer Lead'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
