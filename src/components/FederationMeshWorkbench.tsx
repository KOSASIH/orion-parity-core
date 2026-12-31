import { useMemo, useState } from "react";
import { AlertTriangle, Plus, ShieldCheck } from "lucide-react";
import {
  formatMicroPi,
  type LanguageCode,
  parseDecimalToMicro,
  type ProvenanceClass,
} from "../../packages/shared/src/index.ts";
import {
  computeFederationNetting,
  DEFAULT_FEDERATION_VENUES,
  type FederationTransferLeg,
  verifyRelayPreservesTaint,
} from "../../packages/federation-mesh/src/index.ts";
import type { StoredFederationLeg } from "../state.ts";

interface FederationMeshWorkbenchProps {
  readonly language: LanguageCode;
  readonly auditorMode: boolean;
  readonly epoch: number;
  readonly legs: ReadonlyArray<StoredFederationLeg>;
  readonly onUpdateLegs: (next: ReadonlyArray<StoredFederationLeg>) => void;
}

export function FederationMeshWorkbench({
  language,
  auditorMode,
  epoch,
  legs,
  onUpdateLegs,
}: FederationMeshWorkbenchProps) {
  const t = language === "EN";

  const [fromVenueId, setFromVenueId] = useState("VENUE-MERCHANT-HUB");
  const [toVenueId, setToVenueId] = useState("VENUE-CEX-A");
  const [originClass, setOriginClass] = useState<ProvenanceClass>("CB");
  const [amountInput, setAmountInput] = useState("0.250000");
  const [mixDust, setMixDust] = useState(false);
  const [simulateFork, setSimulateFork] = useState(false);
  const [taintStripTestResult, setTaintStripTestResult] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const hydratedLegs: ReadonlyArray<FederationTransferLeg> = useMemo(
    () =>
      legs.map((leg) => ({
        legId: leg.legId,
        fromVenueId: leg.fromVenueId,
        toVenueId: leg.toVenueId,
        originClass: leg.originClass,
        originDiodeState: leg.originDiodeState,
        amountMicroPi: BigInt(leg.amountMicroPi),
        ncbMixedDustMicroPi: leg.ncbMixedDustMicroPi
          ? BigInt(leg.ncbMixedDustMicroPi)
          : undefined,
        priorRelayState: leg.priorRelayState,
      })),
    [legs]
  );

  const netting = useMemo(
    () =>
      computeFederationNetting({
        epoch,
        venues: DEFAULT_FEDERATION_VENUES,
        legs: hydratedLegs,
        peerCheckpointRoots: simulateFork
          ? {
              "VENUE-MERCHANT-HUB": "a".repeat(64),
              "VENUE-CEX-A": "b".repeat(64),
            }
          : undefined,
      }),
    [epoch, hydratedLegs, simulateFork]
  );

  const handleAddLeg = (e: React.FormEvent) => {
    e.preventDefault();
    if (auditorMode) return;
    setFormError(null);
    if (fromVenueId === toVenueId) {
      setFormError(
        t
          ? "Source and destination venues must be different."
          : "Venue asal dan tujuan harus berbeda."
      );
      return;
    }
    try {
      const amount = parseDecimalToMicro(amountInput, "amount");
      if (amount <= 0n) {
        setFormError(t ? "Amount must be > 0." : "Nominal harus > 0.");
        return;
      }
      const nextLeg: StoredFederationLeg = {
        legId: `FED-LEG-${String(legs.length + 1).padStart(2, "0")}`,
        fromVenueId,
        toVenueId,
        originClass,
        originDiodeState:
          originClass === "NCB" ? "TAINTED_EXCHANGE" : "LOCKED_INTERNAL",
        amountMicroPi: amount.toString(10),
        ncbMixedDustMicroPi: mixDust ? "1" : undefined,
      };
      onUpdateLegs([...legs, nextLeg]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Invalid leg input");
    }
  };

  const handleTestTaintStrip = () => {
    const tainted = netting.checkpoint?.resolvedLegs.find(
      (l) => l.resolvedDiodeState === "TAINTED_EXCHANGE"
    );
    if (!tainted) {
      setTaintStripTestResult("No TAINTED_EXCHANGE leg present to test.");
      return;
    }
    const res = verifyRelayPreservesTaint(tainted, {
      legId: "RELAY-ATTEMPT-STRIP",
      fromVenueId: tainted.toVenueId,
      toVenueId: "VENUE-MERCHANT-HUB",
      originClass: "CB",
      originDiodeState: "LOCKED_INTERNAL",
      amountMicroPi: 1_000n,
    });
    setTaintStripTestResult(
      res.ok
        ? "UNEXPECTED: strip allowed"
        : `BLOCKED [${res.error?.code ?? "ERR"}]: ${res.error?.message ?? ""}`
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Connected Federation Venues" : "Venue Federasi Terhubung"}
          </div>
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
            {DEFAULT_FEDERATION_VENUES.length}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {legs.length} {t ? "transfer legs" : "leg transfer"}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Multilateral Conservation Sum" : "Jumlah Konservasi Multilateral"}
          </div>
          <div
            className={`font-mono tabular-nums text-base font-semibold mt-1 ${
              netting.ok && netting.checkpoint?.conservationExactZero
                ? "text-emerald-700"
                : "text-red-700"
            }`}
          >
            {netting.ok && netting.checkpoint
              ? `CB ${netting.checkpoint.cbNetSumMicroPi} / NCB ${netting.checkpoint.ncbNetSumMicroPi}`
              : "HALTED"}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            {netting.ok && netting.checkpoint?.conservationExactZero
              ? "conservationExactZero = true"
              : netting.error?.code ?? "ERROR"}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-slate-500">
            {t ? "Epoch Checkpoint Root" : "Root Checkpoint Epoch"}
          </div>
          <div className="font-mono text-xs text-slate-900 mt-1.5 truncate">
            {netting.ok && netting.checkpoint
              ? netting.checkpoint.stateRootSha256
              : netting.error?.code ?? "FORK_DETECTED"}
          </div>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
            Epoch {epoch} · op-federation-checkpoint/4.0
          </div>
        </div>
      </div>

      {!netting.ok && netting.error && (
        <div className="p-4 border border-red-200 bg-red-50 flex items-start gap-2.5 text-xs font-mono text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">[{netting.error.code}]</div>
            <div className="mt-0.5">{netting.error.message}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAddLeg}
          className="xl:col-span-4 border border-slate-200 bg-white p-5 space-y-3.5"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            {t ? "Add Cross-Venue Transfer Leg" : "Tambah Leg Transfer Lintas Venue"}
          </h3>
          <label className="block text-xs">
            <span className="text-slate-600 block mb-1">{t ? "From Venue" : "Dari Venue"}</span>
            <select
              value={fromVenueId}
              disabled={auditorMode}
              onChange={(e) => setFromVenueId(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100"
            >
              {DEFAULT_FEDERATION_VENUES.map((v) => (
                <option key={v.venueId} value={v.venueId}>
                  {v.name} ({v.venueId})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            <span className="text-slate-600 block mb-1">{t ? "To Venue" : "Ke Venue"}</span>
            <select
              value={toVenueId}
              disabled={auditorMode}
              onChange={(e) => setToVenueId(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100"
            >
              {DEFAULT_FEDERATION_VENUES.map((v) => (
                <option key={v.venueId} value={v.venueId}>
                  {v.name} ({v.venueId})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs">
              <span className="text-slate-600 block mb-1">{t ? "Origin Book" : "Buku Asal"}</span>
              <select
                value={originClass}
                disabled={auditorMode}
                onChange={(e) => setOriginClass(e.target.value as ProvenanceClass)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono text-xs text-slate-900 disabled:bg-slate-100"
              >
                <option value="CB">CB</option>
                <option value="NCB">NCB</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-slate-600 block mb-1">Amount (PI)</span>
              <input
                type="text"
                value={amountInput}
                disabled={auditorMode}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 bg-white font-mono tabular-nums text-xs text-slate-900 disabled:bg-slate-100"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={mixDust}
              disabled={auditorMode}
              onChange={(e) => setMixDust(e.target.checked)}
            />
            <span>{t ? "Mix 1n μPI NCB dust (forces permanent taint)" : "Campur 1n μPI debu NCB (memicu taint permanen)"}</span>
          </label>
          {formError && (
            <div className="text-xs font-mono text-red-700">{formError}</div>
          )}
          <button
            type="submit"
            disabled={auditorMode}
            className="w-full py-2 px-3 bg-blue-900 text-white text-xs font-medium hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {t ? "Append Transfer Leg" : "Tambahkan Leg Transfer"}
          </button>

          <div className="border-t border-slate-200 pt-3.5 space-y-2">
            <div className="text-[11px] font-medium text-slate-500">
              {t ? "Adversarial Mesh Checks" : "Uji Keamanan Mesh"}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={simulateFork}
                onChange={(e) => setSimulateFork(e.target.checked)}
              />
              <span>
                {t
                  ? "Inject conflicting peer root (ERR_FEDERATION_FORK_DETECTED)"
                  : "Suntik root peer berbeda (ERR_FEDERATION_FORK_DETECTED)"}
              </span>
            </label>
            <button
              type="button"
              onClick={handleTestTaintStrip}
              className="w-full py-1.5 px-3 border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50"
            >
              {t
                ? "Test Taint-Strip Relay Rejection"
                : "Uji Penolakan Penghapusan Taint Relay"}
            </button>
            {taintStripTestResult && (
              <div className="p-2.5 border border-emerald-200 bg-emerald-50 text-[11px] font-mono text-emerald-900 flex items-start gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                <span>{taintStripTestResult}</span>
              </div>
            )}
          </div>
        </form>

        <div className="xl:col-span-8 space-y-6">
          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Isolated Venue Net Positions" : "Posisi Bersih Venue Terisolasi"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Venue</th>
                    <th className="py-2.5 px-3 font-medium">Kind</th>
                    <th className="py-2.5 px-3 font-medium text-right">CB Net (PI)</th>
                    <th className="py-2.5 px-3 font-medium text-right">NCB Net (PI)</th>
                    <th className="py-2.5 px-4 font-medium text-right">Taint In/Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {DEFAULT_FEDERATION_VENUES.map((venue) => {
                    const pos = netting.checkpoint?.venuePositions.find(
                      (p) => p.venueId === venue.venueId
                    );
                    return (
                      <tr key={venue.venueId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{venue.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {venue.venueId} · {venue.jurisdiction}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {venue.kind}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                          {pos ? formatMicroPi(BigInt(pos.cbNetMicroPi)) : "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right text-amber-800 whitespace-nowrap">
                          {pos ? formatMicroPi(BigInt(pos.ncbNetMicroPi)) : "—"}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                          {pos ? `${pos.inboundTaintedCount} / ${pos.outboundTaintedCount}` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Bilateral Net Obligations" : "Kewajiban Bersih Bilateral"}
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                {netting.checkpoint?.bilateralObligations.length ?? 0} pairs
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Book</th>
                    <th className="py-2.5 px-3 font-medium">Debtor</th>
                    <th className="py-2.5 px-3 font-medium">Creditor</th>
                    <th className="py-2.5 px-4 font-medium text-right">Net Obligation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(netting.checkpoint?.bilateralObligations ?? []).map((ob, i) => (
                    <tr key={`${ob.book}-${ob.debtorVenueId}-${ob.creditorVenueId}-${i}`}>
                      <td
                        className={`py-2.5 px-4 font-mono font-semibold ${
                          ob.book === "CB" ? "text-emerald-700" : "text-amber-800"
                        }`}
                      >
                        {ob.book}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {ob.debtorVenueId}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {ob.creditorVenueId}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                        {formatMicroPi(BigInt(ob.netAmountMicroPi))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {t ? "Resolved Transfer Legs & Taint Flags" : "Leg Transfer Terverifikasi & Status Taint"}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Leg</th>
                    <th className="py-2.5 px-3 font-medium">Route</th>
                    <th className="py-2.5 px-3 font-medium">Class / Diode</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(netting.checkpoint?.resolvedLegs ?? []).map((leg) => (
                    <tr key={leg.legId}>
                      <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                        {leg.legId}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        {leg.fromVenueId} → {leg.toVenueId}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                        <span
                          className={
                            leg.resolvedClass === "CB"
                              ? "text-emerald-700 font-semibold"
                              : "text-amber-800 font-semibold"
                          }
                        >
                          {leg.resolvedClass}
                        </span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-600">{leg.resolvedDiodeState}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                        {formatMicroPi(BigInt(leg.amountMicroPi))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
