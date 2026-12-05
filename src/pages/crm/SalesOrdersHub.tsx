import React from 'react'
import { ShoppingBag, BarChart3, ShieldAlert } from 'lucide-react'
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom'
import { FinishedGoodsOrdersView } from '@/pages/inventory/FinishedGoodsOrdersView'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { GlassCard } from '@/components/ui/GlassCard'
import { PageHelpButton } from '@/components/help/PageHelpButton'
import { useAuth } from '@/contexts/AuthContext'

interface SalesOrdersHubProps {
  isStoresMode?: boolean
  isFinanceMode?: boolean
}

export const SalesOrdersHub: React.FC<SalesOrdersHubProps> = ({
  isStoresMode = false,
  isFinanceMode = false,
}) => {
  const { user, can } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const isFinanceRole = Boolean(
    isFinanceMode || location.pathname.startsWith('/finance/purchase-orders')
  )

  const hasFinanceAccess = Boolean(
    can('finance.reports.view') ||
    can('finance.invoices.view') ||
    can('finance.accounting.view') ||
    user?.role === 'finance' ||
    user?.role === 'accountant' ||
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase().includes('finance') ||
    user?.roleName?.toLowerCase().includes('account')
  )

  if (isFinanceRole && !hasFinanceAccess) {
    return (
      <div className="py-16 flex justify-center">
        <GlassCard className="p-8 max-w-md text-center space-y-3 border border-rose-500/30">
          <div className="mx-auto w-12 h-12 flex items-center justify-center bg-rose-500/10 text-rose-500 border border-rose-500/20">
            <ShieldAlert size={24} />
          </div>
          <h2 className="text-lg font-bold text-primary">Finance Authorization Required</h2>
          <p className="text-xs text-muted">
            You do not have permission to view Purchase Orders for Finance. This section is restricted to authorized Finance users only.
          </p>
        </GlassCard>
      </div>
    )
  }

  const isStoreRole = Boolean(
    !isFinanceRole && (
      isStoresMode ||
      location.pathname.startsWith('/inventory/sales-orders') ||
      searchParams.get('view') === 'stores' ||
      user?.role === 'store_keeper' ||
      user?.role === 'store_assistant' ||
      user?.roleName?.toLowerCase().includes('store') ||
      user?.roleName?.toLowerCase().includes('warehouse')
    )
  );

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-theme-subtle">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-none bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            <ShoppingBag size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-primary tracking-tight">
                {isFinanceRole
                  ? 'Purchase Orders for Finance'
                  : isStoreRole
                  ? 'Sales Orders for Stores'
                  : 'Sales Orders & Commercial Dispatch'}
              </h1>
              <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30 text-xs font-semibold uppercase tracking-wider rounded-none">
                {isFinanceRole ? 'Finance Read-Only' : isStoreRole ? 'Stores Dispatch' : 'CRM Orders'}
              </Badge>
            </div>
            <p className="text-xs text-muted mt-0.5">
              {isFinanceRole
                ? 'Read-only view of created sales orders for Finance verification and reference.'
                : isStoreRole 
                ? 'Store dispatch station for client sales orders, security gate passes and delivery quantities.'
                : 'Approved commercial orders, sales order PDFs, invoice conversions, and security gate pass dispatches.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isStoreRole && !isFinanceRole && (
            <Button
              variant="ghost"
              size="sm"
              icon={BarChart3}
              onClick={() => navigate('/crm/reports')}
              className="text-xs border border-theme-subtle hover:bg-surface2 text-blue-600 dark:text-blue-400"
            >
              Sales Reports
            </Button>
          )}
          <PageHelpButton moduleId={isFinanceRole ? 'finance-purchase-orders' : isStoreRole ? 'inventory-sales-orders' : 'crm-sales-orders'} />
        </div>
      </div>

      {/* Main Finished Goods & Sales Orders View */}
      <FinishedGoodsOrdersView isStoresView={isStoreRole} isFinanceView={isFinanceRole} />
    </div>
  )
}
