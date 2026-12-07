import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import './i18n';
import { captureBrowserContext } from './utils/contextCapture';
import { Bug, Award, Flame, Globe, Moon, Sun, Sparkles, CheckCircle2 } from 'lucide-react';

export default function App() {
  const { t, i18n } = useTranslation();
  const [darkMode, setDarkMode] = useState(false);
  const [activeTab, setActiveTab] = useState('kanban');
  const [bugs, setBugs] = useState([
    { id: 1, project_bug_number: 1, title: 'লগইন বাটন মোবাইলে কাজ করছে না', module: 'Auth', severity: 'Critical', state: 'Open', assignee_name: 'Fariha' },
    { id: 2, project_bug_number: 2, title: 'Payment gateway timeout on checkout', module: 'Payment', severity: 'High', state: 'In Progress', assignee_name: 'Maria' },
    { id: 3, project_bug_number: 3, title: 'Dark mode contrast issue in sidebar', module: 'UI', severity: 'Low', state: 'Verified', assignee_name: 'Sayma' }
  ]);
  const [form, setForm] = useState({ title: '', description: '', steps: '', module: 'Auth', severity: 'Medium', context: null });
  const [aiHint, setAiHint] = useState(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const handleTitleChange = (val) => {
    setForm({ ...form, title: val });
    if (val.length > 3) {
      const matches = bugs.filter(b => b.title.toLowerCase().includes(val.toLowerCase().slice(0, 4)));
      const suggestedSeverity = /(crash|payment|লগইন|ক্র্যাশ)/i.test(val) ? 'Critical' : 'Medium';
      setAiHint({ matches, suggestedSeverity });
    } else {
      setAiHint(null);
    }
  };

  const handleCreateBug = (e) => {
    e.preventDefault();
    const newBug = {
      id: Date.now(),
      project_bug_number: bugs.length + 1,
      title: form.title,
      module: form.module,
      severity: form.severity,
      state: form.steps ? 'Open' : 'Needs Information',
      assignee_name: 'Unassigned'
    };
    setBugs([newBug, ...bugs]);
    setForm({ title: '', description: '', steps: '', module: 'Auth', severity: 'Medium', context: null });
    setActiveTab('kanban');
  };

  const states = ['Open', 'In Progress', 'Fixed', 'Verified', 'Closed'];

  return (
    <div className="min-h-screen transition-colors">
      {/* Top Navbar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 font-bold text-xl text-indigo-600 dark:text-indigo-400">
          <Bug className="w-6 h-6" />
          <span>{t('appTitle')}</span>
        </div>

        <nav className="flex gap-2">
          {['kanban', 'report', 'heatmap', 'profile'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${activeTab === tab ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              {tab === 'kanban' ? t('kanban') : tab === 'report' ? t('reportBug') : tab === 'heatmap' ? t('dashboard') : t('profile')}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-sm font-semibold text-amber-600 bg-amber-50 dark:bg-amber-950 px-2.5 py-1 rounded-full">
            <Flame className="w-4 h-4" /> 5 {t('streak')}
          </span>
          <span className="flex items-center gap-1 text-sm font-semibold text-indigo-600 bg-indigo-50 dark:bg-indigo-950 px-2.5 py-1 rounded-full">
            <Award className="w-4 h-4" /> 145 {t('points')} (Lvl 2)
          </span>
          <button
            onClick={() => i18n.changeLanguage(i18n.language === 'en' ? 'bn' : 'en')}
            className="flex items-center gap-1 border px-2.5 py-1 rounded-lg text-sm"
          >
            <Globe className="w-4 h-4" /> {i18n.language === 'en' ? 'বাংলা' : 'EN'}
          </button>
          <button onClick={() => setDarkMode(!darkMode)} className="p-2 rounded-lg border">
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {/* KANBAN BOARD (FR-36) */}
        {activeTab === 'kanban' && (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {states.map(st => (
              <div key={st} className="bg-slate-100 dark:bg-slate-900 p-3 rounded-xl">
                <h3 className="font-semibold text-sm mb-3 flex justify-between">
                  <span>{st}</span>
                  <span className="text-xs bg-slate-200 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                    {bugs.filter(b => b.state === st).length}
                  </span>
                </h3>
                <div className="space-y-3">
                  {bugs.filter(b => b.state === st).map(b => (
                    <div key={b.id} className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700">
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-mono text-slate-500">#{b.project_bug_number}</span>
                        <span className={`px-2 py-0.5 rounded font-medium ${b.severity === 'Critical' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                          {b.severity}
                        </span>
                      </div>
                      <p className="font-medium text-sm mb-2">{b.title}</p>
                      <div className="text-xs text-slate-500 flex justify-between">
                        <span>{b.module}</span>
                        <span>@{b.assignee_name}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* AI-ASSISTED BILINGUAL BUG FORM (FR-8, FR-10, FR-11, FR-21, FR-22) */}
        {activeTab === 'report' && (
          <form onSubmit={handleCreateBug} className="max-w-2xl mx-auto bg-white dark:bg-slate-900 p-6 rounded-xl shadow border space-y-4">
            <h2 className="text-lg font-bold">{t('reportBug')}</h2>
            <div>
              <label className="block text-sm font-medium mb-1">{t('title')} *</label>
              <input
                required
                value={form.title}
                onChange={e => handleTitleChange(e.target.value)}
                placeholder="e.g., লগইন পেজে এরর দেখাচ্ছে / Checkout crash"
                className="w-full border rounded-lg p-2.5 dark:bg-slate-800"
              />
            </div>

            {aiHint && (
              <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 text-sm space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
                  <Sparkles className="w-4 h-4" /> AI Suggestion: Severity = {aiHint.suggestedSeverity}
                  <button type="button" onClick={() => setForm({ ...form, severity: aiHint.suggestedSeverity })} className="underline ml-2 text-xs">
                    Apply
                  </button>
                </div>
                {aiHint.matches.length > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {t('similarBugs')}: #{aiHint.matches[0].project_bug_number} — {aiHint.matches[0].title}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">{t('module')}</label>
                <select value={form.module} onChange={e => setForm({ ...form, module: e.target.value })} className="w-full border rounded-lg p-2.5 dark:bg-slate-800">
                  <option>Auth</option>
                  <option>Payment</option>
                  <option>UI</option>
                  <option>API</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('severity')}</label>
                <select value={form.severity} onChange={e => setForm({ ...form, severity: e.target.value })} className="w-full border rounded-lg p-2.5 dark:bg-slate-800">
                  <option>Critical</option>
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">{t('steps')}</label>
              <textarea
                rows="3"
                value={form.steps}
                onChange={e => setForm({ ...form, steps: e.target.value })}
                className="w-full border rounded-lg p-2.5 dark:bg-slate-800"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, context: captureBrowserContext() })}
                className="text-sm px-3 py-2 rounded-lg border hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {form.context ? '✅ Context Attached' : t('captureContext')}
              </button>
              <button type="submit" className="bg-indigo-600 text-white px-5 py-2.5 rounded-lg font-medium">
                {t('submit')}
              </button>
            </div>
          </form>
        )}

        {/* MODULE BUG HEATMAP (FR-38) */}
        {activeTab === 'heatmap' && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {['Auth', 'Payment', 'UI', 'API'].map(mod => {
              const count = bugs.filter(b => b.module === mod).length;
              const bg = count >= 2 ? 'bg-red-500/20 border-red-500' : count === 1 ? 'bg-amber-500/20 border-amber-500' : 'bg-emerald-500/20 border-emerald-500';
              return (
                <div key={mod} className={`p-6 rounded-xl border-2 ${bg}`}>
                  <h3 className="font-bold text-lg">{mod} Module</h3>
                  <p className="text-3xl font-extrabold mt-2">{count} Bugs</p>
                </div>
              );
            })}
          </div>
        )}

        {/* VERIFIABLE PUBLIC CONTRIBUTOR PROFILE (FR-31, FR-32, US-7) */}
        {activeTab === 'profile' && (
          <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 p-6 rounded-xl border space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">MST. Fariha Noushin</h2>
                <p className="text-sm text-slate-500">Verified Contributor • Level 2 • 145 Points</p>
              </div>
              <span className="px-3 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800">
                Public Portfolio Active
              </span>
            </div>
            <div className="flex gap-2 flex-wrap">
              {['First Catch', 'Bug Hunter', 'Squasher'].map(badge => (
                <span key={badge} className="px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {badge}
                </span>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}