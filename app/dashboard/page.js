'use client'

import AttendanceSection from "@/components/AttendanceSection"
import CalendarSection from "@/components/CalendarSection"
import LogoutButton from "@/components/LogoutButton"
import OnboardingModal from "@/components/OnboardingModal"
import UserInfo from "@/components/UserInfo"
import AuthSync from "@/lib/AuthSync"
import QuickLinks from "@/components/QuickLinks"
import ThemeToggle from "@/components/ThemeToggle"
import Leaderboard from "@/components/Leaderboard"
import AmbienceProvider from "@/components/ambience/AmbienceProvider"
import AmbienceCard from "@/components/ambience/AmbienceCard"
import AmbienceBar from "@/components/ambience/AmbienceBar"
import { supabase } from "@/lib/supabaseClient"
import dayjs from "dayjs"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { motion } from "framer-motion"
import { CalendarCheck, PartyPopper, CalendarX, LayoutDashboard, Clock3 } from "lucide-react"
import { fetchFirstAttendanceDate, getMissedDays } from "@/lib/SharedFucntions"

function DashboardPageWrapper({ children }) {
    const router = useRouter()

    useEffect(() => {
        const check = async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) router.replace('/')
        }
        check()
    }, [router])

    return <>{children}</>
}


export default function DashboardPage() {
    const [stats, setStats] = useState({ holidays: 0, attendance: 0, missed: 0 });
    const [isAdmin, setIsAdmin] = useState(false);
    const [loading, setLoading] = useState(true)
    const [statsMonth, setStatsMonth] = useState(dayjs())
    const [firstName, setFirstName] = useState('')
    const firstDateRef = useRef(undefined) // cached first attendance date

    const router = useRouter()

    useEffect(() => {
        const loadStats = async (month = dayjs()) => {
            setLoading(true);
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return

            // Check if admin and if archived
            const { data: emp } = await supabase
                .from('employees')
                .select('is_admin, is_archived')
                .eq('id', user.id)
                .single()

            if (emp?.is_archived) {
                alert('Your account is archived. Please contact administration.')
                await supabase.auth.signOut()
                router.replace('/')
                return
            }

            if (emp?.is_admin) setIsAdmin(true)
            setStatsMonth(month)
            setFirstName((user.user_metadata?.full_name || user.email || '').split(/[\s@]/)[0])

            // 🗓️ Use selected month (from calendar)
            const startOfMonth = month.startOf('month').format('YYYY-MM-DD')
            const endOfMonth = month.endOf('month').format('YYYY-MM-DD')

            // 🎉 Count holidays
            const { data: holidays } = await supabase
                .from('holidays')
                .select('date')
                .gte('date', startOfMonth)
                .lte('date', endOfMonth)

            // ✅ Count attendance
            const { data: attendance } = await supabase
                .from('attendance')
                .select('date')
                .eq('user_id', user.id)
                .gte('date', startOfMonth)
                .lte('date', endOfMonth)

            const holidaysCount = holidays?.length || 0
            const attendanceCount = attendance?.length || 0

            // 🧮 Missed days: Mon–Sat working days with no attendance.
            // Sundays and holidays are never counted as missed.
            if (firstDateRef.current === undefined) {
                firstDateRef.current = await fetchFirstAttendanceDate(user.id)
            }
            const missed = getMissedDays({
                month,
                attendedSet: new Set((attendance || []).map(a => dayjs(a.date).format('YYYY-MM-DD'))),
                holidaySet: new Set((holidays || []).map(h => dayjs(h.date).format('YYYY-MM-DD'))),
                firstDate: firstDateRef.current || (attendanceCount ? dayjs(attendance[0].date).format('YYYY-MM-DD') : null),
            }).length

            setStats({
                holidays: holidaysCount,
                attendance: attendanceCount,
                missed,
            })
            setLoading(false);
        }

        // 🔹 Initial load (for current month)
        loadStats()

        // 🔁 When attendance is marked
        const handleAttendanceMarked = () => {
            if (!firstDateRef.current) firstDateRef.current = undefined // refetch after first ever attendance
            console.log('📅 Attendance marked → refreshing stats...')
            loadStats()
        }

        // 🔁 When calendar month changes
        const handleMonthChanged = (e) => {
            const monthString = e.detail // e.g. "2025-10"
            const selectedMonth = dayjs(monthString, 'YYYY-MM')
            console.log('🗓️ Month changed →', selectedMonth.format('MMMM YYYY'))
            loadStats(selectedMonth)
        }

        window.addEventListener('attendance-marked', handleAttendanceMarked)
        window.addEventListener('month-changed', handleMonthChanged)

        return () => {
            window.removeEventListener('attendance-marked', handleAttendanceMarked)
            window.removeEventListener('month-changed', handleMonthChanged)
        }
    }, [])





    const hour = dayjs().hour()
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
    const isThisMonth = statsMonth.isSame(dayjs(), 'month')

    const fade = (i) => ({
        initial: { opacity: 0, y: 14 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.45, delay: i * 0.07, ease: [0.22, 1, 0.36, 1] },
    })

    return (
        <DashboardPageWrapper>
          <AmbienceProvider>
            <OnboardingModal />
            <AuthSync />
            <QuickLinks />
            <ThemeToggle />

            <div className="min-h-screen bg-[#f6f7fb] dark:bg-black text-gray-900 dark:text-gray-100">
                {/* Top bar */}
                <header className="sticky top-0 z-30 border-b border-gray-200/70 dark:border-[#1a1a1a] bg-[#f6f7fb]/80 dark:bg-black/70 backdrop-blur-xl">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl grid place-items-center bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-500/20">
                                <Clock3 className="w-5 h-5" />
                            </div>
                            <span className="font-semibold tracking-tight hidden sm:block">Attendance</span>
                        </div>
                        <div className="flex items-center gap-2">
                            {isAdmin && (
                                <button
                                    onClick={() => router.push('/admin')}
                                    className="inline-flex items-center gap-2 h-10 px-3 sm:px-4 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition-all shadow-md shadow-blue-600/20"
                                >
                                    <LayoutDashboard className="w-4 h-4" />
                                    <span className="hidden sm:inline">Go to Admin Panel</span>
                                    <span className="sm:hidden">Admin</span>
                                </button>
                            )}
                            <UserInfo />
                            <LogoutButton />
                        </div>
                    </div>
                </header>

                <main className="amb-pad max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
                    {/* Greeting */}
                    <motion.div {...fade(0)}>
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                            {greeting}{firstName ? `, ${firstName}` : ''} 👋
                        </h1>
                        <p className="mt-1 text-gray-500 dark:text-gray-400">
                            Start your day, take breaks and log off from here.
                        </p>
                    </motion.div>

                    {/* Ambience music */}
                    <motion.div {...fade(1)}>
                        <AmbienceCard />
                    </motion.div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                        {/* Work day */}
                        <motion.div {...fade(1)} className="lg:col-span-7 flex flex-col">
                            <AttendanceSection />
                        </motion.div>

                        {/* Month stats + calendar */}
                        <motion.div {...fade(2)} className="lg:col-span-5 flex flex-col gap-4">
                            <div>
                                <div className="flex items-center justify-between mb-2 px-1">
                                    <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                                        {isThisMonth ? 'This month' : statsMonth.format('MMMM YYYY')}
                                    </span>
                                </div>
                                <div className="grid grid-cols-3 gap-3">
                                    <MiniStat loading={loading} icon={CalendarCheck} label="Total Attendance" value={stats.attendance}
                                        tone="text-blue-600 dark:text-blue-400" />
                                    <MiniStat loading={loading} icon={PartyPopper} label="Holidays" value={stats.holidays}
                                        tone="text-violet-600 dark:text-violet-400" />
                                    <MiniStat loading={loading} icon={CalendarX} label="Missed Days" value={stats.missed}
                                        tone={stats.missed ? 'text-red-500 dark:text-red-400' : ''} />
                                </div>
                            </div>
                            <CalendarSection />
                        </motion.div>
                    </div>

                    <motion.div {...fade(3)}>
                        <Leaderboard />
                    </motion.div>
                </main>
            </div>
            <AmbienceBar />
          </AmbienceProvider>
        </DashboardPageWrapper>
    )
}

function MiniStat({ icon: Icon, label, value, tone = '', loading }) {
    return (
        <div className="rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm p-4 min-w-0">
            <Icon className="w-4 h-4 text-gray-400" />
            {loading ? (
                <div className="mt-3 h-7 w-10 rounded-md bg-gray-100 dark:bg-[#1a1a1a] animate-pulse" />
            ) : (
                <motion.div key={value} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                    className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight ${tone}`}>
                    {value}
                </motion.div>
            )}
            <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 truncate">{label}</div>
        </div>
    )
}
