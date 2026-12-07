/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SearchPage from './SearchPage'

describe('SearchPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        semester: 'Fall 2026',
        results: [{
          formId: 'L#123456789',
          reportType: 'lost',
          itemName: 'Blue backpack',
          category: 'Accessories',
          campusLocation: 'Greenley Library',
          incidentDate: '2026-10-20',
          status: 'reported',
        }],
      }),
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the current-semester scope and opens the selected report', async () => {
    const onViewItem = vi.fn()
    render(<SearchPage onViewItem={onViewItem} />)

    expect(await screen.findByText(/lost reports from Fall 2026/i)).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'View Blue backpack report' }))
    expect(onViewItem).toHaveBeenCalledWith(expect.objectContaining({
      formId: 'L#123456789',
      itemName: 'Blue backpack',
    }))
  })
})
