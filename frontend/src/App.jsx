import { useState, useEffect } from 'react';
import Sidebar from "./components/Sidebar";
import { NAV_ITEMS } from "./components/navItems";
import Icon from './components/Icon'
import HomePage from './pages/HomePage'
import SignInPage from './pages/SignInPage'
import PlaceholderPage from './pages/PlaceholderPage'
import AccountPage from "./pages/AccountPage";
import './styles/tokens.css'
import './App.css'
import ReportPage from './pages/ReportPage'
import ReportConfirmationPage from './pages/ReportConfirmationPage'
import LogoutPage from './pages/LogoutPage'
import PossibleMatchesPage from './pages/PossibleMatchesPage'
import SearchPage from './pages/SearchPage'
import ItemPage from './pages/ItemPage'
import { addLostReportId, readLostReportIds } from './utils/sessionReports'

const knownPages = new Set([
  ...NAV_ITEMS.map(item => item.key),
  'report-confirmation',
  'logout',
  'possible-matches',
  'item',
])

function readRoute() {
  const [candidate, itemId] = window.location.hash.replace(/^#\/?/, '').split('/')
  const page = knownPages.has(candidate) ? candidate : 'home'
  const itemMatch = page === 'item' && itemId?.match(/^([LFlf])#?(\d{9})$/)
  return {
    page,
    formId: itemMatch ? `${itemMatch[1].toUpperCase()}#${itemMatch[2]}` : '',
  }
}

export default function App() {
  const [route, setRoute] = useState(readRoute)
  const activePage = route.page
  const [menuOpen, setMenuOpen] = useState(() => window.innerWidth >= 800)
  // Backend reply for the last submitted report ({ formId, reportType, ... }).
  const [submittedReport, setSubmittedReport] = useState(null)
  const [lostReportFormIds, setLostReportFormIds] = useState(readLostReportIds)

  useEffect(() => {
    function syncHash() { setRoute(readRoute()) }
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [])

  function navigate(page, itemFormId) {
    if (page === 'item') {
      const match = typeof itemFormId === 'string' && itemFormId.trim().match(/^([LFlf])#?(\d{9})$/)
      if (!match) return
      const formId = `${match[1].toUpperCase()}#${match[2]}`
      window.location.hash = `/item/${formId.replace('#', '')}`
      setRoute({ page: 'item', formId })
    } else {
      if (!knownPages.has(page)) return
      window.location.hash = `/${page}`
      setRoute({ page, formId: '' })
    }
    if (window.innerWidth < 800) setMenuOpen(false)
  }

  function recordSubmission(submission) {
    setSubmittedReport(submission)
    if (submission?.reportType !== 'lost') return

    setLostReportFormIds(addLostReportId(lostReportFormIds, submission.formId))
  }

  function viewPotentialMatches() {
    navigate('possible-matches')
  }

  return <div className={`app-shell ${menuOpen ? 'app-shell--sidebar-open' : ''}`}>
    <Sidebar open={menuOpen} onNavigate={navigate} activePage={activePage} onClose={() => setMenuOpen(false)} />
    <main className="main-area">
      <button className="menu-toggle" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="app-navigation" onClick={() => setMenuOpen(current => !current)}><Icon name={menuOpen ? 'close' : 'menu'} size={24}/></button>
      {activePage === 'home' ? (
  <HomePage onNavigate={navigate} />
) : activePage === 'sign-in' ? (
  <SignInPage onNavigate={navigate} />
) : activePage === 'my-account' ? (
  <AccountPage onNavigate={navigate} />
) : activePage === 'search' ? (
  <SearchPage onNavigate={navigate} />
) : activePage === 'item' ? (
  <ItemPage key={route.formId} formId={route.formId} onNavigate={navigate} />
) : activePage === 'forms' ? (
  <ReportPage onNavigate={navigate} onSubmitted={recordSubmission} />
) : activePage === 'report-confirmation' ? (
  <ReportConfirmationPage onNavigate={navigate} onViewMatches={viewPotentialMatches} submission={submittedReport} />

) : activePage === 'logout' ? (
  <LogoutPage onNavigate={navigate} />
) : activePage === 'possible-matches' ? (
  <PossibleMatchesPage onNavigate={navigate} lostReportFormIds={lostReportFormIds} />
) : (
  <PlaceholderPage page={activePage} onNavigate={navigate} />
)}
    </main>
  </div>




}
