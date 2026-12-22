import { useState, useMemo, useEffect, useCallback } from 'react';
import { Lock, ArrowRight, AlertTriangle, X } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { ConfigWarning } from './components/common/ConfigWarning';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AuthModal, AuthModalMode } from './components/auth/AuthModal';
import { DashboardView } from './features/dashboard/DashboardView';
import { LeadsView } from './features/leads/LeadsView';
import { FollowUpsView } from './features/followups/FollowUpsView';
import { ActivitiesView } from './features/activities/ActivitiesView';
import { AdminPanel } from './features/admin/AdminPanel';
import { BatchesView } from './features/batches/BatchesView';
import { SettingsView } from './features/messaging/SettingsView';
import { PublicPage } from './features/public/PublicPage';
import { useInstitute } from './lib/institute';
import { fmtDateTime, titleCase, cleanPhone } from './lib/format';
import { toCsv, parseCsv, download } from './lib/csv';
import { useAuth } from './context/AuthContext';
import { leadService } from './services/leadService';
import { followUpService } from './services/followUpService';
import { activityService } from './services/activityService';
import { profileService } from './services/profileService';
import {
  MOCK_LEADS,
  MOCK_FOLLOW_UPS,
  MOCK_ACTIVITIES,
  MOCK_PROFILES
} from './services/mockData';
import { Lead, FollowUp, Activity, LeadStatus, FollowUpStatus } from './types';
import './App.css';

// True when a service call returned an { error } object that is set
const hasError = (res: unknown): boolean =>
  !!res && typeof res === 'object' && 'error' in res && !!(res as { error?: unknown }).error;

