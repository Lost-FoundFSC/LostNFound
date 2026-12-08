import Icon from '../components/Icon'
import { CAMPUS_SECURITY, telLink } from '../data/campusSecurity'
import './InfoPages.css'

export default function ContactPage({ onNavigate }) {
  return <section className="page-card info-page" aria-labelledby="contact-title">
    <header className="info-header">
      <p className="eyebrow">Get support</p>
      <h1 id="contact-title">Contact Us</h1>
      <p className="info-lead">
        Questions about the site, a report, or an item you lost or found? Contact Campus Security
        ({CAMPUS_SECURITY.name}).
      </p>
    </header>

    <div className="info-contact-grid">
      <a className="info-contact-card" href={`mailto:${CAMPUS_SECURITY.email}`}>
        <Icon name="mail" size={22}/>
        <span className="info-contact-label">Email</span>
        <strong>{CAMPUS_SECURITY.email}</strong>
        <span className="info-muted">Include your report number (like L#123456789) if you have one.</span>
      </a>
      <a className="info-contact-card" href={telLink(CAMPUS_SECURITY.phone)}>
        <Icon name="info" size={22}/>
        <span className="info-contact-label">Phone</span>
        <strong>{CAMPUS_SECURITY.phone}</strong>
        <span className="info-muted">{CAMPUS_SECURITY.phoneHours}</span>
      </a>
    </div>

    <p className="info-address"><strong>Visit:</strong> {CAMPUS_SECURITY.location}</p>

    <aside className="info-emergency" aria-label="Emergency">
      <Icon name="shield" size={22}/>
      <p><strong>Emergency?</strong> Call University Police at <a href={telLink(CAMPUS_SECURITY.emergencyPhone)}>{CAMPUS_SECURITY.emergencyPhone}</a>, {CAMPUS_SECURITY.emergencyHours}.</p>
    </aside>

    <div className="info-actions">
      <button type="button" className="primary-button" onClick={() => onNavigate('forms')}>Report an item <Icon name="arrow" size={18}/></button>
      <button type="button" className="info-secondary" onClick={() => onNavigate('search')}>Search items</button>
    </div>
  </section>
}
