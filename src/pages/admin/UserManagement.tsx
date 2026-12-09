import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/contexts/AuthContext';
import { useAccounts } from '@/hooks/useFinance';
import { 
  Shield, User, Plus, Trash2, KeyRound, Edit2, AlertCircle, 
  Search, Copy, Lock, Check, Layers, Users, CheckCheck, X,
  Table, LayoutGrid, RotateCcw, Save, Sparkles, ShoppingCart,
  Package, Compass, DollarSign, CheckCircle2, ChevronRight
} from 'lucide-react';
import { PERMISSION_MODULES, ALL_PERMISSION_IDS } from '@/config/permissions';
import { 
  EXCEL_DEPARTMENTS, 
  EXCEL_ROLE_PRESETS, 
  ExcelAction, 
  compileMatrixToPermissionIds, 
  decompilePermissionsToMatrix 
} from '@/config/excelPermissionsMatrix';

const API = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace('/api', '') : '';

export type RoleRecord = {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  userCount?: number;
  createdAt?: string;
  updatedAt?: string;
};

type UserRecord = {
  id: string;
  name: string;
  username: string;
  prefix?: string;
  role: string;
  roleName?: string;
  assignedCashAccountId?: string;
  assignedCashAccountName?: string;
  assignedCashAccountCode?: string;
  created_at: string;
};

const getRoleBadgeStyle = (roleId: string) => {
  switch (roleId) {
    case 'admin':
      return 'bg-rex-500/10 text-rex-400 border-rex-500/20';
    case 'manager':
      return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
    case 'sales':
    case 'sales_head':
    case 'crm_manager':
    case 'sales_engineer':
    case 'tech_sales_officer':
      return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    case 'finance':
    case 'finance_manager':
    case 'finance_executive':
      return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    case 'production':
    case 'planner':
    case 'bom_planner':
    case 'chief_designer':
    case 'assistant_designer':
    case 'cnc_programmer':
      return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
    case 'inventory':
    case 'store_keeper':
    case 'store_assistant':
    case 'procurement_officer':
      return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
    case 'hr':
      return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
    default:
      return 'bg-surface2 text-muted border-theme-subtle';
  }
};

