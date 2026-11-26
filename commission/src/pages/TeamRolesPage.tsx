import React, { useEffect, useState, useCallback } from 'react';
import {
  CommissionPermission,
  CommissionRole,
  CommissionStaff,
  assignCommissionStaffApi,
  createCommissionRoleApi,
  deleteCommissionRoleApi,
  deleteCommissionStaffApi,
  fetchCommissionRolesApi,
  fetchCommissionStaffApi,
  updateCommissionStaffApi
} from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from '../components/ConfirmDialog';

interface TeamRolesPageProps {
  token: string;
  currentStaff: CommissionStaff;
  onNotify: (msg: string) => void;
}

const PERMISSION_META: { id: CommissionPermission; label: string; desc: string }[] = [
  { id: 'overview', label: 'Command Overview', desc: 'KPI dashboard & docket metrics' },
  { id: 'cases', label: 'Complaints Docket', desc: 'View, assess & update citizen complaints' },
  { id: 'adr', label: 'ADR & Restitution Desk', desc: 'Manage Early ADR / IHDR mediation files' },
  { id: 'advocates', label: 'LSK Advocate Registry', desc: 'Live LSK lookup & watchlist management' },
  { id: 'audit', label: 'Audit Trail', desc: 'Inspect immutable Commission audit logs' },
  { id: 'juri_counsel', label: 'Juri Counsel AI', desc: 'Access Juri Counsel Copilot & A2A handoffs' },
  { id: 'team', label: 'Roles & Staff Admin', desc: 'Create roles & assign/suspend staff accounts' }
];

