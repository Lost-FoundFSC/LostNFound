/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AboutPage from './AboutPage'
import ContactPage from './ContactPage'

describe('AboutPage', () => {
  it('introduces the site and lists the team', () => {
    render(<AboutPage onNavigate={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'About Us' })).toBeInTheDocument()
    expect(screen.getByText(/lost and found app for Farmingdale State College/)).toBeInTheDocument()
    for (const name of ['Miguel Ventura', 'Henri Pothier', 'Isaac Temitope Abolarinwa', 'Matthew Quintanilla', 'Fatima Manzar', 'Shatlyn Henriquez']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(screen.getByText('Scrum Master & Developer')).toBeInTheDocument()
  })

  it('shows Campus Security and links to Contact Us', () => {
    const onNavigate = vi.fn()
    render(<AboutPage onNavigate={onNavigate} />)
    expect(screen.getByRole('link', { name: 'police@farmingdale.edu' })).toHaveAttribute('href', 'mailto:police@farmingdale.edu')
    fireEvent.click(screen.getByRole('button', { name: /Contact Campus Security/ }))
    expect(onNavigate).toHaveBeenCalledWith('contact-us')
  })
})

describe('ContactPage', () => {
  it('gives the Campus Security email and phone', () => {
    render(<ContactPage onNavigate={vi.fn()} />)
    expect(screen.getByRole('link', { name: /police@farmingdale.edu/ })).toHaveAttribute('href', 'mailto:police@farmingdale.edu')
    expect(screen.getByRole('link', { name: /934-420-2702/ })).toHaveAttribute('href', 'tel:+19344202702')
    expect(screen.getByRole('link', { name: '934-420-2111' })).toHaveAttribute('href', 'tel:+19344202111')
  })

  it('links to reporting and search', () => {
    const onNavigate = vi.fn()
    render(<ContactPage onNavigate={onNavigate} />)
    fireEvent.click(screen.getByRole('button', { name: /Report an item/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Search items' }))
    expect(onNavigate.mock.calls).toEqual([['forms'], ['search']])
  })
})