const RoleBadge = ({ roleId, label }: { roleId: string; label?: string }) => (
  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border ${getRoleBadgeStyle(roleId)}`}>
    {roleId === 'admin' ? <Shield size={10} /> : <User size={10} />}
    {label || roleId}
  </span>
);

const emptyUserForm = { name: '', username: '', password: '', role: 'user', prefix: '', assignedCashAccountId: '', maxDiscountPct: '' };
const emptyRoleForm = { id: '', name: '', description: '', permissions: [] as string[] };

const EXCEL_ACTIONS_LIST: { key: ExcelAction; label: string }[] = [
  { key: 'add', label: 'Add' },
  { key: 'edit', label: 'Edit' },
  { key: 'view', label: 'View' },
  { key: 'cancel', label: 'Cancel' },
  { key: 'delete', label: 'Delete' },
  { key: 'approved', label: 'Approved' }
];

const getDeptIcon = (deptId: string) => {
  switch (deptId) {
    case 'sales': return ShoppingCart;
    case 'stores': return Package;
    case 'design': return Compass;
    case 'finance': return DollarSign;
    default: return Layers;
  }
};

export const UserManagement = ({ initialTab }: { initialTab?: 'users' | 'roles' }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user: currentUser, refreshUser } = useAuth();
  const { data: allAccounts = [] } = useAccounts();
  const cashAccounts = useMemo(() => (allAccounts || []).filter((a: any) => a.type === 'Asset' && (a.subtype === 'Cash' || a.subtype === 'Bank' || a.name?.toLowerCase().includes('cash') || a.name?.toLowerCase().includes('petty'))), [allAccounts]);

  // Tab State
  const defaultTab = initialTab || (location.pathname.includes('/roles') ? 'roles' : 'users');
  const [activeTab, setActiveTab] = useState<'users' | 'roles'>(defaultTab);

  useEffect(() => {
    if (location.pathname.includes('/roles')) {
      setActiveTab('roles');
    } else if (location.pathname.includes('/users')) {
      setActiveTab('users');
    }
  }, [location.pathname]);

  const switchTab = (tab: 'users' | 'roles') => {
    setActiveTab(tab);
    if (tab === 'roles') {
      navigate('/admin/roles');
    } else {
      navigate('/admin/users');
    }
  };

  // User Management State
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingRoles, setLoadingRoles] = useState(true);

  // User Modals
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showEditUser, setShowEditUser] = useState<UserRecord | null>(null);
  const [showResetPw, setShowResetPw] = useState<UserRecord | null>(null);
  const [showDeleteUser, setShowDeleteUser] = useState<UserRecord | null>(null);
  const [userForm, setUserForm] = useState(emptyUserForm);
  const [newPw, setNewPw] = useState('');

  // Role Modals
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [roleForm, setRoleForm] = useState<{ id: string; name: string; description: string; permissions: string[]; isSystem?: boolean; isEdit?: boolean }>(emptyRoleForm);
  const [showDeleteRole, setShowDeleteRole] = useState<RoleRecord | null>(null);
  const [permissionSearch, setPermissionSearch] = useState('');

  // Roles View Mode & Excel Matrix State
  const [rolesViewMode, setRolesViewMode] = useState<'matrix' | 'cards'>('matrix');
  const [selectedDeptId, setSelectedDeptId] = useState<'sales' | 'stores' | 'design' | 'finance'>('sales');
  const [selectedRoleId, setSelectedRoleId] = useState<string>('crm_manager');
  const [matrixDraft, setMatrixDraft] = useState<Record<string, Partial<Record<ExcelAction, boolean>>>>({});
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Sync matrixDraft when selectedRoleId or roles change
  useEffect(() => {
    if (roles.length === 0) return;
    const target = roles.find(r => r.id === selectedRoleId) || roles[0];
    if (target) {
      if (target.id !== selectedRoleId) {
        setSelectedRoleId(target.id);
      }
      setMatrixDraft(decompilePermissionsToMatrix(target.permissions));
      setMatrixDirty(false);
    }
  }, [selectedRoleId, roles]);

  const handleSelectDept = (deptId: 'sales' | 'stores' | 'design' | 'finance') => {
    setSelectedDeptId(deptId);
    const deptPresets = EXCEL_ROLE_PRESETS.filter(p => p.department === deptId);
    if (deptPresets.length > 0 && !deptPresets.some(p => p.id === selectedRoleId)) {
      const matchingRole = roles.find(r => r.id === deptPresets[0].id);
      if (matchingRole) {
        setSelectedRoleId(matchingRole.id);
      }
    }
  };

  const toggleMatrixCell = (entityId: string, action: ExcelAction) => {
    setMatrixDraft(prev => {
      const row = prev[entityId] || {};
      return {
        ...prev,
        [entityId]: {
          ...row,
          [action]: !row[action]
        }
      };
    });
    setMatrixDirty(true);
  };

  const toggleMatrixColumn = (action: ExcelAction) => {
    const currentDept = EXCEL_DEPARTMENTS.find(d => d.id === selectedDeptId);
    if (!currentDept) return;
    const allActive = currentDept.entities.every(e => !!matrixDraft[e.id]?.[action]);
    const targetState = !allActive;

    setMatrixDraft(prev => {
      const next = { ...prev };
      for (const e of currentDept.entities) {
        next[e.id] = {
          ...(next[e.id] || {}),
          [action]: targetState
        };
      }
      return next;
    });
    setMatrixDirty(true);
  };

  const toggleMatrixRow = (entityId: string) => {
    const actions: ExcelAction[] = ['add', 'edit', 'view', 'cancel', 'delete', 'approved'];
    const row = matrixDraft[entityId] || {};
    const allActive = actions.every(a => !!row[a]);
    const targetState = !allActive;

    setMatrixDraft(prev => ({
      ...prev,
      [entityId]: {
        ...row,
        add: targetState,
        edit: targetState,
        view: targetState,
        cancel: targetState,
        delete: targetState,
        approved: targetState
      }
    }));
    setMatrixDirty(true);
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = EXCEL_ROLE_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    setMatrixDraft(prev => ({
      ...prev,
      ...preset.matrix
    }));
    setMatrixDirty(true);
    showToast('success', `Applied Excel template for "${preset.name}"`);
  };

  const handleResetMatrix = () => {
    const targetRole = roles.find(r => r.id === selectedRoleId);
    if (targetRole) {
      setMatrixDraft(decompilePermissionsToMatrix(targetRole.permissions));
      setMatrixDirty(false);
      showToast('success', 'Reset changes to saved permissions');
    }
  };

  const handleSaveMatrix = async () => {
    const targetRole = roles.find(r => r.id === selectedRoleId);
    if (!targetRole) return;
    setSavingMatrix(true);
    try {
      const compiledPerms = compileMatrixToPermissionIds(matrixDraft);
      const res = await fetch(`${API}/api/roles/${targetRole.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetRole.id,
          name: targetRole.name,
          description: targetRole.description,
          permissions: compiledPerms
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast('success', `Permissions for "${targetRole.name}" updated successfully!`);
      setMatrixDirty(false);
      await fetchRoles();
      if (currentUser?.role === targetRole.id) {
        await refreshUser();
      }
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSavingMatrix(false);
    }
  };

  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch(`${API}/api/users`);
      const data = await res.json();
      setUsers(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.error('Failed to fetch users:', e);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchRoles = async () => {
    try {
      const res = await fetch(`${API}/api/roles`);
      const data = await res.json();
      setRoles(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.error('Failed to fetch roles:', e);
    } finally {
      setLoadingRoles(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchRoles();
  }, []);

  // ---------------- USER CRUD HANDLERS ----------------
  const handleCreateUser = async () => {
    if (!userForm.name || !userForm.username || !userForm.password) {
      return showToast('error', 'All fields are required');
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast('success', `User "${userForm.name}" created successfully`);
      setShowCreateUser(false);
      setUserForm(emptyUserForm);
      fetchUsers();
      fetchRoles();
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditUser = async () => {
    if (!showEditUser) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/users/${showEditUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: showEditUser.name,
          username: showEditUser.username?.trim().toLowerCase(),
          role: showEditUser.role,
          prefix: showEditUser.prefix,
          assignedCashAccountId: showEditUser.assignedCashAccountId || null,
          maxDiscountPct: (showEditUser as any).maxDiscountPct !== undefined && (showEditUser as any).maxDiscountPct !== null && (showEditUser as any).maxDiscountPct !== '' ? Number((showEditUser as any).maxDiscountPct) : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.details || 'Failed to update user');
      showToast('success', 'User details and username updated safely');
      setShowEditUser(null);
      fetchUsers();
      fetchRoles();
      if (currentUser?.id === showEditUser.id) {
        await refreshUser();
      }
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPw = async () => {
    if (!showResetPw || !newPw) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/users/${showResetPw.id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPw })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast('success', 'Password reset successfully');
      setShowResetPw(null);
      setNewPw('');
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!showDeleteUser) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/users/${showDeleteUser.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast('success', `User "${showDeleteUser.name}" deleted`);
      setShowDeleteUser(null);
      fetchUsers();
      fetchRoles();
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------- ROLE CRUD HANDLERS ----------------
  const openNewRoleModal = () => {
    setRoleForm({
      id: '',
      name: '',
      description: '',
      permissions: [],
      isEdit: false
    });
    setPermissionSearch('');
    setShowRoleModal(true);
  };

  const openEditRoleModal = (role: RoleRecord) => {
    setRoleForm({
      id: role.id,
      name: role.name,
      description: role.description || '',
      permissions: Array.isArray(role.permissions) ? [...role.permissions] : [],
      isSystem: role.isSystem,
      isEdit: true
    });
    setPermissionSearch('');
    setShowRoleModal(true);
  };

  const openDuplicateRoleModal = (role: RoleRecord) => {
    setRoleForm({
      id: '',
      name: `${role.name} (Copy)`,
      description: `Copy of ${role.name}. ${role.description || ''}`,
      permissions: Array.isArray(role.permissions) ? [...role.permissions] : [],
      isSystem: false,
      isEdit: false
    });
    setPermissionSearch('');
    setShowRoleModal(true);
  };

  const handleSaveRole = async () => {
    if (!roleForm.name.trim()) {
      return showToast('error', 'Role name is required');
    }
    setSubmitting(true);
    try {
      const endpoint = roleForm.isEdit ? `${API}/api/roles/${roleForm.id}` : `${API}/api/roles`;
      const method = roleForm.isEdit ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: roleForm.id,
          name: roleForm.name.trim(),
          description: roleForm.description.trim(),
          permissions: roleForm.permissions
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      showToast('success', roleForm.isEdit ? `Role "${roleForm.name}" updated` : `Role "${roleForm.name}" created`);
      setShowRoleModal(false);
      fetchRoles();
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!showDeleteRole) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/roles/${showDeleteRole.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      showToast('success', `Role "${showDeleteRole.name}" deleted`);
      setShowDeleteRole(null);
      fetchRoles();
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle individual permission
  const togglePermission = (permId: string) => {
    setRoleForm(prev => {
      const exists = prev.permissions.includes(permId);
      const updated = exists 
        ? prev.permissions.filter(p => p !== permId)
        : [...prev.permissions, permId];
      return { ...prev, permissions: updated };
    });
  };

  // Toggle all permissions in a specific module
  const toggleModulePermissions = (modulePermIds: string[]) => {
    setRoleForm(prev => {
      const allSelected = modulePermIds.every(id => prev.permissions.includes(id));
      let updated: string[];
      if (allSelected) {
        updated = prev.permissions.filter(id => !modulePermIds.includes(id));
      } else {
        const set = new Set([...prev.permissions, ...modulePermIds]);
        updated = Array.from(set);
      }
      return { ...prev, permissions: updated };
    });
  };

  // Global select/deselect all
  const selectAllPermissions = () => {
    setRoleForm(prev => ({ ...prev, permissions: [...ALL_PERMISSION_IDS] }));
  };

  const deselectAllPermissions = () => {
    setRoleForm(prev => ({ ...prev, permissions: [] }));
  };

  // Filtered permission modules for modal search
  const filteredModules = useMemo(() => {
    if (!permissionSearch.trim()) return PERMISSION_MODULES;
    const q = permissionSearch.toLowerCase();
    return PERMISSION_MODULES.map(m => {
      const matchModule = m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q);
      const filteredPerms = m.permissions.filter(p => 
        matchModule || 
        p.id.toLowerCase().includes(q) || 
        p.label.toLowerCase().includes(q) || 
        p.description.toLowerCase().includes(q)
      );
      return { ...m, permissions: filteredPerms };
    }).filter(m => m.permissions.length > 0);
  }, [permissionSearch]);

  const renderRoleOptions = (currentRole?: string) => {
    const groups: { label: string; roles: RoleRecord[] }[] = [
      {
        label: 'Sales & CRM Roles',
        roles: roles.filter(r => ['crm_manager', 'sales_engineer', 'tech_sales_officer', 'sales_head', 'sales'].includes(r.id))
      },
      {
        label: 'Stores & Purchasing Roles',
        roles: roles.filter(r => ['store_keeper', 'store_assistant', 'procurement_officer', 'inventory'].includes(r.id))
      },
      {
        label: 'Engineering & Planning Roles',
        roles: roles.filter(r => ['planner', 'bom_planner', 'chief_designer', 'assistant_designer', 'cnc_programmer', 'production'].includes(r.id))
      },
      {
        label: 'Finance & Accounts Roles',
        roles: roles.filter(r => ['finance_manager', 'finance_executive', 'finance'].includes(r.id))
      },
      {
        label: 'Management & Core Roles',
        roles: roles.filter(r => ['admin', 'manager', 'hr', 'user'].includes(r.id))
      },
      {
        label: 'Custom Roles',
        roles: roles.filter(r => !['admin', 'manager', 'hr', 'user', 'crm_manager', 'sales_engineer', 'tech_sales_officer', 'sales_head', 'sales', 'store_keeper', 'store_assistant', 'procurement_officer', 'inventory', 'planner', 'bom_planner', 'chief_designer', 'assistant_designer', 'cnc_programmer', 'finance_manager', 'finance_executive'].includes(r.id))
      }
    ];

    return (
      <>
        {currentRole && !roles.some(r => r.id === currentRole) && (
          <option value={currentRole}>{currentRole}</option>
        )}
        {groups.filter(g => g.roles.length > 0).map(g => (
          <optgroup key={g.label} label={g.label}>
            {g.roles.map(r => (
              <option key={r.id} value={r.id}>
                {r.name} {r.isSystem ? '' : '(Custom)'} — {r.permissions.length} perms
              </option>
            ))}
          </optgroup>
        ))}
      </>
    );
  };

  return (
    <div className="p-6 space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 text-sm font-medium shadow-2xl border flex items-center gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200 ${
          toast.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            : 'bg-red-500/10 border-red-500/30 text-red-400'
        }`}>
          {toast.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
          {toast.msg}
        </div>
      )}

      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-theme-subtle pb-5">
        <div>
          <h1 className="text-2xl font-bold text-primary tracking-tight">Access Control & Users</h1>
          <p className="text-sm text-secondary mt-1">
            Manage system user logins and configure granular roles with permission matrices.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {activeTab === 'users' ? (
            <Button variant="primary" icon={Plus} onClick={() => { setUserForm(emptyUserForm); setShowCreateUser(true); }}>
              New User
            </Button>
          ) : (
            <Button variant="primary" icon={Plus} onClick={openNewRoleModal}>
              Create New Role
            </Button>
          )}
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-theme-subtle">
        <button
          onClick={() => switchTab('users')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
            activeTab === 'users'
              ? 'border-rex-500 text-rex-500 bg-rex-500/5'
              : 'border-transparent text-muted hover:text-primary hover:border-theme'
          }`}
        >
          <Users size={14} />
          System Users
          <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] bg-surface2 text-secondary">
            {users.length}
          </span>
        </button>

        <button
          onClick={() => switchTab('roles')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
            activeTab === 'roles'
              ? 'border-rex-500 text-rex-500 bg-rex-500/5'
              : 'border-transparent text-muted hover:text-primary hover:border-theme'
          }`}
        >
          <Shield size={14} />
          Roles & Permissions Matrix
          <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] bg-surface2 text-secondary">
            {roles.length}
          </span>
        </button>
      </div>

      {/* ======================= TAB: USERS ======================= */}
      {activeTab === 'users' && (
        <GlassCard className="p-0 overflow-hidden">
          {loadingUsers ? (
            <div className="p-12 text-center text-muted">Loading user accounts...</div>
          ) : users.length === 0 ? (
            <div className="p-12 text-center text-muted">No users found. Create the first one above.</div>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-theme-subtle bg-surface/30">
                  <th className="px-5 py-3 text-[10px] font-bold text-muted uppercase tracking-widest">User</th>
                  <th className="px-5 py-3 text-[10px] font-bold text-muted uppercase tracking-widest">Username</th>
                  <th className="px-5 py-3 text-[10px] font-bold text-muted uppercase tracking-widest">Role</th>
                  <th className="px-5 py-3 text-[10px] font-bold text-muted uppercase tracking-widest">Prefix</th>
                  <th className="px-5 py-3 text-[10px] font-bold text-muted uppercase tracking-widest">Created</th>
                  <th className="px-5 py-3 text-right text-[10px] font-bold text-muted uppercase tracking-widest">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-theme-subtle">
                {users.map(u => {
                  const roleObj = roles.find(r => r.id === u.role);
                  return (
                    <tr key={u.id} className="hover:bg-surface/30 transition-colors group">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-rex-700/20 border border-rex-700/30 flex items-center justify-center flex-shrink-0">
                            <span className="text-[11px] font-bold text-rex-400">
                              {u.name.substring(0, 2).toUpperCase()}
                            </span>
                          </div>
                          <div>
                            <p className="font-semibold text-primary text-sm">{u.name}</p>
                            {u.id === currentUser?.id && (
                              <span className="text-[9px] text-rex-500 font-bold uppercase tracking-wider">You</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-sm text-secondary">@{u.username}</td>
                      <td className="px-5 py-3.5">
                        <RoleBadge roleId={u.role} label={roleObj?.name || u.roleName || u.role} />
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-muted">
                        {u.prefix ? <span className="px-2 py-0.5 bg-surface2 border border-theme-subtle text-primary font-bold">{u.prefix}</span> : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted">
                        {new Date(u.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => setShowEditUser({ ...u })}
                            className="p-1.5 hover:bg-surface2 text-muted hover:text-primary transition-colors"
                            title="Edit User"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => { setShowResetPw(u); setNewPw(''); }}
                            className="p-1.5 hover:bg-surface2 text-muted hover:text-amber-400 transition-colors"
                            title="Reset Password"
                          >
                            <KeyRound size={13} />
                          </button>
                          {u.id !== currentUser?.id && (
                            <button
                              onClick={() => setShowDeleteUser(u)}
                              className="p-1.5 hover:bg-red-500/10 text-muted hover:text-red-500 transition-colors"
                              title="Delete User"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </GlassCard>
      )}

      {/* ======================= TAB: ROLES & PERMISSIONS ======================= */}
      {activeTab === 'roles' && (
        <div className="space-y-6">
          {/* Header & View Switcher */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-primary">Departmental Roles & Permissions</h2>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  Excel Matrix System
                </span>
              </div>
              <p className="text-xs text-secondary mt-0.5">
                Standardized access control matrix across Sales, Stores, Design, and Finance departments.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center bg-surface2 p-1 border border-theme-subtle">
                <button
                  type="button"
                  onClick={() => setRolesViewMode('matrix')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold transition-all ${
                    rolesViewMode === 'matrix'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-muted hover:text-primary'
                  }`}
                >
                  <Table size={14} />
                  Excel Matrix View
                </button>
                <button
                  type="button"
                  onClick={() => setRolesViewMode('cards')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold transition-all ${
                    rolesViewMode === 'cards'
                      ? 'bg-rex-500 text-white shadow-sm'
                      : 'text-muted hover:text-primary'
                  }`}
                >
                  <LayoutGrid size={14} />
                  Role Cards ({roles.length})
                </button>
              </div>
            </div>
          </div>

          {loadingRoles ? (
            <div className="p-12 text-center text-muted">Loading roles & permissions matrix...</div>
          ) : rolesViewMode === 'matrix' ? (
            /* ======================= EXCEL MATRIX VIEW ======================= */
            (() => {
              const currentDept = EXCEL_DEPARTMENTS.find(d => d.id === selectedDeptId) || EXCEL_DEPARTMENTS[0];
              const activeRole = roles.find(r => r.id === selectedRoleId) || roles[0];
              const totalActionsInDept = (currentDept?.entities || []).reduce((acc, entity) => {
                const row = matrixDraft[entity.id] || {};
                return acc + Object.values(row).filter(Boolean).length;
              }, 0);
              const maxActionsInDept = (currentDept?.entities?.length || 1) * 6;

              return (
                <div className="space-y-5">
                  {/* Department Navigation Tabs */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 border-b border-theme-subtle pb-3">
                    {EXCEL_DEPARTMENTS.map(dept => {
                      const isSelected = selectedDeptId === dept.id;
                      const DeptIcon = getDeptIcon(dept.id);
                      const deptRolesCount = EXCEL_ROLE_PRESETS.filter(p => p.department === dept.id).length;

                      return (
                        <button
                          key={dept.id}
                          type="button"
                          onClick={() => handleSelectDept(dept.id)}
                          className={`p-3 text-left border transition-all flex items-center justify-between ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500 text-primary shadow-sm'
                              : 'bg-surface/50 border-theme-subtle text-secondary hover:border-theme hover:bg-surface'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`p-2 border ${isSelected ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-surface2 text-muted border-theme-subtle'}`}>
                              <DeptIcon size={16} />
                            </div>
                            <div>
                              <div className={`text-xs font-bold uppercase tracking-wider ${isSelected ? 'text-emerald-400' : 'text-primary'}`}>
                                {dept.title}
                              </div>
                              <div className="text-[11px] text-muted">
                                {dept.entities.length} Modules &bull; {deptRolesCount} Roles
                              </div>
                            </div>
                          </div>
                          {isSelected && <ChevronRight size={16} className="text-emerald-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Role Selection & Matrix Toolbar */}
                  <GlassCard className="p-4 border-theme space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Left: Department Preset Roles */}
                      <div className="space-y-1.5 flex-1">
                        <div className="text-[11px] font-bold text-muted uppercase tracking-wider flex items-center gap-1.5">
                          <span>{currentDept?.title || 'Department'} Preset Roles:</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {EXCEL_ROLE_PRESETS.filter(p => p.department === selectedDeptId).map(preset => {
                            const isSelected = selectedRoleId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setSelectedRoleId(preset.id)}
                                className={`px-3 py-1.5 text-xs font-bold border transition-all flex items-center gap-1.5 ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-500/20'
                                    : 'bg-surface2 border-theme-subtle text-secondary hover:text-primary hover:border-theme'
                                }`}
                              >
                                <span>{preset.name}</span>
                              </button>
                            );
                          })}

                          {/* Global Role Selector Dropdown */}
                          <div className="flex items-center gap-1.5 ml-auto sm:ml-2">
                            <span className="text-[10px] text-muted uppercase font-semibold">Other:</span>
                            <select
                              value={selectedRoleId}
                              onChange={e => setSelectedRoleId(e.target.value)}
                              className="bg-surface border border-theme-subtle px-2.5 py-1 text-xs text-primary focus:border-emerald-500 outline-none"
                            >
                              {roles.map(r => (
                                <option key={r.id} value={r.id}>
                                  {r.name} ({r.id})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Right: Actions (Preset, Reset, Save) */}
                      <div className="flex items-center gap-2 flex-wrap self-end lg:self-center">
                        {EXCEL_ROLE_PRESETS.some(p => p.id === selectedRoleId) && (
                          <Button
                            variant="outline"
                            size="sm"
                            icon={Sparkles}
                            onClick={() => handleApplyPreset(selectedRoleId)}
                            className="text-xs text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
                            title="Load official Excel matrix template"
                          >
                            Load Template
                          </Button>
                        )}

                        {matrixDirty && (
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={RotateCcw}
                            onClick={handleResetMatrix}
                            className="text-xs text-muted hover:text-amber-400"
                            title="Discard unsaved changes"
                          >
                            Discard
                          </Button>
                        )}

                        <Button
                          variant="primary"
                          size="sm"
                          icon={Save}
                          disabled={savingMatrix}
                          onClick={handleSaveMatrix}
                          className={`text-xs ${
                            matrixDirty ? 'bg-emerald-600 hover:bg-emerald-500 text-white ring-2 ring-emerald-500/30 animate-pulse' : ''
                          }`}
                        >
                          {savingMatrix ? 'Saving Changes...' : (matrixDirty ? 'Save Changes *' : 'Saved')}
                        </Button>
                      </div>
                    </div>

                    {/* Active Role Meta Banner */}
                    {activeRole && (
                      <div className="p-3 bg-surface/60 border border-theme-subtle flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-primary text-sm">{activeRole.name}</span>
                            <RoleBadge roleId={activeRole.id} label={activeRole.id} />
                            {activeRole.isSystem ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-bold uppercase bg-surface2 border border-theme-subtle text-muted">
                                <Lock size={8} /> System
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-bold uppercase bg-rex-500/10 border border-rex-500/20 text-rex-400">
                                Custom
                              </span>
                            )}
                          </div>
                          <p className="text-secondary mt-1">{activeRole.description || 'Configured via Excel Access Matrix.'}</p>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-right">
                            <div className="text-[10px] uppercase font-bold text-muted">Granted Matrix Actions</div>
                            <div className="text-xs font-bold text-emerald-400">
                              {totalActionsInDept} / {maxActionsInDept} in this Dept
                            </div>
                          </div>
                          <div className="h-6 w-px bg-theme-subtle" />
                          <div className="text-right">
                            <div className="text-[10px] uppercase font-bold text-muted">Assigned Users</div>
                            <div className="text-xs font-bold text-primary">{activeRole.userCount ?? 0} user(s)</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </GlassCard>

                  {/* Excel Spreadsheet Grid */}
                  <GlassCard className="p-0 overflow-hidden border border-theme">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        {/* Excel Header */}
                        <thead>
                          <tr className="bg-[#107c41] text-white border-b border-[#0e6b37]">
                            <th className="py-2.5 px-3 font-bold w-12 text-center border-r border-[#158f4b]">
                              #
                            </th>
                            <th className="py-2.5 px-4 font-bold tracking-wider uppercase text-[11px] border-r border-[#158f4b]">
                              Entity / Module Description
                            </th>
                            {EXCEL_ACTIONS_LIST.map(action => (
                              <th
                                key={action.key}
                                className="py-2.5 px-3 font-bold text-center uppercase tracking-wider text-[11px] border-r border-[#158f4b] last:border-r-0 min-w-[90px]"
                              >
                                <div className="flex items-center justify-center gap-1">
                                  <span>{action.label}</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleMatrixColumn(action.key)}
                                    className="opacity-70 hover:opacity-100 p-0.5 rounded hover:bg-white/20 transition-colors"
                                    title={`Toggle all ${action.label} permissions in ${currentDept?.title || 'Department'}`}
                                  >
                                    <CheckCheck size={11} />
                                  </button>
                                </div>
                              </th>
                            ))}
                            <th className="py-2.5 px-3 font-bold text-center w-20">
                              Row
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-theme-subtle">
                          {currentDept.entities.map((entity, idx) => {
                            const row = matrixDraft[entity.id] || {};
                            const isRowActive = EXCEL_ACTIONS_LIST.some(a => !!row[a.key]);

                            return (
                              <tr
                                key={entity.id}
                                className={`hover:bg-surface2/60 transition-colors ${
                                  idx % 2 === 0 ? 'bg-surface/30' : 'bg-surface/10'
                                }`}
                              >
                                {/* Row Number */}
                                <td className="py-2.5 px-3 text-center text-muted font-mono border-r border-theme-subtle text-[11px]">
                                  {idx + 1}
                                </td>

                                {/* Entity Title */}
                                <td className="py-2.5 px-4 border-r border-theme-subtle">
                                  <div className="font-bold text-primary">{entity.name}</div>
                                  <div className="text-[10px] text-muted font-mono">{entity.id}</div>
                                </td>

                                {/* 6 Action Columns */}
                                {EXCEL_ACTIONS_LIST.map(action => {
                                  const isGranted = !!row[action.key];
                                  const hasMapping = !!(entity.permissionMap[action.key] && entity.permissionMap[action.key]!.length > 0);

                                  return (
                                    <td
                                      key={action.key}
                                      className="p-1 border-r border-theme-subtle last:border-r-0 text-center"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleMatrixCell(entity.id, action.key)}
                                        className={`w-full py-2 px-1 text-[11px] font-bold rounded flex items-center justify-center gap-1 transition-all ${
                                          isGranted
                                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                                            : 'text-muted/30 hover:bg-surface2 hover:text-muted border border-transparent'
                                        }`}
                                        title={hasMapping ? `Grants: ${entity.permissionMap[action.key]!.join(', ')}` : 'Toggle permission'}
                                      >
                                        {isGranted ? (
                                          <>
                                            <Check size={13} className="stroke-[3] text-emerald-400" />
                                            <span>YES</span>
                                          </>
                                        ) : (
                                          <span className="font-mono text-muted/30">—</span>
                                        )}
                                      </button>
                                    </td>
                                  );
                                })}

                                {/* Row Toggle */}
                                <td className="py-1 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => toggleMatrixRow(entity.id)}
                                    className="px-2 py-1 text-[10px] font-semibold text-muted hover:text-primary hover:bg-surface2 border border-theme-subtle rounded transition-colors"
                                    title="Toggle all actions for this entity"
                                  >
                                    {isRowActive ? 'Clear' : 'All'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Footer */}
                    <div className="p-3 bg-surface/80 border-t border-theme-subtle flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
                        <span>
                          Click any cell to toggle. Green <strong className="text-emerald-400">&quot;YES&quot;</strong> indicates granted authority.
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        {matrixDirty && (
                          <span className="text-amber-400 font-bold flex items-center gap-1">
                            <AlertCircle size={13} /> Unsaved changes
                          </span>
                        )}
                        <Button
                          variant="primary"
                          size="sm"
                          icon={Save}
                          disabled={savingMatrix}
                          onClick={handleSaveMatrix}
                          className="text-xs"
                        >
                          {savingMatrix ? 'Saving...' : 'Save Matrix'}
                        </Button>
                      </div>
                    </div>
                  </GlassCard>
                </div>
              );
            })()
          ) : (
            /* ======================= ROLE CARDS VIEW ======================= */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {roles.map(r => {
                const permCount = Array.isArray(r.permissions) ? r.permissions.length : 0;
                const percent = Math.round((permCount / ALL_PERMISSION_IDS.length) * 100);

                return (
                  <GlassCard key={r.id} className="p-5 flex flex-col justify-between hover:border-theme transition-all relative group">
                    <div>
                      {/* Top Role Header */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className={`w-8 h-8 flex items-center justify-center border font-bold text-xs ${getRoleBadgeStyle(r.id)}`}>
                            {r.isSystem ? <Shield size={14} /> : <Layers size={14} />}
                          </span>
                          <div>
                            <h3 className="font-bold text-primary text-sm tracking-tight">{r.name}</h3>
                            <span className="font-mono text-[10px] text-muted">ID: {r.id}</span>
                          </div>
                        </div>

                        {r.isSystem ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-surface2 border border-theme-subtle text-muted" title="System default role">
                            <Lock size={9} /> System
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-rex-500/10 border border-rex-500/20 text-rex-400">
                            Custom
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-secondary min-h-[36px] line-clamp-2 mt-2 leading-relaxed">
                        {r.description || 'No description provided.'}
                      </p>

                      {/* Permission Coverage Meter */}
                      <div className="mt-4 pt-3 border-t border-theme-subtle/60">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-muted text-[11px] font-medium">Access Rights</span>
                          <span className="font-bold text-primary text-[11px]">
                            {permCount} / {ALL_PERMISSION_IDS.length} <span className="text-muted font-normal">({percent}%)</span>
                          </span>
                        </div>
                        <div className="w-full bg-surface2 h-1.5 overflow-hidden">
                          <div 
                            className="bg-rex-500 h-full transition-all duration-300"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>

                      {/* Assigned Users Badge */}
                      <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                        <Users size={12} />
                        <span>
                          <strong className="text-primary">{r.userCount ?? 0}</strong> user(s) currently assigned
                        </span>
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="mt-5 pt-3 border-t border-theme-subtle flex items-center justify-between gap-2">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        icon={Edit2}
                        onClick={() => openEditRoleModal(r)}
                        className="text-xs flex-1 justify-center"
                      >
                        Edit Permissions
                      </Button>

                      <button
                        onClick={() => openDuplicateRoleModal(r)}
                        className="p-2 border border-theme-subtle hover:border-theme bg-surface2 hover:bg-surface text-muted hover:text-primary transition-colors"
                        title="Duplicate Role"
                      >
                        <Copy size={13} />
                      </button>

                      {!r.isSystem && (
                        <button
                          onClick={() => setShowDeleteRole(r)}
                          className="p-2 border border-theme-subtle hover:border-red-500/30 bg-surface2 hover:bg-red-500/10 text-muted hover:text-red-400 transition-colors"
                          title="Delete Role"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================= MODAL: CREATE / EDIT ROLE WITH FULL PERMISSION CHECKBOXES ======================= */}
      {showRoleModal && (
        <Modal 
          isOpen 
          size="2xl"
          className="max-w-6xl w-full"
          title={roleForm.isEdit ? `Configure Role: ${roleForm.name}` : 'Create New User Role'} 
          onClose={() => setShowRoleModal(false)}
        >
          <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
            {/* Role Metadata Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-theme-subtle">
              <div>
                <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">
                  Role Name <span className="text-rex-500">*</span>
                </label>
                <input
                  type="text"
                  value={roleForm.name}
                  onChange={e => setRoleForm({ ...roleForm, name: e.target.value })}
                  className="w-full bg-surface border border-theme-subtle px-3 py-2 text-primary text-sm focus:border-rex-500 outline-none transition-all"
                  placeholder="e.g. Workshop Supervisor"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">
                  Description
                </label>
                <input
                  type="text"
                  value={roleForm.description}
                  onChange={e => setRoleForm({ ...roleForm, description: e.target.value })}
                  className="w-full bg-surface border border-theme-subtle px-3 py-2 text-primary text-sm focus:border-rex-500 outline-none transition-all"
                  placeholder="Responsibilities and access scope"
                />
              </div>
            </div>

            {/* Permission Matrix Controls Toolbar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-surface/50 p-3 border border-theme-subtle">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-2.5 text-muted" />
                <input
                  type="text"
                  value={permissionSearch}
                  onChange={e => setPermissionSearch(e.target.value)}
                  placeholder="Filter permissions by keyword (e.g. invoice, create, approval)..."
                  className="w-full bg-surface2 border border-theme-subtle pl-9 pr-3 py-1.5 text-xs text-primary placeholder-muted focus:border-rex-500 outline-none"
                />
                {permissionSearch && (
                  <button 
                    onClick={() => setPermissionSearch('')} 
                    className="absolute right-2.5 top-2 text-muted hover:text-primary"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2">
                <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-surface2 border border-theme-subtle text-primary whitespace-nowrap shrink-0">
                  {roleForm.permissions.length} / {ALL_PERMISSION_IDS.length} Selected
                </span>
                <button
                  type="button"
                  onClick={selectAllPermissions}
                  className="px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 bg-surface hover:bg-surface2 text-primary border border-theme-subtle hover:border-rex-500 transition-colors flex items-center gap-1.5"
                >
                  <CheckCheck size={13} className="text-rex-400" />
                  Select All
                </button>
                <button
                  type="button"
                  onClick={deselectAllPermissions}
                  className="px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 bg-surface hover:bg-surface2 text-muted hover:text-red-400 border border-theme-subtle transition-colors"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Permissions Grouped by Module */}
            <div className="space-y-4">
              {filteredModules.map(module => {
                const modulePermIds = module.permissions.map(p => p.id);
                const selectedInModule = modulePermIds.filter(id => roleForm.permissions.includes(id));
                const allModuleSelected = selectedInModule.length === modulePermIds.length;
                const someModuleSelected = selectedInModule.length > 0 && !allModuleSelected;

                return (
                  <div key={module.id} className="border border-theme-subtle bg-surface/20">
                    {/* Module Header with Toggle */}
                    <div className="px-4 py-3 bg-surface/40 border-b border-theme-subtle flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={allModuleSelected}
                            ref={el => { if (el) el.indeterminate = someModuleSelected; }}
                            onChange={() => toggleModulePermissions(modulePermIds)}
                            className="w-4 h-4 text-rex-500 rounded border-theme bg-surface focus:ring-rex-500 cursor-pointer"
                          />
                          <div>
                            <span className="font-bold text-primary text-xs uppercase tracking-wide">
                              {module.name}
                            </span>
                            <p className="text-[11px] text-muted leading-tight">{module.description}</p>
                          </div>
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-[10px] font-bold border ${module.badgeColor || 'border-theme-subtle bg-surface2 text-muted'}`}>
                          {selectedInModule.length} of {modulePermIds.length} Granted
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleModulePermissions(modulePermIds)}
                          className="text-[11px] text-rex-400 hover:text-rex-300 font-semibold underline underline-offset-2 ml-1"
                        >
                          {allModuleSelected ? 'Deselect Module' : 'Select All'}
                        </button>
                      </div>
                    </div>

                    {/* Granular Permission Options (Tick Boxes) */}
                    <div className="p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {module.permissions.map(perm => {
                        const isChecked = roleForm.permissions.includes(perm.id);

                        return (
                          <label
                            key={perm.id}
                            className={`flex items-start gap-3 p-2.5 border transition-all cursor-pointer select-none ${
                              isChecked
                                ? 'bg-rex-500/5 border-rex-500/30 text-primary'
                                : 'bg-surface/30 border-theme-subtle/70 text-secondary hover:border-theme hover:bg-surface/50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => togglePermission(perm.id)}
                              className="mt-0.5 w-4 h-4 text-rex-500 rounded border-theme bg-surface focus:ring-rex-500 cursor-pointer flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <span className={`text-xs font-semibold ${isChecked ? 'text-primary' : 'text-secondary'}`}>
                                  {perm.label}
                                </span>
                              </div>
                              <p className="text-[11px] text-muted mt-0.5 leading-snug">
                                {perm.description}
                              </p>
                              <span className="inline-block mt-1 font-mono text-[9px] text-muted/70 bg-surface2/60 px-1.5 py-0.2 border border-theme-subtle">
                                {perm.id}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filteredModules.length === 0 && (
                <div className="p-8 text-center text-muted border border-theme-subtle">
                  No permissions match &quot;{permissionSearch}&quot;.
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-theme-subtle">
              <span className="text-xs text-muted">
                <strong className="text-primary">{roleForm.permissions.length}</strong> permissions will be enabled for this role.
              </span>
              <div className="flex items-center gap-3">
                <Button variant="ghost" onClick={() => setShowRoleModal(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleSaveRole} disabled={submitting}>
                  {submitting ? 'Saving...' : (roleForm.isEdit ? 'Save Changes' : 'Create Role')}
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================= MODAL: DELETE ROLE CONFIRMATION ======================= */}
      {showDeleteRole && (
        <Modal isOpen title="Delete Custom Role" onClose={() => setShowDeleteRole(null)}>
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-red-500/10 border border-red-500/20">
              <AlertCircle size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-secondary">
                <p>Are you sure you want to delete the role <span className="font-bold text-primary">&quot;{showDeleteRole.name}&quot;</span>?</p>
                {(showDeleteRole.userCount ?? 0) > 0 && (
                  <p className="mt-2 text-red-400 font-semibold text-xs">
                    Warning: There are {showDeleteRole.userCount} user(s) currently assigned to this role. You must reassign them before deleting this role.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="ghost" onClick={() => setShowDeleteRole(null)}>
                Cancel
              </Button>
              <button
                onClick={handleDeleteRole}
                disabled={submitting || (showDeleteRole.userCount ?? 0) > 0}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition-colors disabled:opacity-50"
              >
                {submitting ? 'Deleting...' : 'Yes, Delete Role'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================= MODAL: CREATE USER ======================= */}
      {showCreateUser && (
        <Modal isOpen title="Create New System User" onClose={() => setShowCreateUser(false)}>
          <div className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Full Name</label>
              <input
                type="text"
                value={userForm.name}
                onChange={e => setUserForm({ ...userForm, name: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all"
                placeholder="e.g. Kamal Perera"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">User Prefix (Max 5 chars)</label>
              <input
                type="text"
                value={userForm.prefix}
                onChange={e => setUserForm({ ...userForm, prefix: e.target.value.toUpperCase() })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all uppercase"
                placeholder="e.g. KP"
                maxLength={5}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Username</label>
              <input
                type="text"
                value={userForm.username}
                onChange={e => setUserForm({ ...userForm, username: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all"
                placeholder="e.g. kamal.perera"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Assigned Role</label>
              <select
                value={userForm.role}
                onChange={e => setUserForm({ ...userForm, role: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all font-medium"
              >
                {roles.length === 0 ? (
                  <option value="user">Standard User</option>
                ) : (
                  renderRoleOptions(userForm.role)
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Assigned Petty Cash Account (Mobile & Staff)</label>
              <select
                value={userForm.assignedCashAccountId || ''}
                onChange={e => setUserForm({ ...userForm, assignedCashAccountId: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all font-medium"
              >
                <option value="">-- None (Default Main Petty Cash: 1110) --</option>
                {cashAccounts.map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} (Bal: Rs. {Number(a.balance || 0).toLocaleString()})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-muted mt-1 leading-snug">
                Assign a dedicated sub-petty cash ledger account for this user's mobile vouchers.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Max Quotation Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={userForm.maxDiscountPct}
                onChange={e => setUserForm({ ...userForm, maxDiscountPct: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all font-mono"
                placeholder="Leave blank for role default (Admin 100%, Staff 10%)"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Initial Password</label>
              <input
                type="password"
                value={userForm.password}
                onChange={e => setUserForm({ ...userForm, password: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all"
                placeholder="Set a secure password"
              />
            </div>
            <div className="flex justify-end gap-3 pt-3">
              <Button variant="ghost" onClick={() => setShowCreateUser(false)}>Cancel</Button>
              <Button variant="primary" onClick={handleCreateUser} disabled={submitting}>
                {submitting ? 'Creating...' : 'Create User'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================= MODAL: EDIT USER ======================= */}
      {showEditUser && (
        <Modal isOpen title={`Edit User — ${showEditUser.name}`} onClose={() => setShowEditUser(null)}>
          <div className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Full Name</label>
              <input
                type="text"
                value={showEditUser.name}
                onChange={e => setShowEditUser({ ...showEditUser, name: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Username</label>
              <input
                type="text"
                value={showEditUser.username || ''}
                onChange={e => setShowEditUser({ ...showEditUser, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm font-mono focus:border-rex-500 outline-none transition-all"
                placeholder="e.g. kasun.p"
              />
              <p className="text-[11px] text-muted mt-1 leading-snug">
                Used for system login. All existing documents, quotes, orders, and ledger movements created by this user will be safely preserved.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">User Prefix</label>
              <input
                type="text"
                value={showEditUser.prefix || ''}
                onChange={e => setShowEditUser({ ...showEditUser, prefix: e.target.value.toUpperCase() })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all uppercase"
                placeholder="e.g. KP"
                maxLength={5}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Assigned Role</label>
              <select
                value={showEditUser.role}
                onChange={e => setShowEditUser({ ...showEditUser, role: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all font-medium"
              >
                {roles.length === 0 ? (
                  <option value={showEditUser.role}>{showEditUser.roleName || showEditUser.role}</option>
                ) : (
                  renderRoleOptions(showEditUser.role)
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Assigned Petty Cash Account (Mobile & Staff)</label>
              <select
                value={showEditUser.assignedCashAccountId || ''}
                onChange={e => setShowEditUser({ ...showEditUser, assignedCashAccountId: e.target.value })}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all font-medium"
              >
                <option value="">-- None (Default Main Petty Cash: 1110) --</option>
                {cashAccounts.map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} (Bal: Rs. {Number(a.balance || 0).toLocaleString()})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-muted mt-1 leading-snug">
                Assign a dedicated sub-petty cash ledger account for this user's mobile vouchers.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">Max Quotation Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={(showEditUser as any).maxDiscountPct ?? ''}
                onChange={e => setShowEditUser({ ...showEditUser, maxDiscountPct: e.target.value } as any)}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all font-mono"
                placeholder="Leave blank for role default (Admin 100%, Staff 10%)"
              />
            </div>
            <div className="flex justify-end gap-3 pt-3">
              <Button variant="ghost" onClick={() => setShowEditUser(null)}>Cancel</Button>
              <Button variant="primary" onClick={handleEditUser} disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================= MODAL: RESET PASSWORD ======================= */}
      {showResetPw && (
        <Modal isOpen title={`Reset Password — ${showResetPw.name}`} onClose={() => setShowResetPw(null)}>
          <div className="p-6 space-y-4">
            <p className="text-sm text-secondary">
              Set a new password for <span className="font-semibold text-primary">@{showResetPw.username}</span>.
            </p>
            <div>
              <label className="block text-xs font-bold text-muted mb-1.5 uppercase tracking-wider">New Password</label>
              <input
                type="password"
                value={newPw}
                onChange={e => setNewPw(e.target.value)}
                className="w-full bg-surface border border-theme-subtle px-3 py-2.5 text-primary text-sm focus:border-rex-500 outline-none transition-all"
                placeholder="Enter new password"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-3 pt-3">
              <Button variant="ghost" onClick={() => setShowResetPw(null)}>Cancel</Button>
              <Button variant="primary" onClick={handleResetPw} disabled={submitting || !newPw}>
                {submitting ? 'Resetting...' : 'Reset Password'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================= MODAL: DELETE USER ======================= */}
      {showDeleteUser && (
        <Modal isOpen title="Delete User" onClose={() => setShowDeleteUser(null)}>
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-red-500/10 border border-red-500/20">
              <AlertCircle size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-secondary">
                Delete user <span className="font-bold text-primary">{showDeleteUser.name}</span> (@{showDeleteUser.username})?
                This cannot be undone.
              </p>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="ghost" onClick={() => setShowDeleteUser(null)}>Cancel</Button>
              <button
                onClick={handleDeleteUser}
                disabled={submitting}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition-colors disabled:opacity-50"
              >
                {submitting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
export default UserManagement;
