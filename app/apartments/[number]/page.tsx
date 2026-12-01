import { runSqlAdmin, APT_TEMPORARILY_UNAVAILABLE } from '@/lib/adminData'
import ApartmentDetail, { ApartmentDetailData } from '@/components/ApartmentDetail'
import { notFound } from 'next/navigation'
import { publicFontClassName } from '@/lib/fonts'
import { sql, sqlText } from '@/lib/sqlSafe'
import { isApartmentNumber } from '@/lib/inputValidation'

export default async function Page({
  params,
}: {
  params: Promise<{ number: string }>
}) {
  const { number } = await params
  // Segment d'URL public : on écarte d'emblée tout ce qui ne ressemble pas à un numéro d'appartement.
  if (!isApartmentNumber(number)) notFound()

  const rows = await runSqlAdmin<ApartmentDetailData>(sql`
    SELECT
      a.id,
      a.number,
      a.type::text,
      a.surface_area,
      a.floor,
      a.floor_label,
      a.orientation,
      a.description,
      a.rent_excluding_charges,
      a.charges,
      a.rent_including_charges,
      a.mezzanine,
      ${APT_TEMPORARILY_UNAVAILABLE} AS temporarily_unavailable,
      json_build_object(
        'address', b.address,
        'short_name', b.short_name,
        'charges_model', b.charges_model
      ) AS buildings,
      COALESCE(
        (SELECT json_agg(json_build_object('move_out_inspection_date', l.move_out_inspection_date::text))
         FROM leases l WHERE l.apartment_id = a.id),
        '[]'::json
      ) AS leases
    FROM apartments a
    JOIN buildings b ON b.id = a.building_id
    WHERE a.number = ${sqlText(number)}
    LIMIT 1
  `)

  const apartment = rows[0]
  if (!apartment) notFound()

  return (
    <div className={publicFontClassName}>
      <ApartmentDetail apartment={apartment} />
    </div>
  )
}
