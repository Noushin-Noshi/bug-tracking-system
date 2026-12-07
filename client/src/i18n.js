import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  en: {
    translation: {
      appTitle: "BugTrack BD",
      reportBug: "Report Bug",
      kanban: "Kanban Board",
      dashboard: "Dashboard & Heatmap",
      leaderboard: "Leaderboard",
      profile: "Public Profile",
      title: "Bug Title",
      description: "Description",
      steps: "Steps to Reproduce",
      expected: "Expected Result",
      actual: "Actual Result",
      module: "Module",
      severity: "Severity",
      priority: "Priority",
      captureContext: "1-Click Context Capture",
      similarBugs: "Similar Existing Bugs (AI Warning)",
      submit: "Submit Bug",
      points: "Points",
      level: "Level",
      streak: "Day Streak"
    }
  },
  bn: {
    translation: {
      appTitle: "বাগট্র্যাক বিডি",
      reportBug: "বাগ রিপোর্ট করুন",
      kanban: "কানবান বোর্ড",
      dashboard: "ড্যাশবোর্ড ও হিটম্যাপ",
      leaderboard: "লিডারবোর্ড",
      profile: "পাবলিক প্রোফাইল",
      title: "বাগের শিরোনাম",
      description: "বিস্তারিত বিবরণ",
      steps: "পুনরাবৃত্তির ধাপসমূহ",
      expected: "প্রত্যাশিত ফলাফল",
      actual: "প্রকৃত ফলাফল",
      module: "মডিউল",
      severity: "তীব্রতা (Severity)",
      priority: "অগ্রাধিকার (Priority)",
      captureContext: "১-ক্লিক কনটেক্সট ক্যাপচার",
      similarBugs: "অনুরূপ বিদ্যমান বাগ (AI সতর্কতা)",
      submit: "বাগ জমা দিন",
      points: "পয়েন্ট",
      level: "লেভেল",
      streak: "দিনের স্ট্রিক"
    }
  }
};

i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
});

export default i18n;