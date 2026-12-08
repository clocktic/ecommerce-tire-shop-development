"use client"

import { useState, useTransition } from "react"
import {
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  Star,
  Trash2,
  X,
  XCircle,
} from "lucide-react"
import {
  createRequisiteAction,
  deleteRequisiteAction,
  updateRequisiteAction,
} from "@/lib/actions/manual-transfers"
import type { UpsertRequisiteInput } from "@/lib/payments/manual-transfers"
import {
  formatRequisiteFieldsForDisplay,
  MANUAL_METHOD_ADMIN_LABELS,
  MANUAL_TRANSFER_METHODS,
  type ManualTransferMethod,
  type ManualTransferRequisite,
} from "@/lib/payments/manual-transfers-types"
import { cn } from "@/lib/utils"

const EMPTY_FORM: UpsertRequisiteInput = {
  method: "ach",
  label: "",
  market: "all",
  currency: "USD",
  isActive: true,
  isDefault: false,
  recipientName: "",
  bankName: "",
  routingNumber: "",
  accountNumber: "",
  accountType: "Business Checking",
  swiftBic: "",
  iban: "",
  bankAddress: "",
  zelleEmail: "",
  zellePhone: "",
  memoTemplate: "Order {{orderNumber}}",
  instructions: "",
  internalNotes: "",
}

