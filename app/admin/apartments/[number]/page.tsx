import { getAdminApartmentDetail, getRentForMonth, getUnpaidRentsForLease, getGuarantorForLease, type RentRecord } from '@/lib/adminData'
import { getBankPaymentsForLease, bankingErrorMessage, type LeaseBankPayment } from '@/lib/bankTransactions'
import { MONTH_LABELS } from '@/lib/monthLabels'
import { getRentPaymentStatus, formatEuros } from '@/lib/rentStatus'
import { buttonClass } from '@/lib/buttonStyles'
import { getDriveTenantFolderUrl, getDriveEdlEntryUrl } from '@/lib/quittance'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import QuittanceButton from '@/components/admin/QuittanceButton'
import DepositPaidCheckbox from '@/components/admin/DepositPaidCheckbox'
import AttestationLocationButton from '@/components/admin/AttestationLocationButton'
import InsuranceCheckbox from '@/components/admin/InsuranceCheckbox'
import DocusignUrls from '@/components/admin/DocusignUrls'
import PreavisButton from '@/components/admin/PreavisButton'
import ClosingLeaseActions from '@/components/admin/ClosingLeaseActions'
import EdlEntreeEmailButton from '@/components/admin/EdlEntreeEmailButton'
import AttestationLoyerCafButton from '@/components/admin/AttestationLoyerCafButton'
import EdlSentCheckbox from '@/components/admin/EdlSentCheckbox'
import ListingPublishedCheckbox from '@/components/admin/ListingPublishedCheckbox'
import MoveInDateConfirmedCheckbox from '@/components/admin/MoveInDateConfirmedCheckbox'
import EditableLeaseDate from '@/components/admin/EditableLeaseDate'
import RentFollowUp from '@/components/admin/RentFollowUp'
import TemporarilyUnavailableToggle from '@/components/admin/TemporarilyUnavailableToggle'

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between py-2 border-b border-gray-50 last:border-0">
      <span className="text-sm text-gray-500">{label}</span>
      <span className="text-sm font-medium text-gray-900">{value ?? '—'}</span>
    </div>
  )
}

