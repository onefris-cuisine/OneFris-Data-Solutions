import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CreditCard,
  Receipt,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { usePlatform } from '../../context/PlatformContext';
import type { AiUsageSummary, InvoiceRecord } from '../../types/platform';

export const BillingUsagePage: React.FC = () => {
  const { setActiveRoute, notify } = useApp();
  const {
    user,
    activeOrg,
    plans,
    supportedCurrencies,
    gateways,
    authFetch,
    refreshSession,
  } = usePlatform();

  const [currency, setCurrency] = useState(activeOrg?.billingCurrency || 'MWK');
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [provider, setProvider] = useState<'paychangu' | 'stripe'>('paychangu');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [aiUsage, setAiUsage] = useState<AiUsageSummary | null>(null);

  useEffect(() => {
    if (!activeOrg || !user) return;
    let active = true;
    (async () => {
      const res = await authFetch(`/api/platform/orgs/${activeOrg.id}`);
      if (!res.ok || !active) return;
      const data = await res.json();
      setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
      if (data.aiUsage) {
        setAiUsage({
          ...data.aiUsage,
          planLimit: data.plan?.limits?.maxAiRequestsPerMonth ?? 25,
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [activeOrg, user, authFetch]);

  const handlePlanAction = async (planId: string, action: 'subscribe' | 'start_trial' | 'cancel') => {
    if (!activeOrg) {
      setActiveRoute('organizations');
      return;
    }
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/subscription`, {
      method: 'POST',
      body: JSON.stringify({ planId, action, billingCycle: cycle, currency, provider }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 503) {
      notify('warning', 'Payment gateway not yet configured', data.error);
    } else if (!res.ok) {
      notify('error', 'Subscription action failed', data.error || 'Please try again.');
      return;
    } else {
      notify('success', 'Subscription updated', data.message || 'Changes saved.');
    }
    if (data.invoice) setInvoices((prev) => [data.invoice, ...prev]);
    await refreshSession();
  };

  const usedPct =
    aiUsage && aiUsage.planLimit
      ? Math.min(100, Math.round((aiUsage.currentMonthRequests / aiUsage.planLimit) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#10243A] dark:text-white">
            Billing &amp; AI Usage
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Configurable subscription plans, multi-currency pricing, transparent gateway status, and server-metered AI consumption.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 py-2"
          >
            {supportedCurrencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-md border border-slate-300 dark:border-[#2A4159] overflow-hidden">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`px-3 py-2 ${cycle === 'monthly' ? 'bg-[#10243A] text-white dark:bg-[#16A36A]' : 'bg-white dark:bg-[#101E2E]'}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle('annual')}
              className={`px-3 py-2 ${cycle === 'annual' ? 'bg-[#10243A] text-white dark:bg-[#16A36A]' : 'bg-white dark:bg-[#101E2E]'}`}
            >
              Annual
            </button>
          </div>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as 'paychangu' | 'stripe')}
            className="rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 py-2"
          >
            <option value="paychangu">PayChangu (MWK)</option>
            <option value="stripe">Stripe (Global)</option>
          </select>
        </div>
      </div>

      {/* Gateway readiness banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {gateways &&
          Object.entries(gateways).map(([key, gw]) => (
            <div
              key={key}
              className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5 flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-medium text-[#10243A] dark:text-white">{gw.label}</div>
                <div className="text-slate-500 mt-0.5">
                  {gw.configured ? 'Live server credentials detected' : 'Awaiting merchant secret key'}
                </div>
              </div>
              <span
                className={`font-mono text-[10px] px-2 py-0.5 rounded uppercase ${
                  gw.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {gw.configured ? 'Ready' : 'Not set'}
              </span>
            </div>
          ))}
      </div>

      {!user && (
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 flex items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <AlertCircle className="h-4 w-4 text-[#16A36A] shrink-0" />
            Sign in under Organizations &amp; Access to view invoices, AI quotas, or manage your subscription.
          </div>
          <button
            type="button"
            onClick={() => setActiveRoute('organizations')}
            className="rounded-md bg-[#16A36A] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
          >
            Sign In
          </button>
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {plans.map((plan) => {
          const price = cycle === 'annual' ? plan.annualPrices[currency] ?? 0 : plan.monthlyPrices[currency] ?? 0;
          const isCurrent = activeOrg?.planId === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-lg border p-4 flex flex-col justify-between bg-white dark:bg-[#101E2E] ${
                isCurrent ? 'border-[#16A36A]' : 'border-slate-200 dark:border-[#22364C]'
              }`}
            >
              <div className="space-y-3">
                <div>
                  <div className="font-display font-semibold text-base text-[#10243A] dark:text-white">
                    {plan.name}
                  </div>
                  <div className="text-[11px] text-slate-500">{plan.audience}</div>
                </div>
                <div className="font-mono text-2xl font-bold tabular-nums text-[#10243A] dark:text-white">
                  {plan.id === 'enterprise'
                    ? 'Custom'
                    : price === 0
                      ? 'Free'
                      : `${currency} ${price.toLocaleString()}`}
                  {plan.id !== 'enterprise' && price > 0 && (
                    <span className="text-xs font-normal text-slate-500">/{cycle === 'annual' ? 'yr' : 'mo'}</span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {plan.description}
                </p>
                <div className="border-t border-slate-100 dark:border-[#1C2D40] pt-2.5 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <div className="font-mono tabular-nums">{plan.limits.maxUsers} seats · {plan.limits.maxDatasets} datasets</div>
                  <div className="font-mono tabular-nums">{plan.limits.maxAiRequestsPerMonth} AI requests/mo</div>
                  {plan.features.map((f) => (
                    <div key={f} className="flex items-start gap-1.5">
                      <Check className="h-3.5 w-3.5 text-[#16A36A] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pt-4 space-y-1.5">
                {isCurrent ? (
                  <div className="text-center text-xs font-medium text-[#16A36A] py-1.5 border border-emerald-200 dark:border-emerald-900 rounded">
                    Current Plan ({activeOrg?.subscriptionStatus})
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handlePlanAction(plan.id, 'subscribe')}
                    className="w-full rounded bg-[#10243A] dark:bg-[#16A36A] py-1.5 text-xs font-medium text-white hover:opacity-90"
                  >
                    {plan.id === 'enterprise' ? 'Request Quote' : price === 0 ? 'Switch to Free' : 'Request Invoice'}
                  </button>
                )}
                {!isCurrent && plan.trialDays > 0 && (
                  <button
                    type="button"
                    onClick={() => handlePlanAction(plan.id, 'start_trial')}
                    className="w-full rounded border border-slate-300 dark:border-[#2A4159] py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    Start {plan.trialDays}-day Trial
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* AI Metering & Invoices */}
      {user && activeOrg && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-4">
            <h2 className="font-display font-semibold text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#16A36A]" /> AI Quota &amp; Monthly Trend
            </h2>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono tabular-nums">
                <span>
                  {aiUsage?.currentMonthRequests ?? 0} / {aiUsage?.planLimit ?? 25} requests this month
                </span>
                <span>{usedPct}%</span>
              </div>
              <div className="h-2.5 w-full rounded bg-slate-100 dark:bg-[#0B1520] overflow-hidden">
                <div
                  className={`h-full transition-all ${usedPct >= 90 ? 'bg-red-500' : 'bg-[#16A36A]'}`}
                  style={{ width: `${usedPct}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                Est. tokens this month: {(aiUsage?.currentMonthTokens ?? 0).toLocaleString()}
              </div>
            </div>

            {aiUsage && aiUsage.monthlyTrend.length > 0 ? (
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={aiUsage.monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b820" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="requests" fill="#16A36A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No metered AI calls recorded yet for this workspace.</p>
            )}
          </section>

          <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#16A36A]" /> Invoices ({invoices.length})
              </h2>
              {activeOrg.planId !== 'free' && (
                <button
                  type="button"
                  onClick={() => handlePlanAction(activeOrg.planId, 'cancel')}
                  className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                >
                  <CreditCard className="h-3 w-3" /> Cancel Plan
                </button>
              )}
            </div>
            {invoices.length === 0 ? (
              <p className="text-xs text-slate-500">No invoices logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#22364C] text-left text-slate-500">
                      <th className="py-2 pr-2">Invoice</th>
                      <th className="py-2 pr-2">Plan</th>
                      <th className="py-2 pr-2">Amount</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1C2D40]">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2 pr-2 font-mono">{inv.invoiceNumber}</td>
                        <td className="py-2 pr-2">{inv.planName}</td>
                        <td className="py-2 pr-2 font-mono tabular-nums">
                          {inv.currency} {inv.amount.toLocaleString()}
                        </td>
                        <td className="py-2 font-mono text-[10px] uppercase">{inv.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
