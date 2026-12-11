'use client'

import { useState } from 'react'

export default function ExportLeasesButton({ currentYear }: { currentYear: number }) {
  const [year, setYear] = useState(currentYear)

  const years = Array.from({ length: currentYear - 2016 + 1 }, (_, i) => currentYear - i)

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Année de l'export des baux"
        value={year}
        onChange={e => setYear(Number(e.target.value))}
        className="text-xs border border-gray-200 rounded-lg px-2 py-1 text-gray-600 focus:outline-none focus:ring-2 focus:ring-teal/30"
      >
        {years.map(y => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
      <a
        href={`/api/admin/export-leases?year=${year}`}
        download
        className="inline-flex items-center min-h-11 md:min-h-0 text-xs font-medium px-3 py-1 rounded-full border border-gray-200 text-gray-600 hover:border-teal hover:text-teal transition-colors"
      >
        Exporter CSV
      </a>
    </div>
  )
}
