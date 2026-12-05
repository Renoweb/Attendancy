'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import Image from 'next/image'

export default function UserInfo() {
    const [userData, setUserData] = useState(null)

    useEffect(() => {
        const fetchUser = async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (user) {
                setUserData({
                    name: user.user_metadata?.full_name || user.email,
                    avatar: user.user_metadata?.avatar_url || '/default-avatar.png',
                    email: user.email,
                })
            }
        }

        fetchUser()
    }, [])

    if (!userData) return <div className="w-9 h-9 rounded-full bg-gray-100 dark:bg-[#1a1a1a] animate-pulse" />

    return (
        <div className="flex items-center gap-2.5 pl-1 pr-1 sm:pr-3 py-1 rounded-full border border-gray-200 dark:border-[#222222] bg-white dark:bg-[#111111] min-w-0 max-w-[260px]">
            <Image
                width={64}
                height={64}
                src={userData.avatar}
                alt="User Avatar"
                className="w-8 h-8 shrink-0 rounded-full object-cover"
            />
            <div className="hidden sm:flex flex-col leading-tight min-w-0">
                <span className="text-sm font-semibold truncate">{userData.name}</span>
                <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{userData.email}</span>
            </div>
        </div>
    )
}