export const TeamRolesPage: React.FC<TeamRolesPageProps> = ({ token, currentStaff, onNotify }) => {
  const [subTab, setSubTab] = useState<'staff' | 'roles'>('staff');
  const [staffList, setStaffList] = useState<CommissionStaff[]>([]);
  const [roles, setRoles] = useState<CommissionRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Assign New Staff Form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDept, setNewDept] = useState('Complaints & Investigations');
  const [selectedRoleName, setSelectedRoleName] = useState('State Counsel');
  const [staffPerms, setStaffPerms] = useState<CommissionPermission[]>([
    'overview',
    'cases',
    'adr',
    'advocates',
    'juri_counsel'
  ]);
  const [staffAccessLevel, setStaffAccessLevel] = useState<'readonly' | 'standard' | 'manager' | 'full'>('manager');
  const [submittingStaff, setSubmittingStaff] = useState(false);

  // Create New Custom Role Form
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [roleAccessLevel, setRoleAccessLevel] = useState<'readonly' | 'standard' | 'manager' | 'full'>('standard');
  const [rolePerms, setRolePerms] = useState<CommissionPermission[]>(['overview', 'cases']);
  const [submittingRole, setSubmittingRole] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sList, rRes] = await Promise.all([
        fetchCommissionStaffApi(token),
        fetchCommissionRolesApi(token)
      ]);
      setStaffList(sList);
      setRoles(rRes.roles || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load roles and staff directory.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectRoleTemplate = (rName: string) => {
    setSelectedRoleName(rName);
    const match = roles.find((r) => r.name === rName);
    if (match) {
      setStaffPerms(match.permissions);
      setStaffAccessLevel(match.access_level);
    }
  };

  const togglePerm = (
    perm: CommissionPermission,
    list: CommissionPermission[],
    setter: React.Dispatch<React.SetStateAction<CommissionPermission[]>>
  ) => {
    setter(list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm]);
  };

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingStaff(true);
    try {
      const created = await assignCommissionStaffApi(token, {
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        phone: newPhone.trim(),
        password: newPassword.trim(),
        role: selectedRoleName,
        department: newDept.trim() || 'Complaints & Investigations',
        access_level: staffAccessLevel,
        permissions: staffPerms.length > 0 ? staffPerms : ['overview']
      });
      setStaffList((prev) => [...prev, created]);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      onNotify(`Assigned account for ${created.name} (${created.role}).`);
    } catch (err: any) {
      setError(err?.message || 'Failed to assign staff account.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittingRole(true);
    try {
      const created = await createCommissionRoleApi(token, {
        name: roleName.trim(),
        description: roleDesc.trim(),
        access_level: roleAccessLevel,
        permissions: rolePerms.length > 0 ? rolePerms : ['overview']
      });
      setRoles((prev) => [...prev, created]);
      setRoleName('');
      setRoleDesc('');
      setRolePerms(['overview', 'cases']);
      onNotify(`Created custom role "${created.name}".`);
    } catch (err: any) {
      setError(err?.message || 'Failed to create role.');
    } finally {
      setSubmittingRole(false);
    }
  };

  const handleReassignRole = async (member: CommissionStaff, nextRoleName: string) => {
    const match = roles.find((r) => r.name === nextRoleName);
    try {
      const updated = await updateCommissionStaffApi(token, member.id, {
        role: nextRoleName,
        ...(match ? { permissions: match.permissions, access_level: match.access_level } : {})
      });
      setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      onNotify(`Updated ${updated.name} to role "${updated.role}".`);
    } catch (err: any) {
      setError(err?.message || 'Failed to update role.');
    }
  };

  const handleToggleSuspend = async (member: CommissionStaff) => {
    const nextStatus = member.status === 'suspended' ? 'active' : 'suspended';
    try {
      const updated = await updateCommissionStaffApi(token, member.id, { status: nextStatus });
      setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      onNotify(`${updated.name} is now ${nextStatus}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to update status.');
    }
  };

  const handleDeleteStaff = (member: CommissionStaff) => {
    setConfirmDialog({
      title: `Remove ${member.name}?`,
      message: `Permanently revoke Commission portal access for ${member.name} (${member.email})?`,
      confirmLabel: 'Remove Staff',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteCommissionStaffApi(token, member.id);
          setStaffList((prev) => prev.filter((s) => s.id !== member.id));
          onNotify(`Removed staff account for ${member.name}.`);
        } catch (err: any) {
          setError(err?.message || 'Failed to remove staff.');
        }
      }
    });
  };

  const handleDeleteRole = (role: CommissionRole) => {
    setConfirmDialog({
      title: `Delete Role "${role.name}"?`,
      message: `Are you sure you want to delete the custom role "${role.name}"?`,
      confirmLabel: 'Delete Role',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteCommissionRoleApi(token, role.id);
          setRoles((prev) => prev.filter((r) => r.id !== role.id));
          onNotify(`Deleted custom role "${role.name}".`);
        } catch (err: any) {
          setError(err?.message || 'Failed to delete role.');
        }
      }
    });
  };

  return (
    <div className="tab-view active" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="glass-card" style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            Commission Roles &amp; Staff Assignment
          </h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Signed in as <strong>{currentStaff.name}</strong> ({currentStaff.role}).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className={subTab === 'staff' ? 'action-btn-primary' : 'action-btn-secondary'}
            onClick={() => setSubTab('staff')}
          >
            <i className="fa-solid fa-users-gear"></i>
            <span>Assigned Staff ({staffList.length})</span>
          </button>
          <button
            type="button"
            className={subTab === 'roles' ? 'action-btn-primary' : 'action-btn-secondary'}
            onClick={() => setSubTab('roles')}
          >
            <i className="fa-solid fa-shield-halved"></i>
            <span>Roles &amp; Permissions ({roles.length})</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            background: 'var(--acc-red-soft)',
            border: '1px solid var(--acc-red-border)',
            color: 'var(--acc-red-text)',
            fontSize: '0.84rem',
            fontWeight: 600
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="glass-card" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading Commission roles and personnel...
        </div>
      ) : subTab === 'staff' ? (
        <>
          {/* Assign New Staff Form */}
          <form onSubmit={handleAssignStaff} className="glass-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              <i className="fa-solid fa-user-plus" style={{ color: 'var(--acc-accent)', marginRight: '8px' }}></i>
              Assign New Commission Staff Account
            </h3>
            <div className="form-grid-2">
              <div>
                <label className="form-label">Full Name *</label>
                <input
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g. Adv. Samuel Kamau"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Official Email *</label>
                <input
                  type="email"
                  className="form-input"
                  required
                  placeholder="s.kamau@ag.go.ke"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Phone Number (SMS Alerts)</label>
                <input
                  type="tel"
                  className="form-input"
                  placeholder="+254712345678"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Initial Password (min 8 chars) *</label>
                <input
                  type="password"
                  className="form-input"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Department</label>
                <input
                  type="text"
                  className="form-input"
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Assign Role *</label>
                <select
                  className="form-select"
                  value={selectedRoleName}
                  onChange={(e) => handleSelectRoleTemplate(e.target.value)}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name} ({r.access_level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Access Level</label>
                <select
                  className="form-select"
                  value={staffAccessLevel}
                  onChange={(e) => setStaffAccessLevel(e.target.value as any)}
                >
                  <option value="readonly">Read-Only</option>
                  <option value="standard">Standard</option>
                  <option value="manager">Manager</option>
                  <option value="full">Full</option>
                </select>
              </div>
            </div>

            <div>
              <label className="form-label">Module Permissions</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' }}>
                {PERMISSION_META.map((p) => {
                  const checked = staffPerms.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: checked ? 'var(--acc-accent-soft)' : 'var(--subtle-surface)',
                        border: checked ? '1px solid #94510d' : '1px solid var(--subtle-border)',
                        cursor: 'pointer',
                        fontSize: '0.8rem'
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePerm(p.id, staffPerms, setStaffPerms)}
                        style={{ accentColor: '#94510d' }}
                      />
                      <span><strong>{p.label}</strong></span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="action-btn-primary" disabled={submittingStaff}>
                <i className="fa-solid fa-user-check"></i>
                <span>{submittingStaff ? 'Assigning...' : 'Create & Assign Staff Account'}</span>
              </button>
            </div>
          </form>

          {/* Staff Directory */}
          <div className="glass-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              Authorized Commission Personnel ({staffList.length})
            </h3>
            {staffList.map((member) => {
              const isRoot = Boolean(member.is_main_admin) || member.id === 'staff-root-admin';
              return (
                <div
                  key={member.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '10px',
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--subtle-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '14px',
                    flexWrap: 'wrap'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ color: 'var(--acc-brand-heading)' }}>{member.name}</strong>
                      {isRoot && <span className="pill-tag gold">Main Admin</span>}
                      <span className={`pill-tag ${member.status === 'suspended' ? 'danger' : 'green'}`}>
                        {member.status === 'suspended' ? 'Suspended' : 'Active'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {member.email}
                      {member.phone ? ` • ${member.phone}` : ''}
                      {` • ${member.department}`}
                    </div>
                    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '6px' }}>
                      {(member.permissions || []).map((p) => (
                        <span key={p} className="pill-tag bronze" style={{ fontSize: '0.66rem' }}>
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>

                  {!isRoot && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <select
                        className="form-select"
                        style={{ width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}
                        value={member.role}
                        onChange={(e) => handleReassignRole(member, e.target.value)}
                        aria-label={`Change role for ${member.name}`}
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.name}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="action-btn-secondary"
                        onClick={() => handleToggleSuspend(member)}
                        style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                      >
                        {member.status === 'suspended' ? 'Activate' : 'Suspend'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteStaff(member)}
                        style={{
                          background: 'transparent',
                          border: '1px solid var(--acc-red-border)',
                          borderRadius: '8px',
                          color: 'var(--acc-red-text)',
                          padding: '6px 10px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {/* Create Custom Role Form */}
          <form onSubmit={handleCreateRole} className="glass-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              <i className="fa-solid fa-plus-circle" style={{ color: 'var(--acc-accent)', marginRight: '8px' }}></i>
              Create Custom Commission Role
            </h3>
            <div className="form-grid-2">
              <div>
                <label className="form-label">Role Name *</label>
                <input
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g. Regional Intake Counsel"
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Access Level</label>
                <select
                  className="form-select"
                  value={roleAccessLevel}
                  onChange={(e) => setRoleAccessLevel(e.target.value as any)}
                >
                  <option value="readonly">Read-Only</option>
                  <option value="standard">Standard</option>
                  <option value="manager">Manager</option>
                  <option value="full">Full</option>
                </select>
              </div>
            </div>

            <div>
              <label className="form-label">Role Description</label>
              <input
                type="text"
                className="form-input"
                placeholder="Describe responsibilities for this role..."
                value={roleDesc}
                onChange={(e) => setRoleDesc(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label">Role Permissions</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                {PERMISSION_META.map((p) => {
                  const checked = rolePerms.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: checked ? 'var(--acc-accent-soft)' : 'var(--subtle-surface)',
                        border: checked ? '1px solid #94510d' : '1px solid var(--subtle-border)',
                        cursor: 'pointer',
                        fontSize: '0.8rem'
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePerm(p.id, rolePerms, setRolePerms)}
                        style={{ accentColor: '#94510d', marginTop: '3px' }}
                      />
                      <span>
                        <strong>{p.label}</strong>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{p.desc}</div>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="action-btn-primary" disabled={submittingRole}>
                <i className="fa-solid fa-shield-halved"></i>
                <span>{submittingRole ? 'Creating Role...' : 'Create Role'}</span>
              </button>
            </div>
          </form>

          {/* Existing Roles List */}
          <div className="glass-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              Defined Commission Roles ({roles.length})
            </h3>
            {roles.map((r) => (
              <div
                key={r.id}
                style={{
                  padding: '14px 16px',
                  borderRadius: '10px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ color: 'var(--acc-brand-heading)' }}>{r.name}</strong>
                    <span className="pill-tag bronze" style={{ fontSize: '0.68rem' }}>
                      {r.access_level}
                    </span>
                    {r.is_system && (
                      <span className="pill-tag green" style={{ fontSize: '0.66rem' }}>
                        System Default
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {r.description}
                  </div>
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {(r.permissions || []).map((p) => (
                      <span key={p} className="pill-tag lilac" style={{ fontSize: '0.66rem' }}>
                        {p}
                      </span>
                    ))}
                  </div>
                </div>

                {!r.is_system && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRole(r)}
                    style={{
                      background: 'transparent',
                      border: '1px solid var(--acc-red-border)',
                      borderRadius: '8px',
                      color: 'var(--acc-red-text)',
                      padding: '6px 10px',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Delete Role
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
