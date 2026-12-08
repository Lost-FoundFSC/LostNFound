import { useEffect, useRef, useState } from 'react';
import { INITIAL_REPORT, REPORT_CATEGORIES, REPORT_FIELDS } from '../data/reportFields'
import './ReportPage.css'
import { MAX_PHOTOS, PHOTO_TYPES, checkPhotos, contactRequired, validateReport } from '../utils/reportValidation'
import API_BASE_URL from '../config/api';
import { CAMPUS_BUILDINGS, CAMPUS_LOCATIONS, CAMPUS_OTHER_LOCATIONS } from '../data/campusLocations'
import CampusMapPicker from '../components/CampusMapPicker'

const API_URL = `${API_BASE_URL}/api/reports/`;

function Field({ label, children, help, required, error, errorId, helpId }) {
  return <label className={`report-field ${error ? 'report-field--invalid' : ''}`}>
    <span>{label}{required && <span className="report-required" aria-hidden="true"> *</span>}</span>
    {children}
    {help && <small id={helpId}>{help}</small>}
    {error && <span className="report-error" id={errorId} role="alert">{error}</span>}
  </label>
}
function PhotoPicker({ photos, onAdd, onRemove, error, reportType }) {
  const hint = reportType === 'found'
    ? 'A clear photo helps Campus Security match the item to its owner.'
    : 'A photo of the item (or one like it) helps Campus Security recognize it.'
  const full = photos.length >= MAX_PHOTOS
  return <div className={`report-field report-photos ${error ? 'report-field--invalid' : ''}`}>
    <span id="photos-label">Photos</span>
    <small id="photos-help">Optional. {hint} Up to {MAX_PHOTOS} photos, JPEG, PNG, or WebP, 5 MB max each.</small>
    {photos.length > 0 && <ul className="report-photo-list" aria-label="Selected photos">
      {photos.map((photo, index) => <li key={photo.url} className="report-photo">
        <img src={photo.url} alt={`Selected photo ${index + 1}: ${photo.file.name}`} />
        <button type="button" className="report-photo-remove" onClick={() => onRemove(index)} aria-label={`Remove photo ${index + 1}: ${photo.file.name}`}>×</button>
      </li>)}
    </ul>}
    <div className="report-photo-actions">
      <input id="report-photos-input" className="report-photo-input" type="file" accept={PHOTO_TYPES.join(',')} multiple disabled={full}
        aria-labelledby="photos-label" aria-describedby={['photos-help', error && 'photos-error'].filter(Boolean).join(' ')}
        onChange={event => { onAdd(Array.from(event.target.files || [])); event.target.value = '' }} />
      <label htmlFor="report-photos-input" className={`report-photo-button ${full ? 'report-photo-button--disabled' : ''}`} aria-hidden="true">
        <span aria-hidden="true">📷</span> {photos.length ? 'Add more photos' : 'Upload photos'}
      </label>
      <span className="report-photo-count" aria-live="polite">{photos.length} of {MAX_PHOTOS} added</span>
    </div>
    {error && <span className="report-error" id="photos-error" role="alert">{error}</span>}
  </div>
}
function PhotoGallery({ images }) {
  return <div className="report-field report-photos">
    <span>Photos</span>
    {images.length
      ? <ul className="report-photo-list" aria-label="Photos on this report">
        {images.map((image, index) => <li key={image.id ?? image.url} className="report-photo">
          <a href={image.url} target="_blank" rel="noreferrer"><img src={image.url} alt={`Photo ${index + 1} on this report`} /></a>
        </li>)}
      </ul>
      : <small>No photos on this report.</small>}
  </div>
}
// In view mode, show a saved value even if it is not in today's list
// (older reports and sample dashboard data can use other names).
const keepOption = (value, list) => (value && !list.includes(value) ? <option value={value}>{value}</option> : null)

function Section({ title, subtitle, children }) {
  return <section className="report-section"><div className="report-section-title"><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><div className="report-section-body">{children}</div></section>
}

/**
 * Page 4: lost/found report form. Submits to the Django backend (POST /api/reports/).
 *
 * With `viewReport` ({ formId, statusLabel, values, images, fromBackend }) the
 * same page shows a saved report, filled in and read-only. The My Account
 * dashboard opens reports this way (see ReportViewPage).
 */
