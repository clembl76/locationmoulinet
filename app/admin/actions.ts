'use server'

import { requireAdmin } from '@/lib/auth'
import { generateMonthlyRents } from '@/lib/adminData'
import { revalidatePath } from 'next/cache'

export async function generateRentsAction(year: number, month: number) {
  await requireAdmin('generateRentsAction')
  const result = await generateMonthlyRents(year, month)
  revalidatePath('/admin')
  return result
}
