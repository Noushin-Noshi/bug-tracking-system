import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import './i18n';
import API from './api';
import { captureBrowserContext } from './utils/contextCapture';
import {
  Bug, Globe, Moon, Sun, Sparkles, LogOut, Plus, FolderKanban,
  LayoutDashboard, Kanban, Flame, Trophy, Search, AlertCircle, Clock,
  CheckCircle2, ArrowRight, ShieldCheck, Users, X, Activity, Layers,
  Command, PanelLeftClose, PanelLeftOpen, ChevronRight, Zap, Terminal,
  Crown, Medal, Monitor, Cpu, Filter, Check, Bell, Share2, History, Loader2, Copy
} from 'lucide-react';

export default function App() {
  const { t, i18n } = useTranslation();
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });

  const [darkMode, setDarkMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [showReportModal, setShowReportModal] = useState(false);
  const [showCmdPalette, setShowCmdPalette] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [selectedBug, setSelectedBug] = useState(null);
  const [severityFilter, setSeverityFilter] = useState('All');

  // New Collaborative & AI States
  const [notifications, setNotifications] = useState([]);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [aiFixResult, setAiFixResult] = useState(null);
  const [aiFixLoading, setAiFixLoading] = useState(false);
  const [bugHistory, setBugHistory] = useState([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const [projectsList, setProjectsList] = useState([]);
  const [projectId, setProjectId] = useState(() => Number(localStorage.getItem('activeProjectId')) || null);

  const [projectName, setProjectName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('Developer');

  const [bugs, setBugs] = useState([]);
  const [search, setSearch] = useState('');
  const [leaderboard, setLeaderboard] = useState([]);
  const [analytics, setAnalytics] = useState({ heatmap: [], states: [] });

  const [form, setForm] = useState({
    title: '', description: '', steps: '', expected: '', actual: '',
    module: 'Auth', severity: 'Medium', priority: 'Normal', context: null
  });
  const [aiHint, setAiHint] = useState(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCmdPalette(prev => !prev);
      }
      if (e.key === 'Escape') {
        setShowCmdPalette(false);
        setShowReportModal(false);
        setSelectedBug(null);
        setShowNotifDropdown(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (projectId) {
      localStorage.setItem('activeProjectId', String(projectId));
    }
  }, [projectId]);

  useEffect(() => {
    if (user) {
      fetchUserProjects();
      fetchNotifications();
    }
  }, [user]);

  useEffect(() => {
    if (user && projectId) {
      fetchProjectData();
    }
  }, [user, projectId, search]);

  useEffect(() => {
    if (selectedBug && projectId) {
      setAiFixResult(null);
      setCopiedLink(false);
      fetchBugHistory(selectedBug.id);
    } else {
      setBugHistory([]);
    }
  }, [selectedBug?.id, projectId]);

  const fetchNotifications = async () => {
    try {
      const { data } = await API.get('/notifications');
      setNotifications(Array.isArray(data) ? data : []);
    } catch {
      setNotifications([]);
    }
  };

  const handleMarkNotificationsRead = async () => {
    const unread = notifications.filter(n => !n.is_read && n.id);
    try {
      await Promise.all(unread.map(n => API.patch(`/notifications/${n.id}/read`)));
    } catch {
      // Fallback UI update
    }
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  const fetchBugHistory = async (bugId) => {
    try {
      const { data } = await API.get(`/bugs/${bugId}/timeline`);
      setBugHistory(Array.isArray(data) ? data : []);
    } catch {
      setBugHistory([]);
    }
  };

  const handleGenerateAIFix = async () => {
    if (!selectedBug || !projectId) return;
    setAiFixLoading(true);
    setAiFixResult(null);
    try {
      const { data } = await API.post(`/bugs/${selectedBug.id}/ai-fix`);
      setAiFixResult(data.suggestion || data.fix || JSON.stringify(data));
    } catch (err) {
      setAiFixResult(
        `⚠️ AI Fix Error: ${err.response?.data?.error || err.message || 'Could not reach AI service. Check GEMINI_API_KEY in Render.'}`
      );
    } finally {
      setAiFixLoading(false);
    }
  };

  const handleShareBug = () => {
    if (!selectedBug) return;
    const shareUrl = `${window.location.origin}/?sharedBug=${selectedBug.id}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const fetchUserProjects = async () => {
    try {
      const { data } = await API.get('/auth/projects');
      setProjectsList(data);
      if (data.length > 0) {
        const savedId = Number(localStorage.getItem('activeProjectId'));
        const validSaved = data.find(p => p.id === savedId);
        setProjectId(validSaved ? validSaved.id : data[data.length - 1].id);
      } else {
        setActiveTab('projects');
      }
    } catch (err) {
      console.error('Fetch projects error:', err.response?.data || err.message);
    }
  };

  const fetchProjectData = async () => {
    try {
      const [bugsRes, lbRes, anRes] = await Promise.all([
        API.get(`/projects/${projectId}/bugs`, { params: { q: search } }),
        API.get(`/projects/${projectId}/leaderboard`),
        API.get(`/projects/${projectId}/analytics`)
      ]);
      setBugs(bugsRes.data);
      setLeaderboard(lbRes.data);
      setAnalytics(anRes.data);

      if (selectedBug) {
        const updated = bugsRes.data.find(item => item.id === selectedBug.id);
        if (updated) setSelectedBug(updated);
      }

      const me = lbRes.data.find(m => m.id === user.id);
      if (me && (me.points !== user.points || me.level !== user.level)) {
        const updatedUser = { ...user, points: me.points, level: me.level };
        setUser(updatedUser);
        localStorage.setItem('user', JSON.stringify(updatedUser));
      }
    } catch (err) {
      console.error('Project fetch error:', err.response?.data || err.message);
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    try {
      const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
      const { data } = await API.post(endpoint, authForm);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
    } catch (err) {
      alert(err.response?.data?.error || 'Authentication failed');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setProjectsList([]);
    setBugs([]);
    setNotifications([]);
  };

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!projectName.trim()) return;
    try {
      const { data } = await API.post('/auth/projects', { name: projectName, description: 'CSE 417 Project' });
      setProjectsList(prev => [...prev, data]);
      setProjectId(data.id);
      setProjectName('');
      setActiveTab('overview');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to create project');
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!projectId) return alert('Please create or select a project first.');
    try {
      await API.post(`/auth/projects/${projectId}/invite`, { email: inviteEmail, role: inviteRole });
      setInviteEmail('');
      alert(`Member invited as ${inviteRole}!`);
      fetchNotifications();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to invite member');
    }
  };

  const handleTitleChange = async (val) => {
    setForm({ ...form, title: val });
    if (val.length > 3 && projectId) {
      try {
        const { data } = await API.post(`/projects/${projectId}/smart-assist`, {
          title: val,
          description: form.description
        });
        setAiHint(data);
      } catch {
        setAiHint(null);
      }
    } else {
      setAiHint(null);
    }
  };

  const handleCreateBug = async (e) => {
    e.preventDefault();
    if (!projectId) return alert('Please select a project first!');
    try {
      const payload = new FormData();
      payload.append('title', form.title);
      payload.append('description', form.description || form.title);
      payload.append('steps_to_reproduce', form.steps);
      payload.append('expected_result', form.expected);
      payload.append('actual_result', form.actual);
      payload.append('module', form.module);
      payload.append('severity', form.severity);
      payload.append('priority', form.priority);
      if (form.context) payload.append('environment_context', JSON.stringify(form.context));

      await API.post(`/projects/${projectId}/bugs`, payload);
      setForm({ title: '', description: '', steps: '', expected: '', actual: '', module: 'Auth', severity: 'Medium', priority: 'Normal', context: null });
      setAiHint(null);
      setShowReportModal(false);
      setActiveTab('kanban');
      fetchProjectData();
      fetchNotifications();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to submit bug');
    }
  };

  const handleStateChange = async (bugId, nextState) => {
    try {
      await API.patch(`/projects/${projectId}/bugs/${bugId}/state`, {
        state: nextState,
        assignee_id: nextState === 'Assigned' ? user.id : undefined
      });
      fetchProjectData();
      fetchBugHistory(bugId);
      fetchNotifications();
    } catch (err) {
      alert(err.response?.data?.error || 'State transition blocked by SRS rules');
    }
  };

  // ==================== LOGIN / REGISTER VIEW ====================
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#060911] text-slate-100 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{ backgroundImage: 'radial-gradient(#6366f1 1px, transparent 1px)', backgroundSize: '24px 24px' }}
        />
        <div className="absolute -top-40 left-1/4 w-[500px] h-[500px] bg-indigo-600/25 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute -bottom-40 right-1/4 w-[500px] h-[500px] bg-emerald-500/20 rounded-full blur-[120px] pointer-events-none" />

        <div className="w-full max-w-md bg-slate-900/90 backdrop-blur-2xl p-8 rounded-[28px] shadow-2xl border border-white/10 space-y-6 relative z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 via-violet-600 to-emerald-400 p-[1px] shadow-lg shadow-indigo-500/30">
                <div className="w-full h-full bg-slate-950 rounded-[15px] flex items-center justify-center">
                  <Bug className="w-6 h-6 text-indigo-400" />
                </div>
              </div>
              <div>
                <div className="font-extrabold text-xl tracking-tight text-white">BugTrack BD</div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-400">Next-Gen Issue OS</p>
              </div>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              AI-Ready
            </span>
          </div>

          <div>
            <div className="text-2xl font-bold text-white tracking-tight">
              {authMode === 'login' ? 'Sign in to workspace' : 'Create engineer profile'}
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {authMode === 'login' ? 'Access Kanban pipelines, AI triage & real-time defect telemetry.' : 'Start collaborating with role-based state governance.'}
            </p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            {authMode === 'register' && (
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">Full Name</label>
                <input
                  required placeholder="e.g. Fariha Noushin"
                  value={authForm.name} onChange={e => setAuthForm({ ...authForm, name: e.target.value })}
                  className="mt-1.5 w-full border border-slate-700 rounded-xl px-4 py-3 text-sm bg-slate-800 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                />
              </div>
            )}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">Email Address</label>
              <input
                required type="email" placeholder="name@university.edu"
                value={authForm.email} onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
                className="mt-1.5 w-full border border-slate-700 rounded-xl px-4 py-3 text-sm bg-slate-800 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">Password</label>
              <input
                required type="password" placeholder="••••••••"
                value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
                className="mt-1.5 w-full border border-slate-700 rounded-xl px-4 py-3 text-sm bg-slate-800 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
              />
            </div>
            <button type="submit" className="w-full bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 hover:brightness-110 text-white py-3.5 rounded-xl font-bold text-sm shadow-lg shadow-indigo-600/30 transition">
              {authMode === 'login' ? 'Launch Workspace →' : 'Create Account →'}
            </button>
          </form>

          <button type="button" onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')} className="text-xs font-medium text-indigo-400 hover:text-indigo-300 w-full text-center transition">
            {authMode === 'login' ? "Don't have an account? Register now" : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    );
  }

  // ==================== HELPERS & COMPUTED METRICS ====================
  const states = ['Open', 'Assigned', 'In Progress', 'Fixed', 'Verified', 'Closed'];
  const nextStateMap = {
    'Open': 'Assigned',
    'Assigned': 'In Progress',
    'In Progress': 'Fixed',
    'Fixed': 'Verified',
    'Verified': 'Closed'
  };

  const severityBadge = {
    Critical: darkMode ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-500/10 text-rose-700 border-rose-500/30',
    High: darkMode ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-500/10 text-amber-700 border-amber-500/30',
    Medium: darkMode ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-indigo-500/10 text-indigo-700 border-indigo-500/30',
    Low: darkMode ? 'bg-slate-700 text-slate-200 border-slate-600' : 'bg-slate-500/10 text-slate-700 border-slate-500/30'
  };

  const stateDotColor = {
    'Open': 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)]',
    'Assigned': 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.7)]',
    'In Progress': 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.7)]',
    'Fixed': 'bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.7)]',
    'Verified': 'bg-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.7)]',
    'Closed': 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]'
  };

  const surfaceCard = darkMode
    ? 'bg-[#111827] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';

  const mutedText = darkMode ? 'text-slate-300' : 'text-slate-500';
  const subtleText = darkMode ? 'text-slate-400' : 'text-slate-400';
  const inputSurface = darkMode
    ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-400'
    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400';

  const activeProjectObj = projectsList.find(p => p.id === projectId);
  const openCount = bugs.filter(b => b.state === 'Open' || b.state === 'Assigned').length;
  const inProgressCount = bugs.filter(b => b.state === 'In Progress' || b.state === 'Fixed').length;
  const closedCount = bugs.filter(b => b.state === 'Closed' || b.state === 'Verified').length;
  const resolutionRate = bugs.length > 0 ? Math.round((closedCount / bugs.length) * 100) : 0;

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (resolutionRate / 100) * ringCircumference;

  const userPoints = user.points || 0;
  const progressPercent = Math.min(100, (userPoints % 100));
  const todayStr = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const unreadNotifCount = notifications.filter(n => !n.is_read).length;

  const visibleBugs = severityFilter === 'All'
    ? bugs
    : bugs.filter(b => b.severity === severityFilter);

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'kanban', label: 'Issue Board', icon: Kanban, badge: bugs.length },
    { id: 'heatmap', label: 'Hotspots', icon: Flame },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'projects', label: 'Workspaces', icon: FolderKanban }
  ];

  const filteredCmdBugs = bugs.filter(b =>
    b.title.toLowerCase().includes(cmdQuery.toLowerCase()) ||
    b.module.toLowerCase().includes(cmdQuery.toLowerCase())
  );

  let parsedContext = null;
  if (selectedBug?.environment_context) {
    try {
      parsedContext = typeof selectedBug.environment_context === 'string'
        ? JSON.parse(selectedBug.environment_context)
        : selectedBug.environment_context;
    } catch {
      parsedContext = null;
    }
  }

  return (
    <div className={`min-h-screen flex transition-colors font-sans relative ${darkMode ? 'bg-[#070B14] text-slate-100' : 'bg-[#F5F7FB] text-slate-900'}`}>
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(${darkMode ? '#334155' : '#94a3b8'} 1px, transparent 1px)`,
          backgroundSize: '24px 24px',
          opacity: darkMode ? 0.25 : 0.35
        }}
      />

      {/* ==================== COLLAPSIBLE SIDEBAR ==================== */}
      <aside className={`${sidebarCollapsed ? 'w-20' : 'w-64'} shrink-0 border-r flex flex-col justify-between p-3.5 transition-all duration-200 hidden md:flex relative z-20 ${darkMode ? 'bg-[#0D1322] border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900'}`}>
        <div className="space-y-5">
          <div className="flex items-center justify-between px-1.5 pt-1">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-violet-600 to-emerald-400 flex items-center justify-center text-white shadow-lg shadow-indigo-600/25 shrink-0">
                <Bug className="w-5 h-5" />
              </div>
              {!sidebarCollapsed && (
                <div className="truncate">
                  <div className={`font-extrabold text-sm tracking-tight leading-none ${darkMode ? 'text-white' : 'text-slate-900'}`}>{t('appTitle')}</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-500 mt-1">Issue OS</div>
                </div>
              )}
            </div>
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className={`p-1.5 rounded-lg transition ${darkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100'}`}
              title="Toggle Sidebar"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          <button
            onClick={() => setShowCmdPalette(true)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition ${darkMode ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-indigo-400' : 'bg-slate-100/90 border-slate-200 text-slate-600 hover:border-indigo-400'}`}
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-indigo-400" />
              {!sidebarCollapsed && <span>Quick jump...</span>}
            </span>
            {!sidebarCollapsed && (
              <kbd className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${darkMode ? 'bg-slate-900 border-slate-700 text-slate-300' : 'bg-white border-slate-200 text-slate-500'}`}>
                Ctrl K
              </kbd>
            )}
          </button>

          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className={`px-3 pb-1 text-[10px] font-bold uppercase tracking-widest ${subtleText}`}>Workspace</div>
            )}
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25'
                      : darkMode
                        ? 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span>{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span className={`text-[11px] font-mono px-2 py-0.5 rounded-full font-bold ${
                      isActive ? 'bg-white/20 text-white' : darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!sidebarCollapsed && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0F172A] text-white border border-indigo-500/30 shadow-xl space-y-3 relative overflow-hidden">
              <div className="absolute -right-6 -top-6 w-20 h-20 bg-indigo-500/20 rounded-full blur-xl pointer-events-none" />
              <div className="flex items-center justify-between relative z-10">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/30 px-2.5 py-0.5 rounded-full">
                  <Zap className="w-3 h-3 text-amber-400" /> Level {user.level || 1}
                </span>
                <span className="font-mono text-xs font-extrabold text-emerald-400">{userPoints} XP</span>
              </div>
              <div className="relative z-10">
                <div className="font-bold text-xs tracking-wide text-white">Ship bug-free releases.</div>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                  Verify & close issues to earn XP and climb the podium.
                </p>
              </div>
              <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden relative z-10">
                <div className="bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-400 h-full rounded-full transition-all" style={{ width: `${progressPercent}%` }} />
              </div>
            </div>
          )}
        </div>

        <div className={`pt-3 border-t flex items-center justify-between gap-2 ${darkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-emerald-500 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-sm">
              {user.name?.charAt(0).toUpperCase()}
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <div className={`text-xs font-bold truncate ${darkMode ? 'text-white' : 'text-slate-900'}`}>{user.name}</div>
                <div className="text-[11px] text-indigo-500 font-semibold truncate">{activeProjectObj?.role || 'Member'}</div>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* ==================== MAIN WORKSPACE SHELL ==================== */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Utility Bar */}
        <header className={`h-14 backdrop-blur-xl border-b px-4 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20 ${darkMode ? 'bg-[#0D1322]/90 border-slate-800 text-slate-100' : 'bg-white/85 border-slate-200/80 text-slate-900'}`}>
          <div className="flex items-center gap-2 text-xs font-medium min-w-0">
            <span className={`${subtleText} hidden sm:inline`}>BugTrack</span>
            <ChevronRight className={`w-3.5 h-3.5 ${subtleText} hidden sm:inline`} />
            <span className={`font-bold capitalize truncate ${darkMode ? 'text-white' : 'text-slate-900'}`}>{activeTab}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {projectsList.length > 0 && (
              <div className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl border ${darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100/90 border-slate-200 text-slate-900'}`}>
                <FolderKanban className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <select
                  value={projectId || ''}
                  onChange={e => setProjectId(Number(e.target.value))}
                  className={`bg-transparent text-xs font-bold focus:outline-none max-w-[110px] sm:max-w-[170px] truncate ${darkMode ? 'text-white bg-slate-800' : 'text-slate-900'}`}
                >
                  {projectsList.map(p => (
                    <option key={p.id} value={p.id} className={darkMode ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}>
                      {p.name} (#{p.id})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotifDropdown(prev => !prev)}
                className={`p-2 rounded-xl border transition relative ${darkMode ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                title="Notifications"
              >
                <Bell className="w-3.5 h-3.5" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {showNotifDropdown && (
                <div className={`absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl border shadow-2xl overflow-hidden z-50 ${darkMode ? 'bg-[#0D1322] border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
                  <div className={`px-4 py-3 border-b flex items-center justify-between ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                    <span className="font-bold text-xs">Notifications</span>
                    {unreadNotifCount > 0 && (
                      <button onClick={handleMarkNotificationsRead} className="text-[11px] font-semibold text-indigo-500 hover:underline">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y dark:divide-slate-800 divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className={`p-6 text-center text-xs ${subtleText}`}>No notifications yet.</div>
                    ) : (
                      notifications.map((n, i) => (
                        <div key={n.id || i} className={`p-3.5 text-xs leading-relaxed ${!n.is_read ? (darkMode ? 'bg-indigo-500/10' : 'bg-indigo-50/70') : ''}`}>
                          <p>{n.message}</p>
                          {n.created_at && (
                            <span className={`block text-[10px] mt-1 ${subtleText}`}>
                              {new Date(n.created_at).toLocaleString()}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => i18n.changeLanguage(i18n.language === 'en' ? 'bn' : 'en')}
              className={`flex items-center gap-1 border px-2 py-1.5 rounded-xl text-xs font-semibold transition ${darkMode ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700' : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'}`}
            >
              <Globe className="w-3.5 h-3.5 text-indigo-500" />
              <span className="hidden sm:inline">{i18n.language === 'en' ? 'EN' : 'বাংলা'}</span>
            </button>

            <button
              onClick={() => setDarkMode(!darkMode)}
              className={`p-2 rounded-xl border transition ${darkMode ? 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
              title="Toggle Theme"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={handleLogout}
              className={`md:hidden p-2 rounded-xl border text-rose-500 ${darkMode ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'}`}
              title="Logout"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Quick Nav */}
        <div className={`flex md:hidden overflow-x-auto gap-1.5 px-4 py-2 border-b ${darkMode ? 'bg-[#0D1322] border-slate-800' : 'bg-white border-slate-200'}`}>
          {navItems.map(item => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                activeTab === item.id
                  ? 'bg-indigo-600 text-white'
                  : darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* ==================== PAGE CONTENT ==================== */}
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-indigo-500">
                <Terminal className="w-3.5 h-3.5" /> {todayStr} • {activeProjectObj?.role || 'Workspace'}
              </div>
              <div
                role="heading"
                aria-level="1"
                style={{ color: darkMode ? '#FFFFFF' : '#0F172A' }}
                className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5"
              >
                Welcome back, <span style={{ color: '#818CF8' }}>{user.name}</span>
              </div>
              <p className={`text-xs sm:text-sm mt-0.5 ${mutedText}`}>
                {activeProjectObj
                  ? `Active Workspace: ${activeProjectObj.name} — ${bugs.length} tracked issues across 6 lifecycle states.`
                  : 'Create or select a workspace to start tracking issues.'}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setShowCmdPalette(true)}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition ${darkMode ? 'bg-slate-800 border-slate-700 text-slate-100 hover:border-indigo-400' : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400'}`}
              >
                <Command className="w-3.5 h-3.5 text-indigo-400" /> Command Menu
              </button>
              <button
                onClick={() => setShowReportModal(true)}
                className="bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-lg shadow-indigo-600/25 inline-flex items-center gap-2 transition"
              >
                <Plus className="w-4 h-4" /> Report Issue
              </button>
            </div>
          </div>

          {/* ==================== TAB 1: OVERVIEW ==================== */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className={`p-4 sm:p-5 rounded-2xl border shadow-xs transition ${surfaceCard}`}>
                  <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
                    <span>Total Issues</span>
                    <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
                      <Bug className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono mt-2">{bugs.length}</div>
                  <div className={`text-[11px] mt-1 truncate ${subtleText}`}>Tracked in {activeProjectObj?.name || 'project'}</div>
                </div>

                <div className={`p-4 sm:p-5 rounded-2xl border shadow-xs transition ${surfaceCard}`}>
                  <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
                    <span>Needs Triage</span>
                    <div className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
                      <AlertCircle className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono mt-2 text-rose-500">{openCount}</div>
                  <div className={`text-[11px] mt-1 ${subtleText}`}>Open & Assigned queue</div>
                </div>

                <div className={`p-4 sm:p-5 rounded-2xl border shadow-xs transition ${surfaceCard}`}>
                  <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
                    <span>Active</span>
                    <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono mt-2 text-amber-500">{inProgressCount}</div>
                  <div className={`text-[11px] mt-1 ${subtleText}`}>In Progress & QA</div>
                </div>

                <div className={`p-4 sm:p-5 rounded-2xl border shadow-xs transition ${surfaceCard}`}>
                  <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
                    <span>Closed</span>
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono mt-2 text-emerald-500">{closedCount}</div>
                  <div className={`text-[11px] mt-1 ${subtleText}`}>{resolutionRate}% completion</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className={`lg:col-span-2 p-5 sm:p-6 rounded-2xl border shadow-xs space-y-4 ${surfaceCard}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm flex items-center gap-2">
                        <Activity className="w-4 h-4 text-indigo-500" /> Live Issue Stream
                      </div>
                      <p className={`text-xs ${subtleText}`}>Click any issue to inspect details, run AI fix & view timeline</p>
                    </div>
                    <button onClick={() => setActiveTab('kanban')} className="text-xs font-bold text-indigo-500 hover:underline">
                      Open Kanban Board →
                    </button>
                  </div>

                  {bugs.length === 0 ? (
                    <div className={`py-14 text-center text-xs border border-dashed rounded-2xl ${darkMode ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-500'}`}>
                      No issues recorded yet. Click <strong>"+ Report Issue"</strong> to log your first bug.
                    </div>
                  ) : (
                    <div className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-100'}`}>
                      {bugs.slice(0, 6).map(b => (
                        <div
                          key={b.id}
                          onClick={() => setSelectedBug(b)}
                          className={`py-3.5 px-3 -mx-3 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition group ${darkMode ? 'hover:bg-slate-800/70' : 'hover:bg-slate-50'}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-indigo-400">
                                #{b.project_bug_number}
                              </span>
                              <span className="font-semibold text-sm truncate">{b.title}</span>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                                {b.module}
                              </span>
                              <span className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${severityBadge[b.severity] || severityBadge.Medium}`}>
                                {b.severity}
                              </span>
                            </div>
                          </div>
                          <span className={`inline-flex items-center gap-2 text-xs font-semibold px-3 py-1 rounded-full shrink-0 ${darkMode ? 'bg-slate-800 text-slate-100' : 'bg-slate-100 text-slate-800'}`}>
                            <span className={`w-2 h-2 rounded-full ${stateDotColor[b.state] || 'bg-slate-400'}`} />
                            {b.state}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-6">
                  <div className={`p-5 rounded-2xl border shadow-xs flex items-center justify-between gap-4 ${surfaceCard}`}>
                    <div className="space-y-2">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-500">
                        <ShieldCheck className="w-3.5 h-3.5" /> Sprint Health
                      </div>
                      <div className="font-bold text-base">Resolution Velocity</div>
                      <p className={`text-xs leading-relaxed ${mutedText}`}>
                        {closedCount} of {bugs.length} issues verified & closed.
                      </p>
                    </div>
                    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                        <circle cx="48" cy="48" r={ringRadius} stroke="currentColor" strokeWidth="8" fill="transparent" className={darkMode ? 'text-slate-800' : 'text-slate-100'} />
                        <circle
                          cx="48" cy="48" r={ringRadius}
                          stroke="url(#sprintGrad)" strokeWidth="8" strokeLinecap="round" fill="transparent"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          className="transition-all duration-500"
                        />
                        <defs>
                          <linearGradient id="sprintGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#6366f1" />
                            <stop offset="100%" stopColor="#10b981" />
                          </linearGradient>
                        </defs>
                      </svg>
                      <span className="absolute font-mono font-extrabold text-base">{resolutionRate}%</span>
                    </div>
                  </div>

                  <div className={`p-5 rounded-2xl border shadow-xs space-y-4 ${surfaceCard}`}>
                    <div>
                      <div className="font-bold text-sm flex items-center gap-2">
                        <Layers className="w-4 h-4 text-amber-500" /> Defect Hotspots
                      </div>
                      <p className={`text-xs ${subtleText}`}>Concentration across architecture layers</p>
                    </div>

                    {analytics.heatmap.length === 0 ? (
                      <div className={`py-8 text-center text-xs border border-dashed rounded-xl ${darkMode ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-500'}`}>
                        No module data yet
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {analytics.heatmap.map(item => {
                          const pct = Math.min(100, Math.round((item.count / Math.max(1, bugs.length)) * 100));
                          return (
                            <div key={item.module} className="space-y-1">
                              <div className="flex justify-between text-xs font-semibold">
                                <span>{item.module}</span>
                                <span className={`font-mono ${mutedText}`}>{item.count} ({pct}%)</span>
                              </div>
                              <div className={`w-full h-2 rounded-full overflow-hidden ${darkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${item.count >= 3 ? 'bg-gradient-to-r from-rose-500 to-amber-500' : 'bg-gradient-to-r from-indigo-500 to-violet-500'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: KANBAN ==================== */}
          {activeTab === 'kanban' && (
            <div className="space-y-4">
              <div className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl border shadow-xs ${surfaceCard}`}>
                <div className="relative flex-1 min-w-[200px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={search} onChange={e => setSearch(e.target.value)}
                    placeholder="Search bugs in Bangla or English..."
                    className={`w-full pl-10 pr-4 py-2 text-xs sm:text-sm rounded-xl border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputSurface}`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-xs mr-1 inline-flex items-center gap-1 ${mutedText}`}>
                    <Filter className="w-3.5 h-3.5" /> Severity:
                  </span>
                  {['All', 'Critical', 'High', 'Medium', 'Low'].map(sev => (
                    <button
                      key={sev}
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                        severityFilter === sev
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : darkMode ? 'bg-slate-800 text-slate-200 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {states.map(st => {
                  const colBugs = visibleBugs.filter(b => b.state === st);
                  return (
                    <div key={st} className={`p-3 rounded-2xl border flex flex-col min-h-[260px] lg:min-h-[420px] ${darkMode ? 'bg-[#0D1322] border-slate-800' : 'bg-slate-100/80 border-slate-200/80'}`}>
                      <div className="flex items-center justify-between px-1 mb-3 gap-1">
                        <span className={`flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-wider truncate ${darkMode ? 'text-slate-100' : 'text-slate-700'}`}>
                          <span className={`w-2 h-2 rounded-full shrink-0 ${stateDotColor[st]}`} />
                          <span className="truncate">{st}</span>
                        </span>
                        <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-full border shrink-0 ${darkMode ? 'bg-slate-800 text-slate-100 border-slate-700' : 'bg-white text-slate-700 border-slate-200'}`}>
                          {colBugs.length}
                        </span>
                      </div>

                      <div className="space-y-2.5 flex-1">
                        {colBugs.map(b => (
                          <div
                            key={b.id}
                            onClick={() => setSelectedBug(b)}
                            className={`p-3.5 rounded-xl border hover:border-indigo-500 hover:shadow-md cursor-pointer transition space-y-2.5 ${darkMode ? 'bg-slate-800/95 border-slate-700 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900'}`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] font-bold text-indigo-400">#{b.project_bug_number}</span>
                              <span className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${severityBadge[b.severity] || severityBadge.Medium}`}>
                                {b.severity}
                              </span>
                            </div>
                            <p className="font-semibold text-xs sm:text-sm leading-snug">{b.title}</p>
                            <div className="flex items-center justify-between">
                              <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${darkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                                {b.module}
                              </span>
                            </div>
                            {nextStateMap[st] && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStateChange(b.id, nextStateMap[st]);
                                }}
                                className={`w-full text-[11px] py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1 ${
                                  darkMode
                                    ? 'bg-indigo-500/20 text-indigo-200 hover:bg-indigo-600 hover:text-white'
                                    : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white'
                                }`}
                              >
                                Move <ArrowRight className="w-3 h-3" /> {nextStateMap[st]}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 3: HEATMAP ==================== */}
          {activeTab === 'heatmap' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              {analytics.heatmap.length === 0 ? (
                <div className={`col-span-full p-10 rounded-2xl border text-center text-xs ${surfaceCard} ${mutedText}`}>
                  No module heatmap data yet. Report bugs across modules (Auth, Payment, UI, API) to visualize hotspots.
                </div>
              ) : (
                analytics.heatmap.map(item => (
                  <div
                    key={item.module}
                    className={`p-6 rounded-2xl border transition shadow-xs ${
                      item.count >= 3 ? 'bg-rose-500/10 border-rose-500/40' : surfaceCard
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-[11px] font-mono uppercase tracking-wider ${subtleText}`}>Module Layer</span>
                      <Flame className={`w-5 h-5 ${item.count >= 3 ? 'text-rose-500' : 'text-indigo-500'}`} />
                    </div>
                    <div className="font-bold text-xl mt-2">{item.module}</div>
                    <p className="text-3xl font-extrabold font-mono mt-2 text-indigo-500">
                      {item.count} <span className={`text-xs font-sans font-medium ${mutedText}`}>issues</span>
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ==================== TAB 4: LEADERBOARD ==================== */}
          {activeTab === 'leaderboard' && (
            <div className="max-w-3xl mx-auto space-y-6">
              {leaderboard.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {leaderboard.slice(0, 3).map((member, idx) => {
                    const podiumStyles = [
                      darkMode ? 'border-amber-400/50 bg-amber-500/10 text-white' : 'border-amber-400/60 bg-amber-50/70 text-slate-900',
                      darkMode ? 'border-slate-600 bg-slate-800/80 text-white' : 'border-slate-300 bg-slate-50 text-slate-900',
                      darkMode ? 'border-orange-400/50 bg-orange-500/10 text-white' : 'border-orange-400/50 bg-orange-50/70 text-slate-900'
                    ];
                    const badgeColors = ['text-amber-400', 'text-slate-400', 'text-orange-400'];
                    return (
                      <div key={member.id} className={`p-5 rounded-2xl border text-center space-y-2 shadow-xs ${podiumStyles[idx]}`}>
                        <div className="flex justify-center">
                          {idx === 0 ? <Crown className={`w-6 h-6 ${badgeColors[idx]}`} /> : <Medal className={`w-6 h-6 ${badgeColors[idx]}`} />}
                        </div>
                        <div className={`text-xs font-mono font-bold uppercase ${subtleText}`}>Rank #{idx + 1}</div>
                        <div className="font-bold text-base truncate">{member.name}</div>
                        <div className="inline-block font-mono text-xs font-extrabold text-emerald-500 bg-emerald-500/15 px-3 py-1 rounded-full">
                          {member.points} XP • Lvl {member.level}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className={`rounded-2xl border overflow-hidden shadow-xs ${surfaceCard}`}>
                <div className={`p-5 border-b flex items-center justify-between ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                  <div>
                    <div className="font-bold text-base flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-500" /> All Contributors
                    </div>
                    <p className={`text-xs ${subtleText}`}>Points awarded for verified resolutions & QA approvals</p>
                  </div>
                </div>
                <div className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-100'}`}>
                  {leaderboard.map((member, idx) => (
                    <div key={member.id} className={`p-4 px-6 flex justify-between items-center transition ${darkMode ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50/60'}`}>
                      <div className="flex items-center gap-3.5">
                        <span className={`w-7 h-7 rounded-lg font-mono flex items-center justify-center text-xs font-bold ${darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="font-semibold text-sm">{member.name}</div>
                          <div className={`text-xs ${subtleText}`}>Level {member.level}</div>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-bold text-indigo-400 bg-indigo-500/15 px-3 py-1 rounded-full">
                        {member.points} XP
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 5: WORKSPACES ==================== */}
          {activeTab === 'projects' && (
            <div className="max-w-2xl mx-auto space-y-6">
              <form onSubmit={handleCreateProject} className={`p-6 rounded-2xl border space-y-3 shadow-xs ${surfaceCard}`}>
                <div className="font-bold text-sm flex items-center gap-2">
                  <FolderKanban className="w-4 h-4 text-indigo-500" /> Create New Workspace (FR-5)
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={projectName} onChange={e => setProjectName(e.target.value)}
                    placeholder="Project Name (e.g. University Portal)"
                    className={`flex-1 border rounded-xl px-3.5 py-2.5 text-sm ${inputSurface}`}
                  />
                  <button className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20">
                    <Plus className="w-4 h-4" /> Create
                  </button>
                </div>
              </form>

              {activeProjectObj && (
                <form onSubmit={handleInvite} className={`p-6 rounded-2xl border space-y-3 shadow-xs ${surfaceCard}`}>
                  <div className="font-bold text-sm flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-500" /> Invite Team Member to {activeProjectObj.name}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      required type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}
                      placeholder="teammate@email.com"
                      className={`flex-1 border rounded-xl px-3.5 py-2.5 text-sm ${inputSurface}`}
                    />
                    <select
                      value={inviteRole} onChange={e => setInviteRole(e.target.value)}
                      className={`border rounded-xl px-3 py-2.5 text-sm ${inputSurface}`}
                    >
                      <option value="Developer">Developer</option>
                      <option value="Tester">Tester</option>
                      <option value="Project Manager">Project Manager</option>
                    </select>
                    <button className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm">
                      Invite
                    </button>
                  </div>
                </form>
              )}

              <div className={`p-6 rounded-2xl border space-y-3 shadow-xs ${surfaceCard}`}>
                <div className="font-bold text-sm">Your Workspaces ({projectsList.length})</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {projectsList.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => { setProjectId(p.id); setActiveTab('overview'); }}
                      className={`p-4 rounded-xl border text-left transition ${
                        projectId === p.id
                          ? 'border-indigo-500 bg-indigo-500/15'
                          : darkMode ? 'border-slate-800 hover:bg-slate-800/70' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-sm">{p.name} <span className={`font-mono ${subtleText}`}>#{p.id}</span></div>
                        {projectId === p.id && <Check className="w-4 h-4 text-indigo-500" />}
                      </div>
                      <div className="text-xs text-indigo-500 font-semibold mt-1">Role: {p.role}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ==================== SLIDE-OVER BUG INSPECTOR DRAWER ==================== */}
      {selectedBug && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end" onClick={() => setSelectedBug(null)}>
          <div
            className={`w-full max-w-lg h-full border-l p-5 sm:p-6 flex flex-col justify-between overflow-y-auto shadow-2xl ${darkMode ? 'bg-[#0D1322] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}
            onClick={e => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className={`flex items-center justify-between border-b pb-4 ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                <div className="flex items-center gap-2">
                  <span className={`font-mono text-xs font-bold px-2.5 py-1 rounded-lg ${darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'}`}>
                    ISSUE #{selectedBug.project_bug_number}
                  </span>
                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-semibold ${severityBadge[selectedBug.severity] || severityBadge.Medium}`}>
                    {selectedBug.severity}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleShareBug}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                      copiedLink
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                        : darkMode ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                    title="Copy shareable bug link"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                    {copiedLink ? 'Copied!' : 'Share'}
                  </button>
                  <button onClick={() => setSelectedBug(null)} className={`p-1.5 rounded-lg ${darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'}`}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="text-lg font-bold leading-snug">{selectedBug.title}</div>
                <p className={`text-xs mt-1 ${mutedText}`}>Module: <strong>{selectedBug.module}</strong></p>
              </div>

              {/* AI Auto-Fix Section */}
              <div className={`p-4 rounded-2xl border space-y-3 ${darkMode ? 'bg-indigo-950/30 border-indigo-500/30' : 'bg-indigo-50/70 border-indigo-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-xs text-indigo-500">
                    <Sparkles className="w-4 h-4" /> Gemini AI Bug Assistant
                  </div>
                  <button
                    onClick={handleGenerateAIFix}
                    disabled={aiFixLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white text-xs font-bold shadow-sm disabled:opacity-60 transition"
                  >
                    {aiFixLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {aiFixLoading ? 'Analyzing...' : 'Fix with AI'}
                  </button>
                </div>
                {aiFixResult && (
                  <div className={`p-3 rounded-xl text-xs whitespace-pre-wrap leading-relaxed border max-h-60 overflow-y-auto ${darkMode ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-indigo-100 text-slate-800'}`}>
                    {aiFixResult}
                  </div>
                )}
              </div>

              {/* State Machine Pipeline */}
              <div className={`p-4 rounded-2xl border space-y-2.5 ${darkMode ? 'bg-slate-800/70 border-slate-700' : 'bg-slate-50 border-slate-200/70'}`}>
                <div className={`text-[11px] font-bold uppercase tracking-wider ${subtleText}`}>State Machine Pipeline</div>
                <div className="grid grid-cols-6 gap-1">
                  {states.map((st, i) => {
                    const currentIdx = states.indexOf(selectedBug.state);
                    const done = i <= currentIdx;
                    return (
                      <div key={st} className="space-y-1">
                        <div className={`h-1.5 rounded-full ${done ? 'bg-gradient-to-r from-indigo-500 to-emerald-500' : darkMode ? 'bg-slate-700' : 'bg-slate-200'}`} />
                        <div className={`text-[9px] truncate font-bold ${done ? 'text-indigo-400' : subtleText}`}>
                          {st}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <div className={`text-[11px] font-bold uppercase tracking-wider ${subtleText}`}>Description</div>
                  <p className={`mt-1 p-3.5 rounded-xl text-xs leading-relaxed ${darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-50 text-slate-700'}`}>
                    {selectedBug.description || 'No description provided.'}
                  </p>
                </div>

                {selectedBug.steps_to_reproduce && (
                  <div>
                    <div className={`text-[11px] font-bold uppercase tracking-wider ${subtleText}`}>Steps to Reproduce</div>
                    <p className={`mt-1 p-3.5 rounded-xl text-xs whitespace-pre-line leading-relaxed ${darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-50 text-slate-700'}`}>
                      {selectedBug.steps_to_reproduce}
                    </p>
                  </div>
                )}

                {parsedContext && (
                  <div>
                    <div className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${subtleText}`}>
                      <Monitor className="w-3.5 h-3.5 text-indigo-400" /> Captured Environment Telemetry
                    </div>
                    <div className="mt-1.5 p-3 rounded-xl bg-slate-950 text-slate-200 font-mono text-[11px] space-y-1 border border-slate-800">
                      {Object.entries(parsedContext).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2">
                          <span className="text-slate-400">{k}:</span>
                          <span className="truncate text-emerald-400">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Activity Timeline */}
                <div>
                  <div className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${subtleText}`}>
                    <History className="w-3.5 h-3.5 text-emerald-500" /> Activity Timeline
                  </div>
                  <div className={`mt-1.5 p-3 rounded-xl border space-y-2 ${darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200/70'}`}>
                    {bugHistory.length === 0 ? (
                      <p className={`text-xs ${subtleText}`}>No state changes recorded yet.</p>
                    ) : (
                      bugHistory.map((h, idx) => (
                        <div key={h.id || idx} className="text-xs flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold">{h.actor_name || h.user_name || 'Member'}</span>{' '}
                            <span className={mutedText}>changed status to</span>{' '}
                            <span className="font-bold text-indigo-400">{h.new_value || h.new_state || h.field_changed}</span>
                          </div>
                          {(h.changed_at || h.created_at) && (
                            <span className={`text-[10px] shrink-0 ${subtleText}`}>
                              {new Date(h.changed_at || h.created_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className={`pt-4 mt-4 border-t flex items-center justify-between gap-2 ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
              <button onClick={() => setSelectedBug(null)} className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${darkMode ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                Close
              </button>
              {nextStateMap[selectedBug.state] && (
                <button
                  onClick={() => handleStateChange(selectedBug.id, nextStateMap[selectedBug.state])}
                  className="flex-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-600/20"
                >
                  Advance to {nextStateMap[selectedBug.state]} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CTRL+K COMMAND PALETTE ==================== */}
      {showCmdPalette && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-24 p-4" onClick={() => setShowCmdPalette(false)}>
          <div className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden ${darkMode ? 'bg-[#0D1322] border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`} onClick={e => e.stopPropagation()}>
            <div className={`flex items-center gap-3 px-4 py-3.5 border-b ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
              <Search className="w-4 h-4 text-indigo-500" />
              <input
                autoFocus
                value={cmdQuery}
                onChange={e => setCmdQuery(e.target.value)}
                placeholder="Type a command or search issues..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <kbd className={`text-[10px] font-mono px-2 py-0.5 rounded ${darkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-500'}`}>ESC</kbd>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              <div className={`px-2 py-1 text-[10px] font-bold uppercase ${subtleText}`}>Quick Actions</div>
              <button
                onClick={() => { setShowCmdPalette(false); setShowReportModal(true); }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold hover:bg-indigo-500/15 hover:text-indigo-400 transition"
              >
                <span className="flex items-center gap-2"><Plus className="w-3.5 h-3.5" /> Report New Issue</span>
                <span className={`font-mono text-[10px] ${subtleText}`}>Action</span>
              </button>
              {navItems.map(n => (
                <button
                  key={n.id}
                  onClick={() => { setActiveTab(n.id); setShowCmdPalette(false); }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`}
                >
                  <span>Go to {n.label}</span>
                  <span className={`font-mono text-[10px] ${subtleText}`}>View</span>
                </button>
              ))}

              {filteredCmdBugs.length > 0 && (
                <>
                  <div className={`px-2 pt-2 pb-1 text-[10px] font-bold uppercase ${subtleText}`}>Matching Issues</div>
                  {filteredCmdBugs.slice(0, 4).map(b => (
                    <button
                      key={b.id}
                      onClick={() => { setSelectedBug(b); setShowCmdPalette(false); }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition ${darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`}
                    >
                      <span className="truncate font-medium">#{b.project_bug_number} {b.title}</span>
                      <span className="font-mono text-[10px] text-indigo-400">{b.state}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== REPORT BUG MODAL ==================== */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreateBug} className={`w-full max-w-xl p-5 sm:p-6 rounded-3xl shadow-2xl border space-y-4 ${darkMode ? 'bg-[#0D1322] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
            <div className={`flex items-center justify-between border-b pb-3 ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
              <div>
                <div className="text-base font-bold">{t('reportBug')}</div>
                <p className={`text-xs ${subtleText}`}>Workspace: {activeProjectObj?.name || 'Select a project'}</p>
              </div>
              <button type="button" onClick={() => setShowReportModal(false)} className={`p-2 rounded-full ${darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'}`}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              required value={form.title} onChange={e => handleTitleChange(e.target.value)}
              placeholder="Bug title (Bangla or English)"
              className={`w-full border rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${inputSurface}`}
            />

            {aiHint && (
              <div className="p-3.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-sm space-y-1">
                <div className="flex items-center gap-2 font-semibold text-indigo-400">
                  <Sparkles className="w-4 h-4" /> AI Suggested Severity: {aiHint.suggestedSeverity}
                  <button type="button" onClick={() => setForm({ ...form, severity: aiHint.suggestedSeverity })} className="underline text-xs ml-1">Apply</button>
                </div>
                {aiHint.similar?.length > 0 && (
                  <p className="text-xs text-amber-400">Similar bug found: #{aiHint.similar[0].project_bug_number} {aiHint.similar[0].title}</p>
                )}
              </div>
            )}

            <textarea
              required rows="2" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}
              placeholder="Detailed description of the issue"
              className={`w-full border rounded-xl p-3 text-sm ${inputSurface}`}
            />

            <textarea
              rows="2" value={form.steps} onChange={e => setForm({ ...form, steps: e.target.value })}
              placeholder="Steps to reproduce (leave blank to trigger DR-4 Needs Information)"
              className={`w-full border rounded-xl p-3 text-sm ${inputSurface}`}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={`text-[11px] font-bold uppercase ${subtleText}`}>Module</label>
                <select value={form.module} onChange={e => setForm({ ...form, module: e.target.value })} className={`mt-1 w-full border rounded-xl p-2.5 text-sm ${inputSurface}`}>
                  <option>Auth</option><option>Payment</option><option>UI</option><option>API</option>
                </select>
              </div>
              <div>
                <label className={`text-[11px] font-bold uppercase ${subtleText}`}>Severity</label>
                <select value={form.severity} onChange={e => setForm({ ...form, severity: e.target.value })} className={`mt-1 w-full border rounded-xl p-2.5 text-sm ${inputSurface}`}>
                  <option>Critical</option><option>High</option><option>Medium</option><option>Low</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <button type="button" onClick={() => setForm({ ...form, context: captureBrowserContext() })} className={`text-xs font-semibold border px-3.5 py-2.5 rounded-xl inline-flex items-center gap-1.5 ${darkMode ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                {form.context ? '✅ Telemetry Captured' : t('captureContext')}
              </button>
              <button type="submit" className="bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-lg shadow-indigo-600/25">
                {t('submit')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}