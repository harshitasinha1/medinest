import React from 'react';
import { format, parseISO } from 'date-fns';
import { CLINIC_CONFIG, formatMoney } from '@/config/clinic';
import { formatDosagePattern, TIMING_LABEL } from '@/domain/dosage';
import type { Bill, Encounter, Patient, Prescription } from '@/types/models';

export const PrescriptionPrintSheet: React.FC<{
  prescription: Prescription;
  patient?: Patient;
  encounter?: Encounter;
}> = ({ prescription, patient, encounter }) => (
  <div className="print-sheet mx-auto rounded-card border border-line bg-white p-8 text-black">
    {/* Letterhead */}
    <div className="flex items-start justify-between border-b-2 border-[#165B5B] pb-4">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#153030]">{CLINIC_CONFIG.brand.name}</h2>
        <p className="text-xs text-gray-600">{CLINIC_CONFIG.brand.tagline}</p>
        <p className="mt-1 text-xs text-gray-600">
          {CLINIC_CONFIG.contact.addressLine1}, {CLINIC_CONFIG.contact.addressLine2}
        </p>
        <p className="text-xs text-gray-600">Ph: {CLINIC_CONFIG.contact.phone} • {CLINIC_CONFIG.contact.email}</p>
      </div>
      <div className="text-right">
        <p className="text-base font-bold text-[#153030]">{CLINIC_CONFIG.doctor.name}</p>
        <p className="text-xs text-gray-700">{CLINIC_CONFIG.doctor.credentials}</p>
        <p className="text-xs text-gray-600">Reg No: {CLINIC_CONFIG.doctor.registrationNo}</p>
        <p className="mt-1 text-xs text-gray-500 tabular-nums">
          Rx ID: {prescription.id}
        </p>
      </div>
    </div>

    {/* Patient & Vitals */}
    <div className="mt-4 grid grid-cols-2 gap-4 rounded border border-gray-200 bg-gray-50 p-3 text-xs">
      <div className="space-y-1">
        <div><span className="font-semibold">Patient:</span> {patient?.name ?? 'Patient'} ({patient?.uhid})</div>
        <div><span className="font-semibold">Gender / DOB:</span> {patient?.gender} • {patient?.dob}</div>
        {patient?.allergies?.length ? (
          <div className="text-red-700 font-semibold">Allergies: {patient.allergies.join(', ')}</div>
        ) : (
          <div>Allergies: None recorded</div>
        )}
      </div>
      <div className="space-y-1 text-right tabular-nums">
        <div><span className="font-semibold">Date:</span> {format(parseISO(prescription.signedAt ?? prescription.createdAt), 'dd MMM yyyy, hh:mm a')}</div>
        {encounter && (
          <div><span className="font-semibold">Token:</span> #{encounter.tokenNo}</div>
        )}
        {encounter?.vitals && (
          <div>
            <span className="font-semibold">Vitals:</span>{' '}
            {encounter.vitals.bpSystolic ? `BP ${encounter.vitals.bpSystolic}/${encounter.vitals.bpDiastolic} ` : ''}
            {encounter.vitals.pulseBpm ? `• PR ${encounter.vitals.pulseBpm} ` : ''}
            {encounter.vitals.tempF ? `• Temp ${encounter.vitals.tempF}°F ` : ''}
            {encounter.vitals.spo2 ? `• SpO2 ${encounter.vitals.spo2}%` : ''}
          </div>
        )}
      </div>
    </div>

    {/* Diagnosis */}
    <div className="mt-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Diagnosis</p>
      <p className="mt-1 text-sm font-medium">{prescription.diagnosis}</p>
    </div>

    {/* Rx Table */}
    <div className="mt-5">
      <p className="mb-2 font-serif text-xl font-semibold text-[#165B5B]">℞ Medicines</p>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-gray-300 bg-gray-100 text-left">
            <th className="py-2 px-2">#</th>
            <th className="py-2 px-2">Medicine</th>
            <th className="py-2 px-2">Dosage</th>
            <th className="py-2 px-2">Timing</th>
            <th className="py-2 px-2">Duration</th>
            <th className="py-2 px-2 text-right">Qty</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 tabular-nums">
          {prescription.items.map((item, idx) => (
            <tr key={item.id}>
              <td className="py-2 px-2">{idx + 1}</td>
              <td className="py-2 px-2 font-medium">
                {item.medicineName}
                {item.instructions && <div className="text-[11px] font-normal text-gray-600">{item.instructions}</div>}
              </td>
              <td className="py-2 px-2 font-semibold">{formatDosagePattern(item)}</td>
              <td className="py-2 px-2">{TIMING_LABEL[item.timing]}</td>
              <td className="py-2 px-2">{item.durationDays} days</td>
              <td className="py-2 px-2 text-right">{item.prescribedQty}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    {/* Advice & Follow-up */}
    {(prescription.generalAdvice || prescription.followUpDate) && (
      <div className="mt-5 grid grid-cols-1 gap-2 rounded border border-gray-200 p-3 text-xs">
        {prescription.generalAdvice && (
          <div><span className="font-semibold">Advice:</span> {prescription.generalAdvice}</div>
        )}
        {prescription.followUpDate && (
          <div><span className="font-semibold">Follow-up:</span> {format(parseISO(prescription.followUpDate), 'dd MMM yyyy')}</div>
        )}
      </div>
    )}

    {/* Signature Footer */}
    <div className="mt-10 flex items-end justify-between border-t border-gray-200 pt-4 text-xs text-gray-600">
      <div className="rounded border border-dashed border-gray-300 px-3 py-2 text-[10px]">
        Verify QR: {prescription.id.toUpperCase()}
      </div>
      <div className="text-right">
        <div className="mb-1 h-8 border-b border-gray-400 w-44 ml-auto" />
        <p className="font-semibold text-black">{CLINIC_CONFIG.doctor.name}</p>
        <p>{CLINIC_CONFIG.doctor.credentials}</p>
      </div>
    </div>
  </div>
);

export const BillPrintSheet: React.FC<{
  bill: Bill;
  patient?: Patient;
}> = ({ bill, patient }) => (
  <div className="print-sheet mx-auto rounded-card border border-line bg-white p-8 text-black">
    <div className="flex items-start justify-between border-b-2 border-[#165B5B] pb-4">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#153030]">{CLINIC_CONFIG.brand.name}</h2>
        <p className="text-xs text-gray-600">{CLINIC_CONFIG.contact.addressLine1}, {CLINIC_CONFIG.contact.addressLine2}</p>
        <p className="text-xs text-gray-600">Ph: {CLINIC_CONFIG.contact.phone}</p>
      </div>
      <div className="text-right text-xs tabular-nums">
        <p className="text-sm font-bold text-[#153030]">TAX INVOICE / RECEIPT</p>
        <p className="font-semibold">{bill.invoiceNo}</p>
        <p>{format(parseISO(bill.createdAt), 'dd MMM yyyy, hh:mm a')}</p>
        <p className="mt-1 uppercase font-semibold">Status: {bill.status}</p>
      </div>
    </div>

    <div className="mt-4 flex justify-between text-xs">
      <div>
        <span className="font-semibold">Billed To:</span> {patient?.name ?? 'Patient'} ({patient?.uhid})
        {patient?.phone && <span className="ml-2 text-gray-600">{patient.phone}</span>}
      </div>
    </div>

    <table className="mt-5 w-full border-collapse text-xs">
      <thead>
        <tr className="border-y border-gray-300 bg-gray-100 text-left">
          <th className="py-2 px-2">Item</th>
          <th className="py-2 px-2">Batch</th>
          <th className="py-2 px-2 text-right">Qty</th>
          <th className="py-2 px-2 text-right">Rate</th>
          <th className="py-2 px-2 text-right">{CLINIC_CONFIG.locale.taxLabel}</th>
          <th className="py-2 px-2 text-right">Total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-200 tabular-nums">
        {bill.items.map((item) => (
          <tr key={item.id}>
            <td className="py-2 px-2 font-medium">{item.description}</td>
            <td className="py-2 px-2 text-gray-600">{item.batchNumber ?? '—'}</td>
            <td className="py-2 px-2 text-right">{item.quantity}</td>
            <td className="py-2 px-2 text-right">{formatMoney(item.unitPrice)}</td>
            <td className="py-2 px-2 text-right">{formatMoney(item.lineTax)}</td>
            <td className="py-2 px-2 text-right font-medium">{formatMoney(item.lineTotal)}</td>
          </tr>
        ))}
      </tbody>
    </table>

    <div className="mt-5 ml-auto max-w-xs space-y-1.5 text-xs tabular-nums">
      <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(bill.subtotal)}</span></div>
      <div className="flex justify-between"><span>{CLINIC_CONFIG.locale.taxLabel} Total</span><span>{formatMoney(bill.taxTotal)}</span></div>
      {bill.discountAmount > 0 && (
        <div className="flex justify-between text-green-700">
          <span>Discount{bill.discountReason ? ` (${bill.discountReason})` : ''}</span>
          <span>-{formatMoney(bill.discountAmount)}</span>
        </div>
      )}
      <div className="flex justify-between border-t border-gray-300 pt-1.5 text-sm font-bold">
        <span>Grand Total</span><span>{formatMoney(bill.grandTotal)}</span>
      </div>
      <div className="flex justify-between"><span>Amount Paid</span><span>{formatMoney(bill.amountPaid)}</span></div>
      <div className="flex justify-between font-semibold"><span>Balance Due</span><span>{formatMoney(bill.balanceDue)}</span></div>
    </div>

    {bill.payments.length > 0 && (
      <div className="mt-5 border-t border-gray-200 pt-3 text-xs">
        <p className="font-semibold mb-1">Payments Received</p>
        {bill.payments.map((p) => (
          <div key={p.id} className="flex justify-between text-gray-600 tabular-nums">
            <span>{p.method.toUpperCase()} {p.reference ? `(${p.reference})` : ''} • {format(parseISO(p.paidAt), 'dd MMM, hh:mm a')}</span>
            <span>{formatMoney(p.amount)}</span>
          </div>
        ))}
      </div>
    )}

    {bill.voidReason && (
      <div className="mt-4 rounded border border-red-300 bg-red-50 p-2 text-xs text-red-800">
        <strong>VOIDED:</strong> {bill.voidReason}
      </div>
    )}

    <p className="mt-8 text-center text-[11px] text-gray-500">
      Thank you for choosing {CLINIC_CONFIG.brand.name}. Get well soon!
    </p>
  </div>
);