function AppContent() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [isGuestDemoMode, setIsGuestDemoMode] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [notice, setNotice] = useState<string | null>(null);

  const {
    user,
    profile,
    role: currentRole,
    setDemoRole,
    isSupabaseConnected,
    isPasswordRecovery,
    hasNoAccess,
    signOut
  } = useAuth();
  const { institute, reload: reloadInstitute } = useInstitute(user?.id);

  useEffect(() => {
    if (user && profile?.role === 'counsellor') setActiveTab('followups');
  }, [user, profile?.role]);

  // Automatically open Set New Password modal when returning via a password reset email link
  useEffect(() => {
    if (isPasswordRecovery) {
      setAuthModalMode('reset');
      setIsAuthModalOpen(true);
    }
  }, [isPasswordRecovery]);

  // Core Data State
  const [leads, setLeads] = useState<Lead[]>(MOCK_LEADS);
  const [followUps, setFollowUps] = useState<FollowUp[]>(MOCK_FOLLOW_UPS);
  const [activities, setActivities] = useState<Activity[]>(MOCK_ACTIVITIES);
  const [profiles, setProfiles] = useState(MOCK_PROFILES);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
  }, []);

  // Auto-hide the friendly message after 6 seconds
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // UUID helper
  const isValidUUID = (val?: string | null): boolean => {
    if (!val) return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);
  };

  // Load from live Supabase if connected
  const refreshLiveSupabaseData = useCallback(async () => {
    if (!isSupabaseConnected) return;

    try {
      const [leadsRes, followUpsRes, activitiesRes, profilesRes] = await Promise.all([
        leadService.fetchLeads(),
        followUpService.fetchFollowUps(),
        activityService.fetchActivities(),
        profileService.fetchProfiles()
      ]);

      if (
        user &&
        (hasError(leadsRes) || hasError(followUpsRes) || hasError(activitiesRes) || hasError(profilesRes))
      ) {
        showNotice("Some data couldn't be loaded. Check your connection and try again.");
      }

      if (user && leadsRes.data !== null) {
        setLeads(leadsRes.data.map((l) => ({ ...l, full_name: titleCase(l.full_name) })));
      }
      if (user && followUpsRes.data !== null) {
        setFollowUps(followUpsRes.data);
      }
      if (user && activitiesRes.data !== null) {
        setActivities(activitiesRes.data);
      }
      if (profilesRes.data && profilesRes.data.length > 0) {
        setProfiles(profilesRes.data);
      }
    } catch (err) {
      console.warn('Could not fetch from live Supabase:', err);
      if (user) {
        showNotice("Couldn't reach the server. Check your connection and try again.");
      }
    }
  }, [isSupabaseConnected, user, showNotice]);

  // Online / offline detection (Phase 9)
  useEffect(() => {
    const goOnline = () => {
      setIsOffline(false);
      refreshLiveSupabaseData();
    };
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [refreshLiveSupabaseData]);

  // Mobile drawer: close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Mobile drawer: close when the window becomes desktop width
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsMenuOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Mobile drawer: lock page scroll while open
  useEffect(() => {
    document.body.classList.toggle('drawer-open', isMenuOpen);
    return () => document.body.classList.remove('drawer-open');
  }, [isMenuOpen]);

  useEffect(() => {
    if (user) {
      refreshLiveSupabaseData();
    } else if (isGuestDemoMode) {
      setLeads(MOCK_LEADS);
      setFollowUps(MOCK_FOLLOW_UPS);
      setActivities(MOCK_ACTIVITIES);
      setProfiles(MOCK_PROFILES);
    }
  }, [user, isGuestDemoMode, refreshLiveSupabaseData]);

  // Current active user name & id
  const activeUserId = user?.id || (currentRole === 'admin' ? 'p-1' : currentRole === 'founder' ? 'p-2' : 'p-3');
  const activeUserName = profile?.full_name || (currentRole === 'admin' ? 'Mehul Agarwal' : currentRole === 'founder' ? 'Rohit Sharma' : 'Pooja Nair');

  // Role Scoping (Section 12 & 15 of Master Spec)
  // Counsellors only access leads assigned to them.
  // Founders and Admins access team-wide data.
  const accessibleLeads = useMemo(() => {
    if (currentRole === 'admin' || currentRole === 'founder') {
      return leads;
    }
    return leads.filter((l) => l.assigned_to === activeUserId);
  }, [leads, currentRole, activeUserId]);

  const accessibleFollowUps = useMemo(() => {
    const accessibleLeadIds = new Set(accessibleLeads.map((l) => l.id));
    return followUps.filter((f) => accessibleLeadIds.has(f.lead_id));
  }, [followUps, accessibleLeads]);

  const accessibleActivities = useMemo(() => {
    const accessibleLeadIds = new Set(accessibleLeads.map((l) => l.id));
    return activities.filter((a) => accessibleLeadIds.has(a.lead_id));
  }, [activities, accessibleLeads]);

  // Overdue follow-up count (pending AND due_at < now)
  const overdueCount = useMemo(() => {
    const now = new Date();
    return accessibleFollowUps.filter(
      (f) => f.status === 'pending' && new Date(f.due_at) < now
    ).length;
  }, [accessibleFollowUps]);

  // Actions & Mutators
  const handleCreateLead = async (leadData: Omit<Lead, 'id' | 'created_at'>) => {
    // Counsellors can only create enquiries assigned to themselves
    if (currentRole === 'counsellor') leadData = { ...leadData, assigned_to: activeUserId };
    const localId = `l-${Date.now()}`;
    const newLead: Lead = {
      ...leadData,
      id: localId,
      created_at: new Date().toISOString(),
      created_by: activeUserId,
      assignee: profiles.find((p) => p.id === leadData.assigned_to) || null
    };

    // Optimistic local update
    setLeads((prev) => [newLead, ...prev]);

    const newActivity: Activity = {
      id: `act-${Date.now()}`,
      lead_id: localId,
      actor_id: activeUserId,
      activity_type: 'lead_created',
      description: `New enquiry registered for ${newLead.full_name} (${newLead.course_interest}) via ${newLead.source}`,
      created_at: new Date().toISOString(),
      actor: { id: activeUserId, full_name: activeUserName, role: currentRole }
    };
    setActivities((prev) => [newActivity, ...prev]);

    // Live Supabase persist if configured and user is signed in
    if (isSupabaseConnected && user) {
      try {
        const dbPayload = {
          full_name: leadData.full_name,
          phone: leadData.phone,
          email: leadData.email || null,
          course_interest: leadData.course_interest,
          source: leadData.source,
          status: leadData.status,
          notes: leadData.notes || null,
          assigned_to: isValidUUID(leadData.assigned_to) ? leadData.assigned_to : user.id,
          created_by: user.id
        };

        const { data: dbLead, error } = await leadService.createLead(dbPayload);
        if (dbLead) {
          setLeads((prev) => [dbLead, ...prev.filter((l) => l.id !== localId)]);
          await activityService.logActivity({
            lead_id: dbLead.id,
            actor_id: user.id,
            activity_type: 'lead_created',
            description: `New enquiry registered for ${dbLead.full_name} (${dbLead.course_interest}) via ${dbLead.source}`
          });
          refreshLiveSupabaseData();
        } else {
          console.error('Supabase lead insertion error:', error?.message);
          showNotice("Couldn't save the enquiry to the database. It may be lost if you refresh. Please try again.");
        }
      } catch (err) {
        console.error('Supabase lead insertion failed:', err);
        showNotice("Couldn't save the enquiry. Check your connection and try again.");
      }
    }
  };

  const handleUpdateLeadStatus = async (leadId: string, newStatus: LeadStatus, lostReason?: string) => {
    const targetLead = leads.find((l) => l.id === leadId);
    if (!targetLead) return;

    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId
          ? {
            ...l,
            status: newStatus,
            lost_reason: newStatus === 'Lost' ? (lostReason ?? l.lost_reason) : null,
            updated_at: new Date().toISOString()
          }
          : l
      )
    );

    const description =
      newStatus === 'Lost'
        ? `Status updated to Lost. Reason: ${lostReason || 'Not specified'}`
        : newStatus === 'Converted'
          ? `Enquiry Converted! Student ${targetLead.full_name} enrolled in ${targetLead.course_interest}.`
          : `Status changed from ${targetLead.status} to ${newStatus}`;

    const newActivity: Activity = {
      id: `act-${Date.now()}`,
      lead_id: leadId,
      actor_id: activeUserId,
      activity_type: 'status_changed',
      description,
      created_at: new Date().toISOString(),
      actor: { id: activeUserId, full_name: activeUserName, role: currentRole }
    };
    setActivities((prev) => [newActivity, ...prev]);

    // Live Supabase update
    if (isSupabaseConnected && user && isValidUUID(leadId)) {
      try {
        const res = await leadService.updateLeadStatus(leadId, newStatus, lostReason);
        if (hasError(res)) throw new Error('Status update failed');
        await activityService.logActivity({
          lead_id: leadId,
          actor_id: user.id,
          activity_type: 'status_changed',
          description
        });
        refreshLiveSupabaseData();
      } catch (err) {
        console.error('Status update failed:', err);
        showNotice("Couldn't update the status on the server. Please try again.");
        refreshLiveSupabaseData();
      }
    }
  };

  const handleScheduleFollowUp = async (leadId: string, dueAt: string, note: string) => {
    const targetLead = leads.find((l) => l.id === leadId);
    if (!targetLead) return;

    const newFollowUp: FollowUp = {
      id: `f-${Date.now()}`,
      lead_id: leadId,
      assigned_to: targetLead.assigned_to || activeUserId,
      due_at: new Date(dueAt).toISOString(),
      note,
      status: 'pending',
      created_by: activeUserId,
      created_at: new Date().toISOString(),
      lead: targetLead,
      assignee: { id: activeUserId, full_name: activeUserName, role: currentRole }
    };

    setFollowUps((prev) => [newFollowUp, ...prev]);

    const newActivity: Activity = {
      id: `act-${Date.now()}`,
      lead_id: leadId,
      actor_id: activeUserId,
      activity_type: 'follow_up_scheduled',
      description: `Follow-up scheduled for ${fmtDateTime(dueAt)}: "${note}"`,
      created_at: new Date().toISOString(),
      actor: { id: activeUserId, full_name: activeUserName, role: currentRole }
    };
    setActivities((prev) => [newActivity, ...prev]);

    // Live Supabase persist
    if (isSupabaseConnected && user && isValidUUID(leadId)) {
      try {
        const followUpPayload = {
          lead_id: leadId,
          assigned_to: isValidUUID(targetLead.assigned_to) ? targetLead.assigned_to : user.id,
          due_at: new Date(dueAt).toISOString(),
          note,
          status: 'pending' as FollowUpStatus,
          created_by: user.id
        };
        const { data: dbFollowUp } = await followUpService.createFollowUp(followUpPayload);
        if (dbFollowUp) {
          setFollowUps((prev) => [dbFollowUp, ...prev.filter((f) => f.id !== newFollowUp.id)]);
        } else {
          showNotice("Couldn't save the follow-up to the database. Please try again.");
        }
        await activityService.logActivity({
          lead_id: leadId,
          actor_id: user.id,
          activity_type: 'follow_up_scheduled',
          description: `Follow-up scheduled for ${fmtDateTime(dueAt)}: "${note}"`
        });
        refreshLiveSupabaseData();
      } catch (err) {
        console.error('Follow-up save failed:', err);
        showNotice("Couldn't save the follow-up. Check your connection and try again.");
      }
    }
  };

  const handleToggleFollowUpStatus = async (followUpId: string, currentStatus: FollowUpStatus) => {
    const nextStatus: FollowUpStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    const completedAt = nextStatus === 'completed' ? new Date().toISOString() : null;

    setFollowUps((prev) =>
      prev.map((f) =>
        f.id === followUpId
          ? {
            ...f,
            status: nextStatus,
            completed_at: completedAt
          }
          : f
      )
    );

    const followUpItem = followUps.find((f) => f.id === followUpId);
    if (followUpItem) {
      const description =
        nextStatus === 'completed'
          ? `Follow-up marked completed: "${followUpItem.note}"`
          : `Follow-up reopened: "${followUpItem.note}"`;

      const newActivity: Activity = {
        id: `act-${Date.now()}`,
        lead_id: followUpItem.lead_id,
        actor_id: activeUserId,
        activity_type: 'follow_up_completed',
        description,
        created_at: new Date().toISOString(),
        actor: { id: activeUserId, full_name: activeUserName, role: currentRole }
      };
      setActivities((prev) => [newActivity, ...prev]);

      if (isSupabaseConnected && user && isValidUUID(followUpId)) {
        try {
          const res = await followUpService.updateFollowUpStatus(followUpId, nextStatus);
          if (hasError(res)) throw new Error('Follow-up update failed');
          await activityService.logActivity({
            lead_id: followUpItem.lead_id,
            actor_id: user.id,
            activity_type: 'follow_up_completed',
            description
          });
          refreshLiveSupabaseData();
        } catch (err) {
          console.error('Follow-up update failed:', err);
          showNotice("Couldn't update the follow-up on the server. Please try again.");
          refreshLiveSupabaseData();
        }
      }
    }
  };

  const handleExport = () => {
    download('enquiries.csv', toCsv([['name', 'phone', 'email', 'course', 'source', 'status'],
      ...accessibleLeads.map((l) => [l.full_name, l.phone, l.email ?? '', l.course_interest, l.source, l.status])]));
  };

  const handleImport = async (file: File) => {
    const [head, ...rows] = parseCsv(await file.text());
    const at = (n: string) => head?.findIndex((h) => h.trim().toLowerCase() === n) ?? -1;
    if (at('name') < 0 || at('phone') < 0) return showNotice('The CSV needs "name" and "phone" columns.');
    const seen = new Set(leads.map((l) => cleanPhone(l.phone)));
    let added = 0, skipped = 0;
    for (const r of rows.slice(0, 500)) {
      const full_name = r[at('name')]?.trim();
      const phone = cleanPhone(r[at('phone')] ?? '');
      if (!full_name || phone.length < 11 || seen.has(phone)) { skipped++; continue; }
      seen.add(phone);
      await handleCreateLead({ full_name, phone, email: r[at('email')] || null, course_interest: r[at('course')] || 'Not sure',
        source: r[at('source')] || 'CSV import', status: 'New', assigned_to: activeUserId });
      added++;
    }
    showNotice(`Imported ${added}. Skipped ${skipped + Math.max(rows.length - 500, 0)} (duplicate, invalid or over 500).`);
  };

  const handleQuickAddEnquiry = () => {
    setActiveTab('leads');
    const addBtn = document.getElementById('btn-add-enquiry');
    if (addBtn) {
      addBtn.click();
    }
  };

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  const handleSelectLeadFromAnywhere = (lead: Lead) => {
    setSelectedLeadId(lead.id);
    setActiveTab('leads');
  };

  return (
    <div className="crm-container">
      {/* Sidebar Navigation */}
      <Sidebar
        brandName={institute?.name ?? 'Coaching CRM'}
        logoUrl={institute?.logo_url}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        leadsCount={accessibleLeads.length}
        overdueCount={overdueCount}
        currentRole={currentRole}
        setCurrentRole={setDemoRole}
        userName={activeUserName}
        onOpenAuth={() => {
          setAuthModalMode(user ? 'forgot' : 'signin');
          setIsAuthModalOpen(true);
        }}
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
      />

      {/* Mobile drawer overlay */}
      <div
        className={`sidebar-overlay ${isMenuOpen ? 'show' : ''}`}
        onClick={() => setIsMenuOpen(false)}
        aria-hidden="true"
      />

      {/* Main View Area */}
      <main className="crm-main">
        <TopBar
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onOpenCreateLead={handleQuickAddEnquiry}
          currentRole={currentRole}
          onOpenAuthModal={() => {
            setAuthModalMode('signin');
            setIsAuthModalOpen(true);
          }}
          onOpenResetPassword={() => {
            setAuthModalMode('forgot');
            setIsAuthModalOpen(true);
          }}
          onToggleMenu={() => setIsMenuOpen((o) => !o)}
          menuOpen={isMenuOpen}
        />

        <ConfigWarning />

        {/* Offline banner */}
        {isOffline && (
          <div
            role="alert"
            style={{
              background: '#fef3c7',
              color: '#92400e',
              padding: '10px 24px',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}
          >
            <span>You appear to be offline. Changes may not save until you reconnect.</span>
            <button
              type="button"
              onClick={() => {
                setIsOffline(!navigator.onLine);
                refreshLiveSupabaseData();
              }}
              style={{
                padding: '4px 10px',
                borderRadius: 5,
                border: '1px solid #92400e',
                background: '#fff',
                cursor: 'pointer'
              }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Private Staff Portal Gate when unauthenticated and live Supabase connected */}
        {hasNoAccess ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <h2>No access</h2>
            <p>This account is not invited or has been deactivated. Ask your Admin.</p>
            <button type="button" className="btn-primary" onClick={() => signOut()}>Sign Out</button>
          </div>
        ) : !user && isSupabaseConnected && !isGuestDemoMode ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 'calc(100vh - 120px)',
              padding: '24px'
            }}
          >
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                padding: '44px 36px',
                maxWidth: '480px',
                width: '100%',
                textAlign: 'center',
                boxShadow: '0 20px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.04)'
              }}
            >
              <div
                style={{
                  width: '60px',
                  height: '60px',
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '20px',
                  boxShadow: '0 8px 20px -4px rgba(79, 70, 229, 0.35)'
                }}
              >
                <Lock size={28} />
              </div>

              <h2 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', margin: '0 0 10px' }}>
                Private Staff Portal
              </h2>

              <p style={{ color: '#64748b', fontSize: '0.88rem', lineHeight: 1.6, margin: '0 0 28px' }}>
                This CRM contains confidential student admission enquiries. Please sign in with your staff credentials to access your leads and follow-ups.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('signin');
                    setIsAuthModalOpen(true);
                  }}
                  style={{
                    width: '100%',
                    padding: '13px',
                    borderRadius: '8px',
                    background: '#4f46e5',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '0.925rem',
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px'
                  }}
                >
                  <span>Sign In with Staff Account</span>
                  <ArrowRight size={16} />
                </button>

              </div>

              <div style={{ marginTop: '24px', borderTop: '1px solid #f1f5f9', paddingTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => setIsGuestDemoMode(true)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    textDecoration: 'underline'
                  }}
                >
                  Explore in Workshop Demo Mode (Mock Records)
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {isGuestDemoMode && !user && (
              <div
                style={{
                  background: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  padding: '8px 24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  flexWrap: 'wrap',
                  fontSize: '0.8rem',
                  color: '#475569'
                }}
              >
                <span>
                  <strong>Demo Mode Active:</strong> You are previewing with sample student data.
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('signin');
                      setIsAuthModalOpen(true);
                    }}
                    style={{
                      background: '#4f46e5',
                      color: '#ffffff',
                      border: 'none',
                      padding: '4px 10px',
                      borderRadius: '5px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Sign In to Live Database
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsGuestDemoMode(false)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                      textDecoration: 'underline'
                    }}
                  >
                    Return to Private Lock Screen
                  </button>
                </div>
              </div>
            )}

            <div className="crm-content" style={{ padding: '24px 32px' }}>
              {activeTab === 'dashboard' && (
                <DashboardView
                  leads={accessibleLeads}
                  followUps={accessibleFollowUps}
                  profiles={profiles}
                  currentRole={currentRole}
                  onNavigateTab={setActiveTab}
                  onSelectLead={handleSelectLeadFromAnywhere}
                />
              )}

              {activeTab === 'leads' && (
                <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 8 }}>
                  <button type="button" className="btn" onClick={handleExport}>Export CSV</button>
                  {currentRole !== 'counsellor' && (
                    <label className="btn">Import CSV
                      <input type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImport(f); e.target.value = ''; }} />
                    </label>
                  )}
                </div>
              )}
              {activeTab === 'batches' && (
                <BatchesView role={currentRole} userId={activeUserId} leads={accessibleLeads} onChanged={refreshLiveSupabaseData} />
              )}
              {activeTab === 'settings' && currentRole !== 'counsellor' && (
                <SettingsView institute={institute} onSaved={reloadInstitute} />
              )}

              {activeTab === 'leads' && (
                <LeadsView
                  leads={accessibleLeads}
                  profiles={profiles.filter((p) => p.is_active !== false)}
                  followUps={accessibleFollowUps}
                  activities={accessibleActivities}
                  currentRole={currentRole}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  onUpdateLeadStatus={handleUpdateLeadStatus}
                  onCreateLead={handleCreateLead}
                  onScheduleFollowUp={handleScheduleFollowUp}
                  selectedLeadId={selectedLeadId}
                  onClearSelectedLead={() => setSelectedLeadId(null)}
                />
              )}

              {activeTab === 'followups' && (
                <FollowUpsView
                  followUps={accessibleFollowUps}
                  leads={accessibleLeads}
                  onToggleFollowUpStatus={handleToggleFollowUpStatus}
                  onSelectLead={handleSelectLeadFromAnywhere}
                  onScheduleFollowUp={handleScheduleFollowUp}
                />
              )}

              {activeTab === 'admin' && currentRole === 'admin' && (
                <AdminPanel
                  profiles={profiles}
                  leads={leads}
                  isLive={!!user}
                  currentUserId={activeUserId}
                  onChanged={refreshLiveSupabaseData}
                />
              )}

              {activeTab === 'activities' && (
                <ActivitiesView
                  activities={accessibleActivities}
                  leads={accessibleLeads}
                  onSelectLead={handleSelectLeadFromAnywhere}
                />
              )}
            </div>
          </>
        )}
      </main>

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        initialMode={authModalMode}
      />

      {/* Friendly error / recovery message */}
      {notice && (
        <div
          role="alert"
          aria-live="assertive"
          style={{
            position: 'fixed',
            bottom: 'max(16px, env(safe-area-inset-bottom))',
            right: '16px',
            zIndex: 2000,
            maxWidth: 'min(420px, calc(100vw - 32px))',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '12px 14px',
            background: '#fff7ed',
            color: '#9a3412',
            border: '1px solid #fdba74',
            borderRadius: '10px',
            boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.18)',
            fontSize: '0.85rem',
            lineHeight: 1.45
          }}
        >
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ flex: 1 }}>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#9a3412',
              padding: 0,
              display: 'inline-flex'
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [, kind, value] = window.location.pathname.split('/');
  if (value && (kind === 'enquire' || kind === 'batch')) {
    return <ErrorBoundary>{kind === 'enquire' ? <PublicPage slug={value} /> : <PublicPage token={value} />}</ErrorBoundary>;
  }
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}