export default function ReportPage({ onNavigate, onSubmitted, viewReport, session }) {
  const readOnly = Boolean(viewReport)
  const formRef = useRef(null)
  const [values, setValues] = useState(() => viewReport?.values ?? INITIAL_REPORT)
  const [touched, setTouched] = useState({})             // fields the user has left after typing
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [serverErrors, setServerErrors] = useState({})   // field errors returned by the backend
  const [formMessage, setFormMessage] = useState('')     // problems not tied to one field
  const [sending, setSending] = useState(false)
  const [photos, setPhotos] = useState([])               // [{ file, url }]
  const [photoError, setPhotoError] = useState('')

  // Free the preview images when the page closes.
  const photosRef = useRef(photos)
  useEffect(() => { photosRef.current = photos }, [photos])
  useEffect(() => () => photosRef.current.forEach(photo => URL.revokeObjectURL(photo.url)), [])

  function addPhotos(files) {
    const { accepted, errors } = checkPhotos(files, photos.length)
    setPhotos(previous => [...previous, ...accepted.map(file => ({ file, url: URL.createObjectURL(file) }))])
    setPhotoError(errors.join(' '))
  }

  function removePhoto(index) {
    URL.revokeObjectURL(photos[index].url)
    setPhotos(previous => previous.filter((_, i) => i !== index))
    setPhotoError('')
  }

  const clientErrors = validateReport(values)
  const errorFor = name => serverErrors[name] || ((submitAttempted || touched[name]) ? clientErrors[name] : undefined)

  function update(name, value) {
    setValues(previous => ({ ...previous, [name]: value }))
    if (serverErrors[name]) setServerErrors(previous => ({ ...previous, [name]: undefined }))
  }

  // Map pin from CampusMapPicker: { latitude, longitude, source, accuracy } or null.
  function setPin(pin) {
    setValues(previous => ({
      ...previous,
      mapLatitude: pin?.latitude ?? '',
      mapLongitude: pin?.longitude ?? '',
      mapSource: pin?.source ?? '',
      mapAccuracy: pin?.accuracy ?? '',
    }))
    setServerErrors(previous => ({ ...previous, mapLatitude: undefined, mapLongitude: undefined, mapSource: undefined, mapAccuracy: undefined }))
  }

  function leave(name) {
    if (name === 'studentId') update('studentId', values.studentId.trim().toUpperCase())
    if (String(values[name] ?? '').trim()) setTouched(previous => ({ ...previous, [name]: true }))
  }

  const inputProps = (name, helpId) => {
    const error = errorFor(name)
    const describedBy = [helpId, error && `${name}-error`].filter(Boolean).join(' ') || undefined
    return {
      name: REPORT_FIELDS[name],
      value: values[name],
      onChange: event => update(name, event.target.value),
      onBlur: () => leave(name),
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy,
    }
  }
  const fieldProps = name => ({ error: errorFor(name), errorId: `${name}-error` })

  function focusFirstError(errors) {
    const form = formRef.current
    if (!form) return
    const first = Array.from(form.elements).find(element => errors[element.name])
    first?.focus()
  }

  async function submit(event) {
    event.preventDefault()
    if (readOnly) return
    setSubmitAttempted(true)
    setFormMessage('')

    const errors = validateReport(values)
    const count = Object.keys(errors).length
    if (count > 0) {
      setFormMessage(`Please fix ${count === 1 ? 'the highlighted field' : `the ${count} highlighted fields`} below.`)
      focusFirstError(errors)
      return
    }

    setSending(true)
    try {
      // Sent as form data so photos can go with the report.
      // The browser sets the Content-Type header itself.
      const body = new FormData()
      for (const [key, value] of Object.entries({ ...values, studentId: values.studentId.trim().toUpperCase() })) {
        body.append(key, typeof value === 'boolean' ? String(value) : value ?? '')
      }
      photos.forEach(photo => body.append('images', photo.file))
      const response = await fetch(API_URL, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-CSRFToken': session?.csrfToken || '',
        },
        body,
      })

      if (response.ok) {
        // The backend replies with the new form ID, e.g. { formId: 'L#591829326', ... }
        const submission = await response.json()
        onSubmitted?.(submission)
        onNavigate?.('report-confirmation')
        return
      }

      if (response.status === 400) {
        // The backend sends { fieldName: ['message'] } using the same field names as the form.
        const body = await response.json().catch(() => ({}))
        const fieldErrors = {}
        const otherMessages = []
        for (const [key, messages] of Object.entries(body)) {
          const message = Array.isArray(messages) ? messages[0] : String(messages)
          if (key in REPORT_FIELDS) fieldErrors[key] = message
          else if (key === 'images') setPhotoError((Array.isArray(messages) ? messages : [messages]).join(' '))
          else otherMessages.push(message)
        }
        setServerErrors(fieldErrors)
        setFormMessage(otherMessages[0] || 'Please fix the highlighted fields below.')
        focusFirstError(fieldErrors)
      } else if (response.status === 401 || response.status === 403) {
        const body = await response.json().catch(() => ({}))
        setFormMessage(body.detail || 'Please sign in to submit this report.')
      } else {
        setFormMessage('Something went wrong on the server. Please try again in a moment.')
      }
    } catch (error) {
      console.error('Error submitting report:', error)
      setFormMessage('Unable to connect to the server. Check your connection and try again.')
    } finally {
      setSending(false)
    }
  }

  const liabilityError = errorFor('liabilityAccepted')
  const needContact = contactRequired(values.reportType)

  return <div className="report-page">
    {readOnly ? (
      <header className="report-header">
        <div>
          <p className="report-kicker">FSC LOST &amp; FOUND · MY REPORT</p>
          <h1>Report {viewReport.formId}</h1>
          <p>This is the form as it was submitted. It cannot be changed here.</p>
        </div>
        <div className="report-header-side">
          <span>Status: {viewReport.statusLabel || 'Unknown'}</span>
        </div>
      </header>
    ) : (
      <header className="report-header">
        <div>
          <p className="report-kicker">FSC LOST &amp; FOUND · REPORT AN ITEM</p>
          <h1>Lost and Found Report</h1>
          <p>Choose whether you are reporting a lost item or a found item, then provide as much information as possible.</p>
        </div>
        <div className="report-header-side">
          {session?.authenticated && (
            <span className="report-user">
              {session.username}
            </span>
          )}
        </div>
      </header>
    )}

    {readOnly && !viewReport.fromBackend && <div className="report-info report-view-note">Showing the details saved on your dashboard (sample data). Sign in to see the full form and photos.</div>}
    {formMessage && <div className="report-form-message" role="alert">{formMessage}</div>}
    <form ref={formRef} onSubmit={submit} className="report-grid" noValidate aria-label={readOnly ? 'Submitted report (read-only)' : undefined}>
      <fieldset className="report-fieldset" disabled={readOnly}>
        <div className="report-column">
          <Section title="Personal information" subtitle={needContact
            ? 'How can we contact you about this item?'
            : 'Optional for found items. Campus Security has the item, so everything needed is on this form.'}>
            <Field label="Name" required={needContact} {...fieldProps('fullName')}><input {...inputProps('fullName')} placeholder={needContact ? 'Enter your full name' : 'Optional'} maxLength={100} autoComplete="name" required={needContact} /></Field>
            <Field label="Email address" required={needContact} {...fieldProps('email')}><input {...inputProps('email')} type="email" placeholder={needContact ? 'you@farmingdale.edu' : 'Optional'} autoComplete="email" maxLength={150} required={needContact} /></Field>
            <Field label="Student ID (RAM ID)" help="Optional. The letter R followed by exactly 8 digits, like R01234567." helpId="studentId-help" {...fieldProps('studentId')}><input {...inputProps('studentId', 'studentId-help')} placeholder="R01234567" maxLength={12} autoComplete="off" /></Field>
            <Field label="Phone" required={needContact} help={needContact ? '10-digit phone number.' : 'Optional. 10-digit phone number.'} helpId="phone-help" {...fieldProps('phone')}><input {...inputProps('phone', 'phone-help')} type="tel" placeholder="(516) 555-1234" autoComplete="tel" maxLength={25} required={needContact} /></Field>
            <div className="report-info">{needContact
              ? '🔒 Your contact details and RAM ID are only shared with Campus Security so they can reach you about this item.'
              : '🔒 If you leave contact details, only Campus Security can see them. You can skip them if you have already handed the item in.'}</div>
          </Section>
          <Section title="Item details" subtitle="Give identifying details that can help match the item.">
            <Field label="Category" required {...fieldProps('category')}><select {...inputProps('category')} required><option value="">Select category</option>{keepOption(values.category, REPORT_CATEGORIES)}{REPORT_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}</select></Field>
            <Field label="Item name" required {...fieldProps('itemName')}><input {...inputProps('itemName')} placeholder="e.g. Black umbrella, blue backpack" maxLength={120} required /></Field>
            <Field label="Description" required {...fieldProps('description')}><textarea {...inputProps('description')} rows={5} maxLength={1500} placeholder="Color, brand, distinctive marks, contents, etc." required /></Field>
            <Field label="Estimated value (USD)" {...fieldProps('estimatedValue')}><input {...inputProps('estimatedValue')} type="number" min="0" max="1000000" step="0.01" placeholder="Optional" /></Field>
            {readOnly
              ? <PhotoGallery images={viewReport.images || []} />
              : <PhotoPicker photos={photos} onAdd={addPhotos} onRemove={removePhoto} error={photoError} reportType={values.reportType} />}
          </Section>
        </div>
        <div className="report-column">
          <Section title="Report type" subtitle="Are you reporting a lost item or an item you found?">
            <Field label="Report type" required><select {...inputProps('reportType')} required><option value="lost">Lost item</option><option value="found">Found item</option></select></Field>
            <div className="report-choice-hint">{values.reportType === 'lost' ? 'I lost something and would like help finding it.' : 'I found something and want to help return it.'}</div>
          </Section>
          <Section title="Time and location" subtitle="Tell us when and where you last saw the item. The date and time tell Campus Security how recent the report is; if you're not sure, a best guess is fine.">
            <Field label={values.reportType === 'lost' ? 'Date last seen' : 'Date found'} required help="A best guess is OK." helpId="incidentDate-help" {...fieldProps('incidentDate')}><input {...inputProps('incidentDate', 'incidentDate-help')} type="date" max={new Date().toLocaleDateString('en-CA')} required /></Field>
            <Field label="Approximate time" required help="A best guess is OK." helpId="incidentTime-help" {...fieldProps('incidentTime')}><input {...inputProps('incidentTime', 'incidentTime-help')} type="time" required /></Field>
            <Field label="Campus location" help="Optional. Pick the closest building or area, or Other / Unsure." helpId="campusLocation-help" {...fieldProps('campusLocation')}><select {...inputProps('campusLocation', 'campusLocation-help')}><option value="">Select campus location</option>{keepOption(values.campusLocation, CAMPUS_LOCATIONS)}
              <optgroup label="Buildings">{CAMPUS_BUILDINGS.map(location => <option value={location} key={location}>{location}</option>)}</optgroup>
              <optgroup label="Outdoor and other areas">{CAMPUS_OTHER_LOCATIONS.map(location => <option value={location} key={location}>{location}</option>)}</optgroup>
            </select></Field>
          </Section>
          <Section title="Approximate location" subtitle="Optional. Tap the campus map where the item was lost or found, or use your device's location, then describe the spot.">
            <CampusMapPicker readOnly={readOnly} latitude={values.mapLatitude} longitude={values.mapLongitude} source={values.mapSource} accuracy={values.mapAccuracy}
              onChange={setPin} error={errorFor('mapLatitude') || errorFor('mapLongitude') || errorFor('mapSource') || errorFor('mapAccuracy')} />
            <div className="report-location-readout"><strong>Selected area</strong><span>{values.campusLocation || 'Not specified'}</span></div>
            <div className="report-info">ⓘ Add landmarks, building entrances, room numbers, or nearby locations to help identify the area. Do not include sensitive personal information.</div>
            <Field label="Describe the exact location" {...fieldProps('locationDetails')}><textarea {...inputProps('locationDetails')} rows={4} placeholder="e.g. Near the entrance to the library" maxLength={1000} /></Field>
          </Section>
          <Section title="Lost and Found Liability Notice">
            <p className="report-liability">FSC Lost &amp; Found cannot guarantee recovery or return of lost items. Item condition and descriptions cannot be guaranteed. This draft notice requires institutional/legal approval before production use.</p>
            <label className={`report-check ${liabilityError ? 'report-check--invalid' : ''}`}><input type="checkbox" name={REPORT_FIELDS.liabilityAccepted} checked={values.liabilityAccepted} onChange={e => update('liabilityAccepted', e.target.checked)} aria-invalid={liabilityError ? true : undefined} aria-describedby={liabilityError ? 'liabilityAccepted-error' : undefined} required /><span>I acknowledge the notice above.<span className="report-required" aria-hidden="true"> *</span></span></label>
            {liabilityError && <span className="report-error" id="liabilityAccepted-error" role="alert">{liabilityError}</span>}
            {!readOnly && <button className="report-submit" type="submit" disabled={sending}>{sending ? 'Submitting…' : <>Submit report <span aria-hidden="true">→</span></>}</button>}
          </Section>
        </div>
      </fieldset>
    </form>
    {onNavigate && <button type="button" className="report-back" onClick={() => onNavigate('my-account')}>← Back to My Account</button>}
  </div>

}
