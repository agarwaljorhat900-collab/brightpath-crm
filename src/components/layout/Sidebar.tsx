import React from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  History,
  GraduationCap,
  ShieldCheck,
  UserCheck,
  Settings,
  X
} from 'lucide-react';
import { UserRole } from '../../types';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  brandName: string;
  logoUrl?: string | null;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  leadsCount: number;
  overdueCount: number;
  currentRole: UserRole;
  setCurrentRole: (role: UserRole) => void;
  userName: string;
  onOpenAuth: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  brandName,
  logoUrl,
  activeTab,
  setActiveTab,
  leadsCount,
  overdueCount,
  currentRole,
  setCurrentRole,
  userName,
  onOpenAuth,
  isOpen,
  onClose
}) => {
  const { isSupabaseConnected, user } = useAuth();

  const go = (tab: string) => {
    setActiveTab(tab);
    onClose?.();
  };

  return (
    <aside id="app-sidebar" className={`crm-sidebar ${isOpen ? 'open' : ''}`}>
      {/* Brand Header */}
      <div className="brand-header">
        <div className="brand-icon">
          {logoUrl ? <img src={logoUrl} alt="" width={28} height={28} /> : <GraduationCap size={22} color="#ffffff" />}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span className="brand-title">{brandName}</span>
          <span style={{ fontSize: '0.7rem', color: '#94a3b8', letterSpacing: '0.05em' }}>
            CRM
          </span>
        </div>
        <span
          className="brand-badge"
          style={{
            background: isSupabaseConnected ? '#065f46' : '#312e81',
            color: isSupabaseConnected ? '#a7f3d0' : '#a5b4fc'
          }}
          title={isSupabaseConnected ? 'Connected to Supabase PostgreSQL' : 'Local Workshop Prototype'}
        >
          {isSupabaseConnected ? 'CLOUD' : 'DEMO'}
        </span>
        <button
          type="button"
          className="sidebar-close"
          aria-label="Close menu"
          onClick={() => onClose?.()}
        >
          <X size={18} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="nav-section" aria-label="Main navigation">
        <div className="nav-label">Main Navigation</div>

        <button
          type="button"
          className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => go('dashboard')}
        >
          <LayoutDashboard size={18} />
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'leads' ? 'active' : ''}`}
          onClick={() => go('leads')}
        >
          <Users size={18} />
          <span>Student Enquiries</span>
          <span className="badge">{leadsCount}</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'followups' ? 'active' : ''}`}
          onClick={() => go('followups')}
        >
          <CalendarCheck size={18} />
          <span>Follow-ups</span>
          {overdueCount > 0 && (
            <span
              className="badge"
              style={{ backgroundColor: '#ef4444', color: '#ffffff', fontWeight: 700 }}
              title={`${overdueCount} overdue`}
            >
              {overdueCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'activities' ? 'active' : ''}`}
          onClick={() => go('activities')}
        >
          <History size={18} />
          <span>Activity Log</span>
        </button>

        <button type="button" className={`nav-item ${activeTab === 'batches' ? 'active' : ''}`} onClick={() => go('batches')}>
          <GraduationCap size={18} />
          <span>Batches</span>
        </button>

        {currentRole !== 'counsellor' && (
          <button type="button" className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => go('settings')}>
            <Settings size={18} />
            <span>Settings</span>
          </button>
        )}

        {currentRole === 'admin' && (
          <button
            type="button"
            className={`nav-item ${activeTab === 'admin' ? 'active' : ''}`}
            onClick={() => go('admin')}
          >
            <Settings size={18} />
            <span>Admin Panel</span>
          </button>
        )}
      </nav>

      {/* Workshop Role Simulator & User Profile */}
      <div style={{ marginTop: 'auto', padding: '12px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        {!user && (
          <div style={{ marginBottom: '12px' }}>
            <label
              htmlFor="role-simulator"
              style={{
                fontSize: '0.68rem',
                color: '#94a3b8',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                display: 'block',
                marginBottom: '4px'
              }}
            >
              Role Simulator (Workshop)
            </label>
            <select
              id="role-simulator"
              value={currentRole}
              onChange={(e) => setCurrentRole(e.target.value as UserRole)}
              style={{
                width: '100%',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '6px',
                padding: '6px 8px',
                fontSize: '0.8rem',
                cursor: 'pointer'
              }}
            >
              <option value="admin">Administrator (Full Access)</option>
              <option value="founder">Founder (All Data)</option>
              <option value="counsellor">Counsellor (Assigned Only)</option>
            </select>
          </div>
        )}

        <div
          className="user-profile"
          role="button"
          tabIndex={0}
          onClick={() => {
            onOpenAuth();
            onClose?.();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenAuth();
              onClose?.();
            }
          }}
          style={{ cursor: 'pointer' }}
          title="Click to manage account / sign in"
        >
          <div className="user-avatar">
            {currentRole === 'admin' ? <ShieldCheck size={16} /> : <UserCheck size={16} />}
          </div>
          <div className="user-info">
            <span className="user-name">{userName}</span>
            <span
              className="user-role"
              style={{
                textTransform: 'capitalize',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              {currentRole === 'admin'
                ? 'Administrator'
                : currentRole === 'founder'
                  ? 'Founder'
                  : 'Counsellor'}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};