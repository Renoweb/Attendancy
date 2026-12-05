'use client'
import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { ArrowLeft, Archive } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import AdminEmployeeDetail from '@/components/Admin/AdminEmployeeDetail'
import ThemeToggle from '@/components/ThemeToggle'
import ArchiveEmployeeButton from '@/components/Admin/ArchiveEmployeeButton'


export default function AdminEmployeePage() {
    const router = useRouter()
    const params = useParams()
    const [employee, setEmployee] = useState(null)
    const [attendance, setAttendance] = useState([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const fetchData = async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) {
                router.replace('/')
                return
            }

            // Check if admin
            const { data: adminData } = await supabase
                .from('employees')
                .select('is_admin, is_archived')
                .eq('id', user.id)
                .single()
            if (adminData?.is_archived) {
                alert('Your account is archived.')
                await supabase.auth.signOut()
                router.replace('/')
                return
            }
            if (!adminData?.is_admin) {
                alert('Access denied — admin only!')
                router.replace('/')
                return
            }

            // Fetch employee info
            const { data: emp } = await supabase
                .from('employees')
                .select('id, name, email, role, is_archived')
                .eq('id', params.id)
                .single()

            // Fetch attendance
            const { data: att } = await supabase
                .from('attendance')
                .select('date, status, work_summary')
                .eq('user_id', params.id)
                .order('date', { ascending: true })

            setEmployee(emp)
            setAttendance(att || [])
            setLoading(false)
        }

        fetchData()
    }, [params.id, router])

    return (
        <div className="min-h-screen bg-[#f6f7fb] dark:bg-black text-gray-900 dark:text-gray-100 px-4 py-6 sm:px-8 sm:py-10">
            <div className="max-w-[1280px] mx-auto">
                <div className="flex items-center justify-between gap-3 mb-5">
                    <button
                        onClick={() => router.back()}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" /> Back
                    </button>
                    {employee && (
                        <div className="flex items-center gap-2.5">
                            {employee.is_archived && (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/20">
                                    <Archive className="w-3.5 h-3.5" /> Archived
                                </span>
                            )}
                            <ArchiveEmployeeButton employeeId={employee.id} isArchived={employee.is_archived} />
                        </div>
                    )}
                </div>

                {loading ? (
                    <div className="space-y-5 animate-pulse">
                        <div className="h-40 rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f]" />
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                            <div className="lg:col-span-7 h-[520px] rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f]" />
                            <div className="lg:col-span-5 h-[320px] rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f]" />
                        </div>
                    </div>
                ) : employee ? (
                    <AdminEmployeeDetail employee={employee} attendance={attendance} />
                ) : (
                    <div className="py-24 text-center text-gray-500 dark:text-gray-400">Employee not found.</div>
                )}
            </div>
            <ThemeToggle />
        </div>
    )
}
