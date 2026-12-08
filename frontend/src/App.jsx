import { useState, useEffect } from 'react';
import Sidebar from "./components/Sidebar";
import { NAV_ITEMS } from "./components/navItems";
import Icon from './components/Icon'
import HomePage from './pages/HomePage'
import SignInPage from './pages/SignInPage'
import PlaceholderPage from './pages/PlaceholderPage'
import AboutPage from './pages/AboutPage'
import ContactPage from './pages/ContactPage'
import AccountPage from "./pages/AccountPage";
import MyReportPage from './pages/MyReportPage'
import './styles/tokens.css'
import './App.css'
import ReportPage from './pages/ReportPage'
import ReportConfirmationPage from './pages/ReportConfirmationPage'
import ReportViewPage from './pages/ReportViewPage'
import LogoutPage from './pages/LogoutPage'
import PossibleMatchesPage from './pages/PossibleMatchesPage'
import SearchPage from './pages/SearchPage'
import ItemDetailsPage from './pages/ItemDetailsPage'
import SecurityDashboardPage from './pages/SecurityDashboardPage'
import SecurityReportPage from './pages/SecurityReportPage'
import SecurityClaimPage from './pages/SecurityClaimPage'
import { addLostReportId, readLostReportIds } from './utils/sessionReports'
import API_BASE_URL from './config/api'

const knownPages = new Set([
  ...NAV_ITEMS.map(item => item.key),
  'report-confirmation',
  'logout',
  'possible-matches',
  'report-view',
  'my-report',
  'item-details',
  'security-dashboard',
  'security-report',
  'security-claim',
])
function readPage() {
  const candidate = window.location.hash.replace(/^#\/?/, '')
  return knownPages.has(candidate) ? candidate : 'home'
}

export default function App() {
  const [activePage, setActivePage] = useState(readPage)
  const [menuOpen, setMenuOpen] = useState(() => window.innerWidth >= 800)
  // Backend reply for the last submitted report ({ formId, reportType, ... }).
  const [submittedReport, setSubmittedReport] = useState(null)
  const [lostReportFormIds, setLostReportFormIds] = useState(readLostReportIds)
  // Report picked on the My Account dashboard, and the one whose form is shown.
  const [myReport, setMyReport] = useState(null)
  const [viewedReport, setViewedReport] = useState(null)
  const [selectedItem, setSelectedItem] = useState(null)
  const [selectedSecurityReport, setSelectedSecurityReport] = useState(null)
  const [selectedSecurityClaim, setSelectedSecurityClaim] = useState(null)
  const [session, setSession] = useState(null)

  useEffect(() => {
    function syncHash() { setActivePage(readPage()) }
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadSession() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/session/`, {
          credentials: 'include',
          signal: controller.signal,
        })

        if (!response.ok) throw new Error('Unable to retrieve session.')

        const data = await response.json()
        setSession(data.authenticated ? data : null)
      } catch (error) {
        if (error.name !== 'AbortError') setSession(null)
      }
    }

    loadSession()

    return () => controller.abort()
  }, [activePage])

  function navigate(page) {
    if (!knownPages.has(page)) return
    window.location.hash = `/${page}`
    setActivePage(page)
    if (window.innerWidth < 800) setMenuOpen(false)
  }

  function viewItem(report) {
    setSelectedItem(report)
    navigate('item-details')
  }

  function recordSubmission(submission) {
    setSubmittedReport(submission)
    if (submission?.reportType !== 'lost') return

    setLostReportFormIds(addLostReportId(lostReportFormIds, submission.formId))
  }

  function openMyReport(report) {
    setMyReport(report)
    navigate('my-report')
  }

  function openReport(report) {
    setViewedReport(report)
    navigate('report-view')
  }

  function viewPotentialMatches() {
    navigate('possible-matches')
  }
  function openSecurityReport(report) {
    setSelectedSecurityReport(report)
    navigate('security-report')
}

function openSecurityClaim(claim) {
    setSelectedSecurityClaim(claim)
    navigate('security-claim')
}

  return <div className={`app-shell ${menuOpen ? 'app-shell--sidebar-open' : ''}`}>
    <Sidebar
      open={menuOpen}
      onNavigate={navigate}
      activePage={activePage}
      onClose={() => setMenuOpen(false)}
      session={session}
/>
    <main className="main-area">
      <button className="menu-toggle" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="app-navigation" onClick={() => setMenuOpen(current => !current)}><Icon name={menuOpen ? 'close' : 'menu'} size={24}/></button>
      {activePage === 'home' ? (
  <HomePage onNavigate={navigate} />
) : activePage === 'sign-in' ? (
  <SignInPage onNavigate={navigate} />
) : activePage === 'my-account' ? (
  <AccountPage onNavigate={navigate} onOpenReport={openMyReport} />
) : activePage === 'my-report' ? (
  <MyReportPage report={myReport} onNavigate={navigate} onViewForm={openReport} />
) : activePage === 'search' ? (
  <SearchPage onViewItem={viewItem} />
) : activePage === 'item-details' ? (
<ItemDetailsPage
  key={`${selectedItem?.formId ?? ''}:${session?.username ?? 'guest'}`}
  report={selectedItem}
  session={session}
  onNavigate={navigate}
/>
) : activePage === 'security-dashboard' ? (
  <SecurityDashboardPage
    onOpenReport={openSecurityReport}
    onOpenClaim={openSecurityClaim}
  />
) : activePage === 'security-report' ? (
  <SecurityReportPage
    report={selectedSecurityReport}
    onNavigate={navigate}
  />
) : activePage === 'security-claim' ? (
  <SecurityClaimPage
    claim={selectedSecurityClaim}
    onNavigate={navigate}
    onOpenReport={openSecurityReport}
  />
) : activePage === 'forms' ? (
<ReportPage
  onNavigate={navigate}
  onSubmitted={recordSubmission}
  session={session}
/>
) : activePage === 'report-view' ? (
  <ReportViewPage report={viewedReport} onNavigate={navigate} />
) : activePage === 'report-confirmation' ? (
  <ReportConfirmationPage onNavigate={navigate} onViewMatches={viewPotentialMatches} submission={submittedReport} />

) : activePage === 'logout' ? (
  <LogoutPage onNavigate={navigate} />
) : activePage === 'possible-matches' ? (
  <PossibleMatchesPage onNavigate={navigate} lostReportFormIds={lostReportFormIds} />
) : activePage === 'about-us' ? (
  <AboutPage onNavigate={navigate} />
) : activePage === 'contact-us' ? (
  <ContactPage onNavigate={navigate} />
) : (
  <PlaceholderPage page={activePage} onNavigate={navigate} />
)}
    </main>
  </div>




}