export function RequisitesPanel({
  requisites,
  onCreated,
  onUpdated,
  onDeleted,
}: {
  requisites: ManualTransferRequisite[]
  onCreated: (item: ManualTransferRequisite) => void
  onUpdated: (item: ManualTransferRequisite) => void
  onDeleted: (id: string) => void
}) {
  const [filterMethod, setFilterMethod] = useState<string>("all")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<UpsertRequisiteInput>(EMPTY_FORM)
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const filtered = requisites.filter(
    (r) => filterMethod === "all" || r.method === filterMethod,
  )

  const openCreate = (method: ManualTransferMethod = "ach") => {
    setEditingId(null)
    setForm({
      ...EMPTY_FORM,
      method,
      accountType: method === "zelle" ? "" : "Business Checking",
    })
    setNotice(null)
    setFormOpen(true)
  }

  const openEdit = (item: ManualTransferRequisite) => {
    setEditingId(item.id)
    setForm({
      method: item.method,
      label: item.label,
      market: item.market,
      currency: item.currency,
      isActive: item.isActive,
      isDefault: item.isDefault,
      recipientName: item.recipientName ?? "",
      bankName: item.bankName ?? "",
      routingNumber: item.routingNumber ?? "",
      accountNumber: item.accountNumber ?? "",
      accountType: item.accountType ?? "",
      swiftBic: item.swiftBic ?? "",
      iban: item.iban ?? "",
      bankAddress: item.bankAddress ?? "",
      zelleEmail: item.zelleEmail ?? "",
      zellePhone: item.zellePhone ?? "",
      memoTemplate: item.memoTemplate ?? "Order {{orderNumber}}",
      instructions: item.instructions ?? "",
      internalNotes: item.internalNotes ?? "",
    })
    setNotice(null)
    setFormOpen(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setNotice(null)
    startTransition(async () => {
      if (editingId) {
        const res = await updateRequisiteAction(editingId, form)
        if (!res.ok) {
          setNotice({ kind: "err", text: res.error })
          return
        }
        if (res.data) onUpdated(res.data)
        setNotice({ kind: "ok", text: "Реквизит обновлён" })
        setFormOpen(false)
        setEditingId(null)
      } else {
        const res = await createRequisiteAction(form)
        if (!res.ok) {
          setNotice({ kind: "err", text: res.error })
          return
        }
        if (res.data) onCreated(res.data)
        setNotice({ kind: "ok", text: "Реквизит добавлен" })
        setFormOpen(false)
      }
    })
  }

  const handleQuickToggleActive = (item: ManualTransferRequisite) => {
    startTransition(async () => {
      const res = await updateRequisiteAction(item.id, {
        method: item.method,
        label: item.label,
        market: item.market,
        currency: item.currency,
        isActive: !item.isActive,
        isDefault: item.isDefault,
        recipientName: item.recipientName,
        bankName: item.bankName,
        routingNumber: item.routingNumber,
        accountNumber: item.accountNumber,
        accountType: item.accountType,
        swiftBic: item.swiftBic,
        iban: item.iban,
        bankAddress: item.bankAddress,
        zelleEmail: item.zelleEmail,
        zellePhone: item.zellePhone,
        memoTemplate: item.memoTemplate,
        instructions: item.instructions,
        internalNotes: item.internalNotes,
      })
      if (res.ok && res.data) onUpdated(res.data)
    })
  }

  const handleDelete = (item: ManualTransferRequisite) => {
    if (!window.confirm(`Удалить реквизит «${item.label}»? (Уже отправленные клиентам реквизиты сохранятся в их заказах.)`)) {
      return
    }
    startTransition(async () => {
      const res = await deleteRequisiteAction(item.id)
      if (!res.ok) {
        setNotice({ kind: "err", text: res.error })
        return
      }
      onDeleted(item.id)
      setNotice({ kind: "ok", text: "Реквизит удалён" })
    })
  }

  const setField = <K extends keyof UpsertRequisiteInput>(
    key: K,
    value: UpsertRequisiteInput[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMethod("all")}
            className={cn(
              "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors",
              filterMethod === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            Все ({requisites.length})
          </button>
          {MANUAL_TRANSFER_METHODS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFilterMethod(m)}
              className={cn(
                "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors",
                filterMethod === m
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {MANUAL_METHOD_ADMIN_LABELS[m]} (
              {requisites.filter((r) => r.method === m).length})
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            openCreate(
              filterMethod === "ach" || filterMethod === "zelle" || filterMethod === "wire"
                ? filterMethod
                : "ach",
            )
          }
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden="true" />
          Добавить реквизит
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium",
            notice.kind === "ok"
              ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-destructive/40 bg-destructive/10 text-destructive",
          )}
        >
          {notice.kind === "ok" ? (
            <CheckCircle2 className="size-4 shrink-0" />
          ) : (
            <XCircle className="size-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Create / Edit form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-xl border border-primary/40 bg-card p-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
              {editingId ? "Редактировать реквизит" : "Новый реквизит для переводов"}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded p-1 text-muted-foreground hover:text-foreground"
              aria-label="Закрыть форму"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground">Метод</label>
              <select
                value={form.method}
                onChange={(e) => setField("method", e.target.value as ManualTransferMethod)}
                className="h-10 rounded-md border border-border bg-background px-3 text-sm font-medium"
              >
                {MANUAL_TRANSFER_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {MANUAL_METHOD_ADMIN_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 sm:col-span-2">
              <label className="text-xs font-semibold text-muted-foreground">
                Название реквизита (внутреннее) *
              </label>
              <input
                type="text"
                required
                value={form.label}
                onChange={(e) => setField("label", e.target.value)}
                placeholder="Например: Chase Business ACH #1"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-muted-foreground">Рынок</label>
                <select
                  value={form.market}
                  onChange={(e) => setField("market", e.target.value as "all" | "us" | "eu")}
                  className="h-10 rounded-md border border-border bg-background px-2 text-sm"
                >
                  <option value="all">Все</option>
                  <option value="us">US</option>
                  <option value="eu">EU</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-muted-foreground">Валюта</label>
                <select
                  value={form.currency}
                  onChange={(e) => setField("currency", e.target.value)}
                  className="h-10 rounded-md border border-border bg-background px-2 text-sm"
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
            </div>
          </div>

          {/* Method-specific bank / Zelle fields */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Получатель (Recipient / Beneficiary Name)
              </label>
              <input
                type="text"
                value={form.recipientName ?? ""}
                onChange={(e) => setField("recipientName", e.target.value)}
                placeholder="TiresShop LLC"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              />
            </div>

            {form.method === "zelle" ? (
              <>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Zelle Email
                  </label>
                  <input
                    type="email"
                    value={form.zelleEmail ?? ""}
                    onChange={(e) => setField("zelleEmail", e.target.value)}
                    placeholder="payments@tiresshop.net"
                    className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Zelle Телефон (опц.)
                  </label>
                  <input
                    type="text"
                    value={form.zellePhone ?? ""}
                    onChange={(e) => setField("zellePhone", e.target.value)}
                    placeholder="+1 (555) 123-4567"
                    className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Название банка (Bank Name)
                  </label>
                  <input
                    type="text"
                    value={form.bankName ?? ""}
                    onChange={(e) => setField("bankName", e.target.value)}
                    placeholder="JPMorgan Chase Bank, N.A."
                    className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    {form.method === "wire" ? "ABA / Wire Routing Number" : "ACH Routing Number"}
                  </label>
                  <input
                    type="text"
                    value={form.routingNumber ?? ""}
                    onChange={(e) => setField("routingNumber", e.target.value)}
                    placeholder="021000021"
                    className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Номер счёта (Account Number)
                  </label>
                  <input
                    type="text"
                    value={form.accountNumber ?? ""}
                    onChange={(e) => setField("accountNumber", e.target.value)}
                    placeholder="000123456789"
                    className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Тип счёта (Account Type)
                  </label>
                  <input
                    type="text"
                    value={form.accountType ?? ""}
                    onChange={(e) => setField("accountType", e.target.value)}
                    placeholder="Business Checking"
                    className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                  />
                </div>

                {form.method === "wire" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-muted-foreground">
                        SWIFT / BIC
                      </label>
                      <input
                        type="text"
                        value={form.swiftBic ?? ""}
                        onChange={(e) => setField("swiftBic", e.target.value)}
                        placeholder="CHASUS33"
                        className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-muted-foreground">
                        IBAN (опционально)
                      </label>
                      <input
                        type="text"
                        value={form.iban ?? ""}
                        onChange={(e) => setField("iban", e.target.value)}
                        placeholder="DE89 3704 0044 ..."
                        className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
                      />
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-3">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Адрес банка (опционально)
                  </label>
                  <input
                    type="text"
                    value={form.bankAddress ?? ""}
                    onChange={(e) => setField("bankAddress", e.target.value)}
                    placeholder="270 Park Avenue, New York, NY 10017, USA"
                    className="h-10 rounded-md border border-border bg-background px-3 text-sm"
                  />
                </div>
              </>
            )}
          </div>

          {/* Templates & notes */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Шаблон комментария к платежу (переменная {"{{orderNumber}}"})
              </label>
              <input
                type="text"
                value={form.memoTemplate ?? ""}
                onChange={(e) => setField("memoTemplate", e.target.value)}
                placeholder="Order {{orderNumber}}"
                className="h-10 rounded-md border border-border bg-background px-3 font-mono text-sm"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Внутренняя заметка (не видна клиенту)
              </label>
              <input
                type="text"
                value={form.internalNotes ?? ""}
                onChange={(e) => setField("internalNotes", e.target.value)}
                placeholder="Лимит до $25,000/день"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-muted-foreground">
              Указания для клиента по умолчанию (можно редактировать в каждой заявке)
            </label>
            <textarea
              rows={3}
              value={form.instructions ?? ""}
              onChange={(e) => setField("instructions", e.target.value)}
              placeholder="Please send the exact total and include your order number in the payment memo. Orders ship immediately once the transfer clears."
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setField("isActive", e.target.checked)}
                  className="size-4 accent-primary"
                />
                Активен (доступен для выбора в заявках)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setField("isDefault", e.target.checked)}
                  className="size-4 accent-primary"
                />
                По умолчанию для {MANUAL_METHOD_ADMIN_LABELS[form.method]}
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="h-9 rounded-md border border-border px-3.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {isPending && <Loader2 className="size-3.5 animate-spin" />}
                {editingId ? "Сохранить изменения" : "Создать реквизит"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* List of requisites */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/50 py-14 text-center">
          <p className="font-semibold text-foreground">Реквизитов пока нет</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Добавьте реквизиты для ACH, Zelle или Wire, чтобы выбирать их в заявках покупателей и
            отправлять в 1 клик.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((item) => {
            const fields = formatRequisiteFieldsForDisplay({
              requisiteId: item.id,
              method: item.method,
              label: item.label,
              currency: item.currency,
              recipientName: item.recipientName,
              bankName: item.bankName,
              routingNumber: item.routingNumber,
              accountNumber: item.accountNumber,
              accountType: item.accountType,
              swiftBic: item.swiftBic,
              iban: item.iban,
              bankAddress: item.bankAddress,
              zelleEmail: item.zelleEmail,
              zellePhone: item.zellePhone,
            })

            return (
              <div
                key={item.id}
                className={cn(
                  "flex flex-col gap-3 rounded-xl border bg-card p-4",
                  item.isActive ? "border-border" : "border-border/60 opacity-70",
                )}
              >
                <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">{item.label}</span>
                      <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-secondary-foreground">
                        {item.method}
                      </span>
                      <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                        {item.currency} · {item.market}
                      </span>
                      {item.isDefault && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          <Star className="size-2.5" />
                          По умолчанию
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Использован {item.usageCount}× ·{" "}
                      {item.isActive ? "Активен" : "Отключён"}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleQuickToggleActive(item)}
                      disabled={isPending}
                      className="rounded border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      {item.isActive ? "Выкл" : "Вкл"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="rounded border border-border p-1.5 text-muted-foreground hover:text-foreground"
                      aria-label="Редактировать"
                    >
                      <Edit3 className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      disabled={isPending}
                      className="rounded border border-border p-1.5 text-muted-foreground hover:border-destructive hover:text-destructive"
                      aria-label="Удалить"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>

                <dl className="grid gap-1.5 text-xs sm:grid-cols-2">
                  {fields.map((f) => (
                    <div key={`${f.label}-${f.value}`} className="flex flex-col">
                      <dt className="text-[11px] text-muted-foreground">{f.label}</dt>
                      <dd className="font-mono font-semibold text-foreground break-all">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {item.instructions && (
                  <p className="rounded bg-muted/40 p-2 text-xs text-muted-foreground line-clamp-3">
                    {item.instructions}
                  </p>
                )}
                {item.internalNotes && (
                  <p className="text-[11px] italic text-muted-foreground">
                    Заметка: {item.internalNotes}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