export default async function AdminApartmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>
  searchParams: Promise<{ lease?: string }>
}) {
  const { number } = await params
  const { lease } = await searchParams
  const apt = await getAdminApartmentDetail(number, lease)
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const leaseId = apt?.lease_id ?? null
  const [bankPayments, rentRecord, guarantor, driveLeaseUrl, driveEdlUrl, unpaidRents] = await Promise.all([
    leaseId
      ? getBankPaymentsForLease(leaseId).then(
          rows => ({ rows, error: null as string | null }),
          e => {
            console.error(`[AdminApartmentDetailPage] lecture des paiements bancaires impossible (appt ${number}, bail ${leaseId})`, e)
            return { rows: [] as LeaseBankPayment[], error: bankingErrorMessage(e) }
          },
        )
      : Promise.resolve({ rows: [] as LeaseBankPayment[], error: null as string | null }),
    apt?.lease_id ? getRentForMonth(apt.lease_id, year, month) : Promise.resolve(null),
    apt?.lease_id ? getGuarantorForLease(apt.lease_id) : Promise.resolve(null),
    apt?.tenant_last_name ? getDriveTenantFolderUrl(number, apt.tenant_last_name) : Promise.resolve(null),
    apt?.tenant_last_name ? getDriveEdlEntryUrl(number, apt.tenant_last_name) : Promise.resolve(null),
    apt?.lease_id ? getUnpaidRentsForLease(apt.lease_id, year, month) : Promise.resolve([] as RentRecord[]),
  ])

  if (!apt) notFound()

  const mois = now.toLocaleString('fr-FR', { month: 'long', year: 'numeric' })
  const isOccupied = !!apt.lease_id
  const isUnpaid = !!rentRecord && rentRecord.amount_received == null
  const rentStatus = rentRecord ? getRentPaymentStatus(rentRecord.amount_expected, rentRecord.amount_received) : null
  const isWrittenOff = isUnpaid && !!rentRecord?.written_off_at

  const hasTenant = !!apt.tenant_last_name
  const tenantName = hasTenant
    ? `${apt.tenant_first_name ?? ''} ${apt.tenant_last_name}`.trim()
    : null

  const isArchived = apt.lease_status === 'archived'
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const isClosing = !isArchived && !!apt.move_out_date && apt.move_out_date < today

  return (
    <div className="space-y-6">
      {/* Header */}
      <Link href="/admin/apartments" className="text-sm text-gray-400 hover:text-gray-600">
        ← Appartements
      </Link>

      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900">
          <a href={`/apartments/${apt.number}`} className="hover:text-teal transition-colors">
            Appartement {apt.number}
          </a>
        </h1>
        <span className="text-sm text-gray-400">{apt.building_short_name} · {apt.surface_area} m²</span>
        {isArchived && (
          <div className="ml-auto text-sm font-semibold px-3 py-1.5 rounded-full border bg-gray-50 text-gray-500 border-gray-200">
            Archivé
          </div>
        )}
        {isClosing && (
          <div className="ml-auto text-sm font-semibold px-3 py-1.5 rounded-full border bg-orange-50 text-orange-700 border-orange-200">
            En cours de clôture
          </div>
        )}
        {apt.temporarily_unavailable && (
          <div className="text-sm font-semibold px-3 py-1.5 rounded-full border bg-gray-50 text-gray-600 border-gray-200">
            Indisponible
          </div>
        )}
        {!isArchived && !isClosing && apt.move_out_date && (
          <div className="ml-auto text-sm font-semibold px-3 py-1.5 rounded-full border bg-amber-50 text-amber-700 border-amber-200">
            Départ prévu
          </div>
        )}
      </div>

      {isArchived && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl px-5 py-3 text-sm text-gray-500">
          Ce bail est archivé. Les informations sont disponibles en consultation uniquement.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-6">

          {/* Locataire */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Locataire</h2>
            {hasTenant ? (
              <>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-teal/10 flex items-center justify-center text-teal font-bold text-sm">
                    {(apt.tenant_first_name?.[0] ?? '') + (apt.tenant_last_name?.[0] ?? '')}
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900">{tenantName}</p>
                    <p className="text-xs text-gray-400">{apt.tenant_title ?? ''}</p>
                  </div>
                </div>
                <InfoRow label="Email" value={apt.tenant_email} />
                <InfoRow label="Téléphone" value={apt.tenant_phone} />
                <InfoRow
                  label="Entrée"
                  value={
                    !isArchived && apt.lease_id ? (
                      <EditableLeaseDate
                        leaseId={apt.lease_id}
                        aptNumber={apt.number}
                        field="move_in_inspection_date"
                        initialValue={apt.move_in_date}
                      />
                    ) : (
                      apt.move_in_date ? new Date(apt.move_in_date + 'T12:00:00').toLocaleDateString('fr-FR') : null
                    )
                  }
                />
                {!isArchived && apt.signing_date === apt.move_in_date && (
                  <MoveInDateConfirmedCheckbox
                    leaseId={apt.lease_id!}
                    aptNumber={apt.number}
                    initialValue={apt.lease_move_in_date_confirmed}
                  />
                )}
                {apt.move_out_date && (
                  <InfoRow
                    label="Sortie"
                    value={
                      <span className={isArchived ? 'text-gray-600' : 'text-amber-600'}>
                        {new Date(apt.move_out_date + 'T12:00:00').toLocaleDateString('fr-FR')}
                      </span>
                    }
                  />
                )}
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-gray-400">Appartement vacant.</p>
                {!isArchived && (
                  <a
                    href={`/admin/apartments/${apt.number}/nouveau-bail`}
                    className={buttonClass()}
                  >
                    + Créer un bail
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Garant */}
          {hasTenant && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Garant</h2>
              {guarantor ? (
                <>
                  <p className="font-semibold text-gray-900 mb-2">
                    {[guarantor.title, guarantor.first_name, guarantor.last_name].filter(Boolean).join(' ')}
                  </p>
                  {guarantor.email && <InfoRow label="Email" value={guarantor.email} />}
                  {guarantor.phone && <InfoRow label="Téléphone" value={guarantor.phone} />}
                </>
              ) : (
                <p className="text-sm text-gray-400">Aucun garant enregistré pour ce bail.</p>
              )}
            </div>
          )}

          {/* Paiements bancaires liés au bail (rapprochement côté base, lecture seule) */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
              Paiements bancaires
            </h2>
            <p className="text-xs text-gray-400 mb-4">
              Virements rattachés aux loyers de ce bail par le rapprochement bancaire.
            </p>
            {bankPayments.error ? (
              <p role="alert" className="text-sm text-red-600">{bankPayments.error}</p>
            ) : !leaseId ? (
              <p className="text-sm text-gray-400">Aucun bail en cours pour cet appartement.</p>
            ) : bankPayments.rows.length === 0 ? (
              <p className="text-sm text-gray-400">Aucun paiement bancaire rattaché à ce bail.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-50">
                      <th className="text-left py-2 pr-4 whitespace-nowrap">Date</th>
                      <th className="text-right py-2 pr-4 whitespace-nowrap">Montant</th>
                      <th className="text-left py-2 pr-4 whitespace-nowrap">Loyer</th>
                      <th className="text-left py-2">Libellé</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {bankPayments.rows.map(tx => {
                      const d = new Date(tx.transaction_date + 'T12:00:00')
                      const dateStr = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
                      const showAllocated = tx.allocated_amount != null && Number(tx.allocated_amount) !== Number(tx.amount)
                      return (
                        <tr key={`${tx.id}-${tx.rent_year}-${tx.rent_month}`}>
                          <td className="py-2 pr-4 text-gray-700 whitespace-nowrap">{dateStr}</td>
                          <td className="py-2 pr-4 text-right whitespace-nowrap font-medium text-green-600">
                            {formatEuros(tx.amount)}
                            {showAllocated && (
                              <span className="block text-xs font-normal text-gray-400">dont {formatEuros(tx.allocated_amount)} affectés</span>
                            )}
                          </td>
                          <td className="py-2 pr-4 text-gray-600 whitespace-nowrap">{MONTH_LABELS[tx.rent_month]} {tx.rent_year}</td>
                          <td className="py-2 text-gray-600 text-xs">{tx.label ?? '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-4">

          {/* Visibilité sur le site vitrine */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Site vitrine</p>
            <TemporarilyUnavailableToggle
              apartmentId={apt.id}
              aptNumber={apt.number}
              initialValue={apt.temporarily_unavailable}
            />
          </div>

          {/* Loyer du mois — masqué pour les baux archivés */}
          {!isArchived && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
                Loyer — {mois}
              </p>
              {!hasTenant ? (
                <p className="text-sm text-gray-400">Vacant</p>
              ) : rentRecord ? (
                <>
                  <div className="mb-3">
                    <p className="text-2xl font-bold text-gray-900">{rentRecord.amount_expected} €</p>
                    {rentRecord.is_prorata && rentRecord.prorata_days != null && (
                      <p className="text-xs text-amber-600 mt-0.5">
                        Prorata : {rentRecord.prorata_days} j sur {rentRecord.days_in_month} j
                        {' '}(loyer CC : {apt.rent_including_charges} €)
                      </p>
                    )}
                  </div>
                  {rentStatus === 'partial' ? (
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="w-4 h-4 text-orange-500 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}><path d="M5 12h14"/></svg>
                      <span className="text-orange-700 font-semibold text-sm">
                        Partiel — {formatEuros(rentRecord.amount_received)} reçus sur {formatEuros(rentRecord.amount_expected)}
                        {rentRecord.received_at && (
                          <span className="text-gray-400 font-normal ml-1">
                            le {new Date(rentRecord.received_at + 'T12:00:00').toLocaleDateString('fr-FR')}
                          </span>
                        )}
                      </span>
                    </div>
                  ) : rentStatus === 'paid' ? (
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="w-4 h-4 text-green-600 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}><path d="M20 6L9 17l-5-5"/></svg>
                      <span className="text-green-700 font-semibold text-sm">
                        Encaissé — {rentRecord.amount_received} €
                        {rentRecord.received_at && (
                          <span className="text-gray-400 font-normal ml-1">
                            le {new Date(rentRecord.received_at + 'T12:00:00').toLocaleDateString('fr-FR')}
                          </span>
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="w-4 h-4 text-red-500 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}><path d="M6 6l12 12M18 6L6 18"/></svg>
                      <span className="text-red-600 font-semibold text-sm">Non encaissé</span>
                    </div>
                  )}
                  {isUnpaid && !isWrittenOff && rentRecord && apt.lease_id && (
                    <QuittanceButton
                      rentId={rentRecord.id}
                      leaseId={apt.lease_id}
                      aptNumber={apt.number}
                      year={year}
                      month={month}
                    />
                  )}
                  <div className="mt-3">
                    <RentFollowUp
                      rentId={rentRecord.id}
                      aptNumber={apt.number}
                      initialNotes={rentRecord.notes}
                      initialWrittenOffAt={rentRecord.written_off_at}
                      unpaid={isUnpaid}
                    />
                  </div>
                </>
              ) : (
                <>
                  {apt.paid_this_month ? (
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="w-4 h-4 text-green-600 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}><path d="M20 6L9 17l-5-5"/></svg>
                      <span className="text-green-700 font-semibold text-sm">Encaissé (via transactions)</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="w-4 h-4 text-red-500 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}><path d="M6 6l12 12M18 6L6 18"/></svg>
                      <span className="text-red-600 font-semibold text-sm">Non encaissé</span>
                    </div>
                  )}
                  <p className="text-xs text-gray-400">
                    Loyers non générés pour ce mois. Utilisez le bouton du tableau de bord.
                  </p>
                </>
              )}
            </div>
          )}

          {/* Loyers impayés des mois précédents (irrécouvrables inclus) */}
          {unpaidRents.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
                Loyers impayés
              </p>
              <div className="space-y-5 divide-y divide-gray-50">
                {unpaidRents.map(r => (
                  <div key={r.id} className="pt-4 first:pt-0">
                    <p className="text-sm font-semibold text-gray-900 mb-2">
                      {MONTH_LABELS[r.month]} {r.year} — {r.amount_expected} €
                    </p>
                    {!r.written_off_at && (
                      <div className="mb-2">
                        <QuittanceButton
                          rentId={r.id}
                          leaseId={r.lease_id}
                          aptNumber={apt.number}
                          year={r.year}
                          month={r.month}
                        />
                      </div>
                    )}
                    <RentFollowUp
                      rentId={r.id}
                      aptNumber={apt.number}
                      initialNotes={r.notes}
                      initialWrittenOffAt={r.written_off_at}
                      unpaid
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Loyer détail */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Loyer</p>
            <InfoRow label="Hors charges" value={apt.rent_excluding_charges ? `${apt.rent_excluding_charges} €` : null} />
            <InfoRow label="Charges" value={apt.charges ? `${apt.charges} €` : null} />
            <InfoRow label="Total CC" value={<span className="font-bold text-gray-900">{apt.rent_including_charges} €</span>} />
          </div>

          {/* Actions clôture */}
          {isClosing && apt.lease_id && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Clôture</p>
              <ClosingLeaseActions
                leaseId={apt.lease_id}
                aptNumber={apt.number}
                initialEdlSigned={apt.lease_edl_signed}
                initialDepositReturned={apt.lease_deposit_returned}
              />
            </div>
          )}

          {/* Bail */}
          {isOccupied && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-2">
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Bail</h2>
              <InfoRow
                label="Début"
                value={
                  !isArchived && apt.lease_id ? (
                    <EditableLeaseDate
                      leaseId={apt.lease_id}
                      aptNumber={apt.number}
                      field="signing_date"
                      initialValue={apt.signing_date}
                    />
                  ) : (
                    apt.signing_date ? new Date(apt.signing_date + 'T12:00:00').toLocaleDateString('fr-FR') : null
                  )
                }
              />
              <InfoRow
                label="Fin"
                value={
                  !isArchived && apt.lease_id ? (
                    <EditableLeaseDate
                      leaseId={apt.lease_id}
                      aptNumber={apt.number}
                      field="end_date"
                      initialValue={apt.end_date}
                    />
                  ) : (
                    apt.end_date ? new Date(apt.end_date + 'T12:00:00').toLocaleDateString('fr-FR') : null
                  )
                }
              />
              <div className="space-y-2 my-2">
                {driveLeaseUrl && (
                  <a
                    href={driveLeaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-sm text-teal hover:text-gray-900 underline underline-offset-2"
                  >
                    Ouvrir le bail sur Google Drive →
                  </a>
                )}
              </div>
              {!isArchived && (
                <>
                  <DocusignUrls
                    leaseId={apt.lease_id!}
                    aptNumber={apt.number}
                    initialLeaseUrl={apt.lease_docusign_lease_url}
                    initialEdlUrl={apt.lease_docusign_edl_url}
                  />
                  {!isClosing && (
                    <div className="pt-2 space-y-2">
                      <PreavisButton
                        leaseId={apt.lease_id!}
                        aptNumber={apt.number}
                        currentMoveOut={apt.move_out_date}
                      />
                      {apt.move_out_date && (
                        <ListingPublishedCheckbox
                          leaseId={apt.lease_id!}
                          aptNumber={apt.number}
                          initialValue={apt.lease_listing_published}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
              {isArchived && apt.lease_docusign_lease_url && (
                <a
                  href={apt.lease_docusign_lease_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-sm text-teal hover:text-gray-900 underline underline-offset-2"
                >
                  Bail sur Docusign →
                </a>
              )}
            </div>
          )}

          {/* EDL */}
          {isOccupied && !isArchived && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-2">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">État des lieux</p>
              <a
                href={`/admin/inventory?apt=${apt.id}`}
                className={buttonClass({ fullWidth: true })}
              >
                Voir l&apos;EDL/Inventaire
              </a>
              <EdlSentCheckbox
                leaseId={apt.lease_id!}
                aptNumber={apt.number}
                initialValue={apt.lease_edl_sent}
              />
              <EdlEntreeEmailButton tenantEmail={apt.tenant_email} />
              {driveEdlUrl && (
                <a
                  href={driveEdlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-sm text-teal hover:text-gray-900 underline underline-offset-2"
                >
                  Ouvrir l&apos;EDL d&apos;entrée sur Google Drive →
                </a>
              )}
              {apt.lease_docusign_edl_url && (
                <a
                  href={apt.lease_docusign_edl_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-sm text-teal hover:text-gray-900 underline underline-offset-2"
                >
                  EDL Entrée sur Docusign →
                </a>
              )}
            </div>
          )}

          {/* Documents */}
          {isOccupied && !isArchived && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-2">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Documents</p>
              <DepositPaidCheckbox
                leaseId={apt.lease_id!}
                aptNumber={apt.number}
                depositAmount={apt.lease_deposit}
                initialPaid={apt.lease_deposit_paid}
              />
              <InsuranceCheckbox
                leaseId={apt.lease_id!}
                aptNumber={apt.number}
                initialValue={apt.lease_insurance_attestation}
              />
              <AttestationLocationButton
                leaseId={apt.lease_id!}
                aptNumber={apt.number}
                hasUnpaidRent={isUnpaid}
              />
              <AttestationLoyerCafButton
                leaseId={apt.lease_id!}
                aptNumber={apt.number}
                tenantIsUpToDate={!isUnpaid}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
