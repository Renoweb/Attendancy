'use client'
import { supabase } from '@/lib/supabaseClient'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export default function LogoutButton() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)

    const handleLogout = async () => {
        setLoading(true)
        const { error } = await supabase.auth.signOut()
        setLoading(false)

        if (error) {
            console.error('Logout failed:', error)
            alert('Something went wrong while logging out.')
            return
        }

        // Redirect to home/login page
        router.push('/')
    }

    return (
        <button
            onClick={handleLogout}
            disabled={loading}
            title="Logout"
            className="inline-flex items-center gap-2 h-10 px-3 sm:px-4 rounded-xl text-sm font-medium border border-gray-200 dark:border-[#222222] bg-white dark:bg-[#111111] text-gray-700 dark:text-gray-300 hover:text-red-600 hover:border-red-200 dark:hover:text-red-400 dark:hover:border-red-500/30 active:scale-95 disabled:opacity-50 transition-colors"
        >
            <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.8}
                stroke="currentColor"
                className="w-5 h-5"
            >
                <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6A2.25 2.25 0 005.25 5.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9"
                />
            </svg>

            <span className="hidden sm:inline">{loading ? 'Logging out...' : 'Logout'}</span>
        </button>
    )
}
