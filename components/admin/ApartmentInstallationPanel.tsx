'use client'

import { useId, useState } from 'react'
import { useKeyedLoad } from '@/lib/useKeyedLoad'
import {
  getInstallationAction,
  updateInstallationAction,
  updateChargesTypeAction,
  type SaveResult,
} from '@/app/admin/inventory/summaryActions'
import type { EdlInstallation } from '@/lib/adminData'
import { buttonClass } from '@/lib/buttonStyles'

const inputCls = 'border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal/30 w-full'

const METER_READINGS_TEMPLATE = `ELECTRICITE
HC Été : KWh
HC Hiver : KWh
HP Été : KWh
HP Hiver : KWh

EAU
 m3`

export default function ApartmentInstallationPanel({ apartmentId }: { apartmentId: string }) {
  const uid = useId()
  const [open, setOpen] = useState(true)
  const [installation, setInstallation] = useState<EdlInstallation | null>(null)
  const [editing, setEditing] = useState(false)
  const [draftHot, setDraftHot] = useState('')
  const [draftHeating, setDraftHeating] = useState('')
  const [saving, setSaving] = useState(false)

  // Charges
  const [chargesType, setChargesType] = useState<'forfait' | 'compteurs'>('forfait')
  const [meterReadings, setMeterReadings] = useState('')
  const [savingCharges, setSavingCharges] = useState(false)
  const [saveError, setSaveError] = useState('')

  const { loading, error: loadError } = useKeyedLoad(
    apartmentId,
    () => getInstallationAction(apartmentId),
    inst => {
      setInstallation(inst)
      const ct = (inst?.charges_type ?? 'forfait') === 'compteurs' ? 'compteurs' : 'forfait'
      setChargesType(ct)
      setMeterReadings(inst?.meter_readings ?? '')
    },
    'Installations',
  )

  function startEdit() {
    setDraftHot(installation?.hot_water ?? '')
    setDraftHeating(installation?.heating ?? '')
    setEditing(true)
  }

  async function persist(save: () => Promise<SaveResult>): Promise<boolean> {
    setSaveError('')
    let message: string
    try {
      const result = await save()
      if (result.ok) return true
      message = result.error
    } catch (e) {
      message = e instanceof Error ? e.message : 'Erreur inconnue'
    }
    console.error('Installations : échec de l\'enregistrement', apartmentId, message)
    setSaveError(message)
    return false
  }

  async function handleSave() {
    setSaving(true)
    const hot = draftHot.trim() || null
    const heat = draftHeating.trim() || null
    const saved = await persist(() => updateInstallationAction(apartmentId, hot, heat))
    setSaving(false)
    if (!saved) return
    setInstallation(prev => ({ ...(prev ?? { charges_type: null, meter_readings: null, deposit_notes: null, tenant_notes_exit: null }), hot_water: hot, heating: heat }))
    setEditing(false)
  }

  async function handleChargesTypeChange(newType: 'forfait' | 'compteurs') {
    const previousType = chargesType
    const previousReadings = meterReadings
    setChargesType(newType)
    const readings = newType === 'compteurs'
      ? (meterReadings || METER_READINGS_TEMPLATE)
      : null
    if (newType === 'compteurs' && !meterReadings) {
      setMeterReadings(METER_READINGS_TEMPLATE)
    }
    setSavingCharges(true)
    const saved = await persist(() => updateChargesTypeAction(apartmentId, newType, readings))
    setSavingCharges(false)
    if (!saved) {
      setChargesType(previousType)
      setMeterReadings(previousReadings)
      return
    }
    setInstallation(prev => ({
      ...(prev ?? { hot_water: null, heating: null, deposit_notes: null, tenant_notes_exit: null }),
      charges_type: newType,
      meter_readings: readings,
    }))
  }

  async function handleMeterReadingsBlur() {
    if (chargesType !== 'compteurs') return
    setSavingCharges(true)
    const saved = await persist(() => updateChargesTypeAction(apartmentId, 'compteurs', meterReadings || null))
    setSavingCharges(false)
    if (!saved) return
    setInstallation(prev => ({
      ...(prev ?? { hot_water: null, heating: null, deposit_notes: null, tenant_notes_exit: null }),
      charges_type: 'compteurs',
      meter_readings: meterReadings || null,
    }))
  }

  const hasValues = installation && (installation.hot_water || installation.heating)

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className={`px-6 py-4 flex items-center justify-between ${open ? 'border-b border-gray-100' : ''}`}>
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 min-h-11 text-base font-semibold text-gray-900 hover:text-teal transition-colors"
        >
          <span className="text-xs text-gray-400" aria-hidden="true">{open ? '▼' : '▶'}</span>
          Installations
        </button>
        {open && !loading && !loadError && !editing && (
          <button
            onClick={startEdit}
            className={buttonClass()}
          >
            {hasValues ? 'Modifier' : '+ Ajouter'}
          </button>
        )}
      </div>

      {open && (
        loading ? (
          <p className="text-sm text-gray-400 p-6">Chargement…</p>
        ) : loadError ? (
          <p role="alert" className="text-sm text-red-500 p-6">Impossible de charger les installations : {loadError}</p>
        ) : (
          <div className="p-6 space-y-4">
            {/* Eau chaude / Chauffage */}
            {editing ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor={`${uid}-f1`} className="block text-xs font-semibold text-gray-500 mb-1">Eau chaude</label>
                    <input id={`${uid}-f1`}
                      type="text"
                      value={draftHot}
                      onChange={e => setDraftHot(e.target.value)}
                      placeholder="Ex. Électrique, Gaz…"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-f2`} className="block text-xs font-semibold text-gray-500 mb-1">Chauffage</label>
                    <input id={`${uid}-f2`}
                      type="text"
                      value={draftHeating}
                      onChange={e => setDraftHeating(e.target.value)}
                      placeholder="Ex. Gaz, Électrique…"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className={buttonClass()}
                  >
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                  <button
                    onClick={() => { setEditing(false); setSaveError('') }}
                    className={buttonClass({ variant: 'ghost' })}
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              <div>
                {hasValues ? (
                  <div className="space-y-1 text-sm text-gray-700">
                    {installation.hot_water && (
                      <div>
                        <span className="text-gray-400">Eau chaude : </span>
                        {installation.hot_water}
                      </div>
                    )}
                    {installation.heating && (
                      <div>
                        <span className="text-gray-400">Chauffage : </span>
                        {installation.heating}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-gray-400 italic">Non renseigné</p>
                )}
              </div>
            )}

            {saveError && <p role="alert" className="text-xs text-red-500">Enregistrement impossible : {saveError}</p>}

            {/* Toggle Charges */}
            <div className="border-t border-gray-100 pt-4 space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Charges</span>
                {savingCharges && <span className="text-xs text-gray-400">Enregistrement…</span>}
                <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
                  <button
                    type="button"
                    onClick={() => handleChargesTypeChange('forfait')}
                    className={`px-3 py-1.5 transition-colors ${
                      chargesType === 'forfait'
                        ? 'bg-gray-900 text-white font-semibold'
                        : 'bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Charges au forfait
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChargesTypeChange('compteurs')}
                    className={`px-3 py-1.5 transition-colors border-l border-gray-200 ${
                      chargesType === 'compteurs'
                        ? 'bg-gray-900 text-white font-semibold'
                        : 'bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Relevé des compteurs
                  </button>
                </div>
              </div>

              {chargesType === 'forfait' ? (
                <p className="text-sm text-gray-700">Charges au forfait</p>
              ) : (
                <textarea
                  value={meterReadings}
                  onChange={e => setMeterReadings(e.target.value)}
                  onBlur={handleMeterReadingsBlur}
                  rows={9}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal/30 resize-y"
                  placeholder={METER_READINGS_TEMPLATE}
                />
              )}
            </div>
          </div>
        )
      )}
    </div>
  )
}
