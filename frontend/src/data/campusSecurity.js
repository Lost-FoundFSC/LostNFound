/** Farmingdale State College University Police (Campus Security) contact details,
 * from https://www.farmingdale.edu/university-police/ . Update here if they change. */
export const CAMPUS_SECURITY = {
  name: 'University Police',
  location: 'University Police Headquarters, Farmingdale State College, 2350 Broadhollow Road, Farmingdale, NY 11735',
  email: 'police@farmingdale.edu',
  phone: '934-420-2702',
  phoneHours: 'Monday–Friday, 8:30am–4:30pm',
  emergencyPhone: '934-420-2111',
  emergencyHours: '24 hours a day, 7 days a week',
  website: 'https://www.farmingdale.edu/university-police/',
}

export const TEAM = [
  { name: 'Miguel Ventura', role: 'Scrum Master & Developer' },
  { name: 'Henri Pothier', role: 'Developer' },
  { name: 'Isaac Temitope Abolarinwa', role: 'Developer' },
  { name: 'Matthew Quintanilla', role: 'Developer' },
  { name: 'Fatima Manzar', role: 'Developer' },
  { name: 'Shatlyn Henriquez', role: 'Developer' },
]

export const telLink = number => `tel:+1${number.replace(/\D/g, '')}`
