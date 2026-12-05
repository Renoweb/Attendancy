'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabaseClient'

export default function ArchiveEmployeeButton({ employeeId, isArchived }) {
    const [loading, setLoading] = useState(false)
    const router = useRouter()

    const handleToggleArchive = async () => {
        const action = isArchived ? 'unarchive' : 'archive'
        const confirmAction = confirm(`Are you sure you want to ${action} this employee?`)
        
        if (!confirmAction) return

        setLoading(true)
        
        const { error } = await supabase
            .from('employees')
            .update({ is_archived: !isArchived })
            .eq('id', employeeId)

        setLoading(false)

        if (error) {
            console.error('Error toggling archive status:', error)
            alert('Failed to update employee status.')
        } else {
            alert(`Employee successfully ${isArchived ? 'unarchived' : 'archived'}.`)
            router.refresh()
            // Optionally, if archived, we could redirect back to the admin list
            if (!isArchived) {
                router.push('/admin')
            }
        }
    }

    return (
        <button
            onClick={handleToggleArchive}
            disabled={loading}
            className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors active:scale-[0.97] ${
                isArchived
                    ? 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-500/25 dark:text-emerald-300 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15'
                    : 'border-red-200 text-red-600 bg-white hover:bg-red-50 dark:border-red-500/25 dark:text-red-400 dark:bg-transparent dark:hover:bg-red-500/10'
            } disabled:opacity-50`}
        >
            {loading ? 'Processing...' : isArchived ? 'Unarchive Employee' : 'Archive Employee'}
        </button>
    )
}
