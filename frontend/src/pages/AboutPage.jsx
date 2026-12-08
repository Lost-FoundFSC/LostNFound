import Icon from '../components/Icon'
import { CAMPUS_SECURITY, TEAM, telLink } from '../data/campusSecurity'
import './InfoPages.css'

const STEPS = [
  { title: 'Report', text: 'Tell us what you lost or found, with photos and where it happened on campus.' },
  { title: 'Match', text: 'AI compares lost and found reports and shows possible matches.' },
  { title: 'Verify', text: 'Campus Security checks proof of ownership.' },
  { title: 'Return', text: 'Pick up your item from University Police Headquarters.' },
]

export default function AboutPage({ onNavigate }) {
  return <section className="page-card info-page" aria-labelledby="about-title">
    <header className="info-header">
      <p className="eyebrow">About FSC L&amp;F</p>
      <h1 id="about-title">About Us</h1>
      <p className="info-lead">
        FSC L&amp;F is the lost and found app for Farmingdale State College. Students can report
        lost or found items, search what has been turned in, and get possible matches, while
        Campus Security makes sure every item goes back to its real owner.
      </p>
    </header>

    <section className="info-section" aria-labelledby="how-title">
      <h2 id="how-title">How it works</h2>
      <ol className="info-steps">
        {STEPS.map((step, index) => <li key={step.title}>
          <span className="info-step-number" aria-hidden="true">{index + 1}</span>
          <strong>{step.title}</strong>
          <span>{step.text}</span>
        </li>)}
      </ol>
    </section>

    <section className="info-section" aria-labelledby="team-title">
      <h2 id="team-title">Our team</h2>
      <p className="info-muted">Built by students in CSC 325 Software Engineering at Farmingdale State College.</p>
      <ul className="info-team">
        {TEAM.map(member => <li key={member.name}>
          <span className="info-avatar" aria-hidden="true">{member.name.split(' ').map(p => p[0]).slice(0, 2).join('')}</span>
          <span><strong>{member.name}</strong><small>{member.role}</small></span>
        </li>)}
      </ul>
    </section>

    <section className="info-section info-security" aria-labelledby="security-title">
      <h2 id="security-title"><Icon name="shield" size={20}/> Campus Security</h2>
      <p>
        Found items are kept and returned by Campus Security ({CAMPUS_SECURITY.name}) at University Police Headquarters.
        They verify ownership before an item is released.
      </p>
      <p className="info-muted">
        Phone <a href={telLink(CAMPUS_SECURITY.phone)}>{CAMPUS_SECURITY.phone}</a> ({CAMPUS_SECURITY.phoneHours})
        · Email <a href={`mailto:${CAMPUS_SECURITY.email}`}>{CAMPUS_SECURITY.email}</a>
      </p>
      <button type="button" className="primary-button" onClick={() => onNavigate('contact-us')}>
        Contact Campus Security <Icon name="arrow" size={18}/>
      </button>
    </section>
  </section>
}
