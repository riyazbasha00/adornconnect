import React, { useState, useEffect, useCallback } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import {
  erpLogin,
  erpVerifySession,
  erpLogout,
  erpChangePassword,
  fetchErpUsers,
  createErpUser,
  updateErpUser,
  deleteErpUser
} from '../api';
import ErpSalesOrders from '../components/ErpSalesOrders';
import ErpDayActivities from '../components/ErpDayActivities';
import DigitalSignaturePad from '../components/DigitalSignaturePad';
import ErpSoFormatSettings from '../components/ErpSoFormatSettings';
import './ErpLogin.css';

const TOKEN_KEY = 'adorn_erp_token';

function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
}

function storeToken(token, remember) {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (remember) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.setItem(TOKEN_KEY, token);
  }
}

function clearStoredToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

function isSuperAdminUser(user) {
  if (!user) return false;
  return user.role === 'Super Admin' || (user.username || '').toLowerCase() === 'admin';
}

export default function ErpLogin() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [checkingSession, setCheckingSession] = useState(true);
  const [token, setToken] = useState('');
  const [user, setUser] = useState(null);

  // Left sidebar navigation state
  const [activeNav, setActiveNav] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdStatus, setPwdStatus] = useState({ type: '', text: '' });
  const [pwdSaving, setPwdSaving] = useState(false);

  // Super Admin user management state
  const [erpUsers, setErpUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPwd, setShowNewUserPwd] = useState(false);
  const [newUserRole, setNewUserRole] = useState('User');
  const [newUserDept, setNewUserDept] = useState('Operations');
  const [userCreateMsg, setUserCreateMsg] = useState({ type: '', text: '' });
  const [creatingUser, setCreatingUser] = useState(false);

  const loadErpUsers = useCallback(async (authToken, authUser) => {
    if (!authToken || !isSuperAdminUser(authUser)) {
      setErpUsers([]);
      return;
    }
    setUsersLoading(true);
    try {
      const res = await fetchErpUsers(authToken);
      if (res && Array.isArray(res.users)) {
        setErpUsers(res.users);
      }
    } catch {
      setErpUsers([]);
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    const existing = getStoredToken();
    if (!existing) {
      setCheckingSession(false);
      return;
    }
    erpVerifySession(existing)
      .then((res) => {
        if (res && res.ok && res.user) {
          setToken(existing);
          setUser(res.user);
          setActiveNav(isSuperAdminUser(res.user) ? 'users' : 'sales-orders');
          loadErpUsers(existing, res.user);
        } else {
          clearStoredToken();
        }
      })
      .catch(() => {
        clearStoredToken();
      })
      .finally(() => {
        setCheckingSession(false);
      });
  }, [loadErpUsers]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await erpLogin(username.trim(), password);
      if (res && res.ok && res.token && res.user) {
        storeToken(res.token, rememberMe);
        setToken(res.token);
        setUser(res.user);
        setActiveNav(isSuperAdminUser(res.user) ? 'users' : 'sales-orders');
        setPassword('');
        loadErpUsers(res.token, res.user);
      } else {
        setError('Invalid login response from server.');
      }
    } catch (err) {
      setError(err.message || 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await erpLogout(token);
    } catch {
      // Ignore network errors during logout cleanup
    }
    clearStoredToken();
    setToken('');
    setUser(null);
    setActiveNav('');
    setSidebarOpen(false);
    setErpUsers([]);
    setUsername('');
    setPassword('');
    setError('');
    setUserCreateMsg({ type: '', text: '' });
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdStatus({ type: '', text: '' });
    if (!currentPassword || !newPassword) {
      setPwdStatus({ type: 'error', text: 'Please fill out all password fields.' });
      return;
    }
    if (newPassword.length < 4) {
      setPwdStatus({ type: 'error', text: 'New password must be at least 4 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdStatus({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }

    setPwdSaving(true);
    try {
      const res = await erpChangePassword(token, currentPassword, newPassword);
      setPwdStatus({ type: 'success', text: res.message || 'Password updated successfully.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwdStatus({ type: 'error', text: err.message || 'Failed to update password.' });
    } finally {
      setPwdSaving(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setUserCreateMsg({ type: '', text: '' });
    if (!newUserName.trim() || !newUserUsername.trim() || !newUserPassword) {
      setUserCreateMsg({ type: 'error', text: 'Name, username, and password are required.' });
      return;
    }

    setCreatingUser(true);
    try {
      const res = await createErpUser(token, {
        fullName: newUserName.trim(),
        username: newUserUsername.trim(),
        password: newUserPassword,
        role: newUserRole,
        department: newUserDept
      });
      if (res && res.ok && res.user) {
        setErpUsers((prev) => [...prev, res.user]);
        setUserCreateMsg({
          type: 'success',
          text: `User "${res.user.fullName}" (@${res.user.username}) created and ready for login.`
        });
        setNewUserName('');
        setNewUserUsername('');
        setNewUserPassword('');
        setNewUserRole('User');
      }
    } catch (err) {
      setUserCreateMsg({ type: 'error', text: err.message || 'Failed to create user.' });
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleActive = async (targetUser) => {
    setUserCreateMsg({ type: '', text: '' });
    try {
      const res = await updateErpUser(token, targetUser.id, { active: targetUser.active === false });
      if (res && res.ok && res.user) {
        setErpUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.user : u)));
      }
    } catch (err) {
      setUserCreateMsg({ type: 'error', text: err.message || 'Failed to update user status.' });
    }
  };

  const handleDeleteUser = async (targetUser) => {
    setUserCreateMsg({ type: '', text: '' });
    if (!window.confirm(`Delete ERP user "${targetUser.fullName}" (@${targetUser.username})?`)) {
      return;
    }
    try {
      await deleteErpUser(token, targetUser.id);
      setErpUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
      setUserCreateMsg({ type: 'success', text: `User @${targetUser.username} removed.` });
    } catch (err) {
      setUserCreateMsg({ type: 'error', text: err.message || 'Failed to delete user.' });
    }
  };

  if (checkingSession) {
    return (
      <div className="erp-portal-shell">
        <Helmet>
          <title>ADORN ERP — Sign In</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        <div className="erp-loading-card">
          <div className="erp-spinner"></div>
          <p>Verifying ERP session...</p>
        </div>
      </div>
    );
  }

  if (user) {
    const superAdmin = isSuperAdminUser(user);
    const navItems = superAdmin
      ? [
          { id: 'users', label: 'User Management', icon: 'fa-users-cog' },
          { id: 'so-format', label: 'Sales Order Format', icon: 'fa-hashtag' },
          { id: 'day-activities', label: 'Day Activities', icon: 'fa-calendar-check' },
          { id: 'overview', label: 'Account Overview', icon: 'fa-th-large' },
          { id: 'security', label: 'Change Password', icon: 'fa-key' }
        ]
      : [
          { id: 'sales-orders', label: 'Sales Orders', icon: 'fa-file-invoice' },
          { id: 'day-activities', label: 'Day Activities', icon: 'fa-calendar-check' },
          { id: 'overview', label: 'My Account', icon: 'fa-user-circle' },
          { id: 'security', label: 'Change Password', icon: 'fa-key' }
        ];

    const currentSection = navItems.find((n) => n.id === activeNav) || navItems[0];

    const selectNav = (id) => {
      setActiveNav(id);
      setSidebarOpen(false);
    };

    return (
      <div className="erp-layout-shell">
        <Helmet>
          <title>{superAdmin ? 'ADORN ERP — Super Admin' : 'ADORN ERP — Sales Orders'}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>

        {sidebarOpen && (
          <div className="erp-sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
        )}

        {/* Left Side Navbar */}
        <aside className={`erp-sidebar ${sidebarOpen ? 'open' : ''}`}>
          <div className="erp-sidebar-top">
            <div className="erp-ws-brand">
              <div className="erp-brand-mark">
                <i className="fas fa-cubes"></i>
              </div>
              <div>
                <strong>ADORN ERP</strong>
                <span>{superAdmin ? 'Super Admin Console' : 'Enterprise Portal'}</span>
              </div>
            </div>
            <button
              type="button"
              className="erp-sidebar-close"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
            >
              <i className="fas fa-times"></i>
            </button>
          </div>

          <div className="erp-sidebar-nav-wrap">
            <span className="erp-nav-group-label">Navigation</span>
            <nav className="erp-sidebar-nav" aria-label="ERP Navigation">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`erp-nav-item ${currentSection.id === item.id ? 'active' : ''}`}
                  onClick={() => selectNav(item.id)}
                >
                  <i className={`fas ${item.icon}`}></i>
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>

            <span className="erp-nav-group-label" style={{ marginTop: 22 }}>Shortcuts</span>
            <nav className="erp-sidebar-nav">
              <Link to="/" className="erp-nav-item erp-nav-link">
                <i className="fas fa-globe"></i>
                <span>Main Website</span>
              </Link>
            </nav>
          </div>

          <div className="erp-sidebar-footer">
            <div className="erp-sidebar-user">
              <div className="erp-avatar">
                {(user.fullName || user.username || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="erp-ws-user-meta">
                <strong>{user.fullName || user.username}</strong>
                <span>{superAdmin ? 'Super Admin' : user.role || 'User'} &bull; @{user.username}</span>
              </div>
            </div>
            <button type="button" className="erp-sidebar-logout" onClick={handleLogout}>
              <i className="fas fa-sign-out-alt"></i>
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Main Right Content Area */}
        <div className="erp-shell-content">
          <header className="erp-topbar">
            <div className="erp-topbar-left">
              <button
                type="button"
                className="erp-menu-toggle"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation"
              >
                <i className="fas fa-bars"></i>
              </button>
              <div className="erp-topbar-title">
                <i className={`fas ${currentSection.icon}`}></i>
                <h1>{currentSection.label}</h1>
              </div>
            </div>

            <div className="erp-topbar-right">
              <div className="erp-ws-status-pill">
                <span className="erp-dot-live"></span> Session Active
              </div>
              {superAdmin && (
                <div className="erp-ws-super-pill">
                  <i className="fas fa-crown"></i> Super Admin
                </div>
              )}
            </div>
          </header>

          <main className="erp-ws-main">
            <div className="erp-ws-stack">
              {currentSection.id === 'sales-orders' && !superAdmin && (
                <ErpSalesOrders token={token} currentUser={user} />
              )}

              {currentSection.id === 'day-activities' && (
                <ErpDayActivities token={token} currentUser={user} />
              )}

              {currentSection.id === 'so-format' && superAdmin && (
                <ErpSoFormatSettings token={token} />
              )}

              {currentSection.id === 'users' && superAdmin && (
                <section className="erp-admin-panel">
                  <div className="erp-panel-head">
                    <div>
                      <span className="erp-eyebrow">SUPER ADMIN USER MANAGEMENT</span>
                      <h2>Create New ERP User</h2>
                      <p>Add a user with Name, Username, and Password so they can sign in at /erplogin.</p>
                    </div>
                    <span className="erp-count-badge">
                      <i className="fas fa-users"></i> {erpUsers.length} Total {erpUsers.length === 1 ? 'User' : 'Users'}
                    </span>
                  </div>

                  {userCreateMsg.text && (
                    <div className={`erp-alert ${userCreateMsg.type === 'success' ? 'erp-alert-success' : 'erp-alert-error'}`}>
                      <i className={`fas fa-${userCreateMsg.type === 'success' ? 'check-circle' : 'exclamation-circle'}`}></i>
                      <span>{userCreateMsg.text}</span>
                    </div>
                  )}

                  <form className="erp-create-user-form" onSubmit={handleCreateUser}>
                    <div className="erp-create-grid">
                      <div className="erp-field">
                        <label htmlFor="new-user-name">Full Name *</label>
                        <input
                          id="new-user-name"
                          type="text"
                          placeholder="e.g. Tariq Al Nuaimi"
                          value={newUserName}
                          onChange={(e) => setNewUserName(e.target.value)}
                          disabled={creatingUser}
                          required
                        />
                      </div>

                      <div className="erp-field">
                        <label htmlFor="new-user-username">Username *</label>
                        <input
                          id="new-user-username"
                          type="text"
                          placeholder="e.g. tariq.erp"
                          value={newUserUsername}
                          onChange={(e) => setNewUserUsername(e.target.value)}
                          disabled={creatingUser}
                          required
                        />
                      </div>

                      <div className="erp-field">
                        <label htmlFor="new-user-password">Password *</label>
                        <div className="erp-inline-pwd">
                          <input
                            id="new-user-password"
                            type={showNewUserPwd ? 'text' : 'password'}
                            placeholder="Min. 4 characters"
                            value={newUserPassword}
                            onChange={(e) => setNewUserPassword(e.target.value)}
                            disabled={creatingUser}
                            required
                          />
                          <button
                            type="button"
                            className="erp-eye-btn"
                            onClick={() => setShowNewUserPwd((v) => !v)}
                            aria-label={showNewUserPwd ? 'Hide password' : 'Show password'}
                          >
                            <i className={`fas fa-${showNewUserPwd ? 'eye-slash' : 'eye'}`}></i>
                          </button>
                        </div>
                      </div>

                      <div className="erp-field">
                        <label htmlFor="new-user-role">Role</label>
                        <select
                          id="new-user-role"
                          value={newUserRole}
                          onChange={(e) => setNewUserRole(e.target.value)}
                          disabled={creatingUser}
                        >
                          <option value="User">User</option>
                          <option value="Staff">Staff</option>
                          <option value="Manager">Manager</option>
                          <option value="Super Admin">Super Admin</option>
                        </select>
                      </div>

                      <div className="erp-field">
                        <label htmlFor="new-user-dept">Department</label>
                        <input
                          id="new-user-dept"
                          type="text"
                          placeholder="e.g. Operations"
                          value={newUserDept}
                          onChange={(e) => setNewUserDept(e.target.value)}
                          disabled={creatingUser}
                        />
                      </div>

                      <div className="erp-field erp-create-submit-wrap">
                        <button type="submit" className="erp-login-btn erp-create-btn" disabled={creatingUser}>
                          {creatingUser ? 'Creating...' : (
                            <>
                              <i className="fas fa-user-plus"></i> Create User
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>

                  <div className="erp-users-table-wrap">
                    <h3>Registered ERP Accounts</h3>
                    {usersLoading ? (
                      <p className="erp-muted">Loading accounts...</p>
                    ) : (
                      <div className="erp-table-scroll">
                        <table className="erp-users-table">
                          <thead>
                            <tr>
                              <th>Name</th>
                              <th>Username</th>
                              <th>Role</th>
                              <th>Department</th>
                              <th>Status</th>
                              <th>Last Login</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {erpUsers.map((u) => {
                              const isRoot = (u.username || '').toLowerCase() === 'admin';
                              const isActive = u.active !== false;
                              return (
                                <tr key={u.id}>
                                  <td>
                                    <strong>{u.fullName}</strong>
                                    <span className="erp-table-id">{u.id}</span>
                                  </td>
                                  <td className="erp-mono">@{u.username}</td>
                                  <td>
                                    <span className={`erp-role-tag ${u.role === 'Super Admin' ? 'is-super' : ''}`}>
                                      {u.role}
                                    </span>
                                  </td>
                                  <td>{u.department || 'General'}</td>
                                  <td>
                                    <span className={`erp-status-tag ${isActive ? 'is-active' : 'is-disabled'}`}>
                                      {isActive ? 'Active' : 'Disabled'}
                                    </span>
                                  </td>
                                  <td className="erp-date-cell">
                                    {u.lastLogin ? new Date(u.lastLogin).toLocaleString() : 'Never'}
                                  </td>
                                  <td>
                                    {isRoot ? (
                                      <span className="erp-protected-tag">Primary</span>
                                    ) : (
                                      <div className="erp-row-actions">
                                        <button
                                          type="button"
                                          className="erp-act-btn"
                                          onClick={() => handleToggleActive(u)}
                                          title={isActive ? 'Disable account' : 'Enable account'}
                                        >
                                          {isActive ? 'Disable' : 'Enable'}
                                        </button>
                                        <button
                                          type="button"
                                          className="erp-act-btn erp-act-del"
                                          onClick={() => handleDeleteUser(u)}
                                          title="Delete user"
                                        >
                                          <i className="fas fa-trash-alt"></i>
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {currentSection.id === 'overview' && (
                <div className="erp-ws-welcome-card">
                  <div className="erp-ws-top-badges">
                    <div className="erp-ws-status-pill">
                      <span className="erp-dot-live"></span> Authenticated Session Active
                    </div>
                    {superAdmin && (
                      <div className="erp-ws-super-pill">
                        <i className="fas fa-crown"></i> Super Admin Access
                      </div>
                    )}
                  </div>
                  <h1>Welcome, {user.fullName || user.username}</h1>
                  <p className="erp-ws-subtitle">
                    {superAdmin
                      ? 'You are signed in as Super Admin. Switch to User Management from the left menu to add or manage ERP users.'
                      : 'You are signed in to the ADORN ERP Portal. Use the left menu to manage Sales Orders or update your password.'}
                  </p>

                  <div className="erp-ws-details-grid">
                    <div className="erp-ws-detail">
                      <span className="erp-detail-label">Name</span>
                      <strong>{user.fullName || user.username}</strong>
                    </div>
                    <div className="erp-ws-detail">
                      <span className="erp-detail-label">Username</span>
                      <strong>@{user.username}</strong>
                    </div>
                    <div className="erp-ws-detail">
                      <span className="erp-detail-label">Role</span>
                      <strong>{superAdmin ? 'Super Admin' : user.role || 'User'}</strong>
                    </div>
                    <div className="erp-ws-detail">
                      <span className="erp-detail-label">Account ID</span>
                      <strong>{user.id}</strong>
                    </div>
                  </div>

                  <DigitalSignaturePad token={token} user={user} onUserUpdated={setUser} />
                </div>
              )}

              {currentSection.id === 'security' && (
                <div className="erp-ws-welcome-card">
                  <span className="erp-eyebrow">ACCOUNT SECURITY</span>
                  <h2>Update My Password</h2>
                  <p className="erp-ws-subtitle" style={{ marginBottom: 20 }}>
                    Change your login password for <strong>@{user.username}</strong>.
                  </p>

                  <form onSubmit={handleChangePassword}>
                    {pwdStatus.text && (
                      <div className={`erp-alert ${pwdStatus.type === 'success' ? 'erp-alert-success' : 'erp-alert-error'}`}>
                        <i className={`fas fa-${pwdStatus.type === 'success' ? 'check-circle' : 'exclamation-circle'}`}></i>
                        <span>{pwdStatus.text}</span>
                      </div>
                    )}
                    <div className="erp-pwd-grid">
                      <div className="erp-field">
                        <label htmlFor="erp-cur-pwd">Current Password</label>
                        <input
                          id="erp-cur-pwd"
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Current password"
                          required
                        />
                      </div>
                      <div className="erp-field">
                        <label htmlFor="erp-new-pwd">New Password</label>
                        <input
                          id="erp-new-pwd"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Min. 4 characters"
                          required
                        />
                      </div>
                      <div className="erp-field">
                        <label htmlFor="erp-conf-pwd">Confirm New Password</label>
                        <input
                          id="erp-conf-pwd"
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat new password"
                          required
                        />
                      </div>
                    </div>
                    <button type="submit" className="erp-login-btn erp-pwd-save-btn" disabled={pwdSaving}>
                      {pwdSaving ? 'Updating...' : 'Save New Password'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="erp-portal-shell">
      <Helmet>
        <title>ADORN ERP — Login</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="erp-bg-glow erp-glow-1"></div>
      <div className="erp-bg-glow erp-glow-2"></div>

      <div className="erp-login-card">
        <div className="erp-login-header">
          <div className="erp-logo-badge">
            <i className="fas fa-cubes"></i>
          </div>
          <span className="erp-eyebrow">ADORN INFORMATION TECHNOLOGY SYSTEMS</span>
          <h1>ERP Portal Login</h1>
          <p>Sign in with your username and password to continue.</p>
        </div>

        {error && (
          <div className="erp-alert erp-alert-error" role="alert">
            <i className="fas fa-exclamation-circle"></i>
            <span>{error}</span>
          </div>
        )}

        <form className="erp-login-form" onSubmit={handleLogin} noValidate>
          <div className="erp-field">
            <label htmlFor="erp-username">Username</label>
            <div className="erp-input-wrap">
              <i className="fas fa-user erp-input-icon"></i>
              <input
                id="erp-username"
                name="username"
                type="text"
                autoComplete="username"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={submitting}
                autoFocus
                required
              />
            </div>
          </div>

          <div className="erp-field">
            <label htmlFor="erp-password">Password</label>
            <div className="erp-input-wrap">
              <i className="fas fa-lock erp-input-icon"></i>
              <input
                id="erp-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                className="erp-eye-btn"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                <i className={`fas fa-${showPassword ? 'eye-slash' : 'eye'}`}></i>
              </button>
            </div>
          </div>

          <div className="erp-form-options">
            <label className="erp-remember">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                disabled={submitting}
              />
              <span>Keep me signed in</span>
            </label>
          </div>

          <button type="submit" className="erp-login-btn" disabled={submitting}>
            {submitting ? (
              <>
                <span className="erp-btn-spinner"></span>
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <i className="fas fa-sign-in-alt"></i>
                <span>Login</span>
              </>
            )}
          </button>
        </form>

        <div className="erp-login-footer">
          <span>Protected by ADORN Enterprise Auth</span>
          <Link to="/" className="erp-back-link">
            <i className="fas fa-arrow-left"></i> Back to adornconnect.com
          </Link>
        </div>
      </div>
    </div>
  );
}
