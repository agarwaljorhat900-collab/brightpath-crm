import { AdminPasswordsButton } from "../AdminPasswordsButton";
import React from 'react';
import { Search, Plus, Shield, LogIn, LogOut, Menu, KeyRound } from 'lucide-react';
import { UserRole } from '../../types';
import { useAuth } from '../../context/AuthContext';

interface TopBarProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onOpenCreateLead: () => void;
  currentRole: UserRole;
  onOpenAuthModal: () => void;
  onOpenResetPassword: () => void;
  onToggleMenu: () => void;
  menuOpen?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  searchQuery,
  setSearchQuery,
  onOpenCreateLead,
  currentRole,
  onOpenAuthModal,
  onOpenResetPassword,
  onToggleMenu,
  menuOpen
}) => {
  const { user, profile, signOut, isSupabaseConnected } = useAuth();

  return (
    <header className="crm-topbar">
      <button
        type="button"
        className="menu-toggle"
        onClick={onToggleMenu}
        aria-label="Open navigation menu"
        aria-expanded={!!menuOpen}
        aria-controls="app-sidebar"
      >
        <Menu size={20} />
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
        <div className="search-box" style={{ maxWidth: '420px', width: '100%' }}>
          <Search size={16} color="#64748b" />
          <input
            type="text"
            placeholder="Search student, course, phone, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search records"
          />
        </div>
      </div>

      <div className="topbar-actions" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          className="scope-chip"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 10px',
            backgroundColor: '#f1f5f9',
            borderRadius: '6px',
            fontSize: '0.75rem',
            color: '#475569',
            fontWeight: 500
          }}
        >
          <Shield size={14} color="#64748b" />
          <span>Scope:</span>
          <strong style={{ textTransform: 'capitalize', color: '#0f172a' }}>{currentRole}</strong>
        </div>

        {/* Auth Action */}
        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              className="topbar-username"
              style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}
            >
              {profile?.full_name || user.email?.split('@')[0]}
            </span>
            <button
              type="button"
              onClick={onOpenResetPassword}
              title="Send password reset link to email"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 10px',
                background: '#eef2ff',
                border: '1px solid #c7d2fe',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                color: '#4338ca'
              }}
            >
              <KeyRound size={13} />
              <span>Change Password</span>
            </button>
            <AdminPasswordsButton />
            <button
              type="button"
              onClick={() => signOut()}
              title="Sign Out"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 10px',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                fontSize: '0.75rem',
                cursor: 'pointer',
                color: '#64748b'
              }}
            >
              <LogOut size={13} />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              color: '#1e293b'
            }}
          >
            <LogIn size={14} color="#2563eb" />
            <span>{isSupabaseConnected ? 'Sign In' : 'Auth / Demo'}</span>
          </button>
        )}

        <button
          type="button"
          className="btn-primary"
          onClick={onOpenCreateLead}
          id="btn-add-enquiry"
        >
          <Plus size={16} />
          <span>New Enquiry</span>
        </button>
      </div>
    </header>
  );
};